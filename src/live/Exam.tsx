import { useEffect, useRef, useState } from "react";
import { api, errorMessage, HttpError, type Session } from "./api";
import { emptyBook, readBook, storeBook, type Notebook } from "./drafts";
import Material from "./Material";
import katex from "katex";
import "katex/dist/katex.min.css";

export default function Exam({
  initial,
  done,
  subject,
}: {
  initial: Session;
  subject: string;
  done: () => void;
}) {
  const [session, setSession] = useState(initial),
    [book, setBook] = useState(emptyBook);
  const [ready, setReady] = useState(false),
    [message, setMessage] = useState(""),
    [closing, setClosing] = useState(false);
  const [confirm, setConfirm] = useState(false),
    [conflict, setConflict] = useState(""),
    [seconds, setSeconds] = useState(initial.remainingSeconds);
  const bookRef = useRef(book),
    server = useRef(initial),
    writes = useRef(Promise.resolve()),
    flight = useRef<Promise<void> | null>(null);
  const end = useRef(Date.now() + initial.remainingSeconds * 1000);
  const [announcement, setAnnouncement] = useState("");
  const [formula, setFormula] = useState("");
  const path = "/sessions/" + initial.id;
  function update(next: Notebook) {
    bookRef.current = next;
    setBook(next);
    writes.current = writes.current
      .catch(() => {})
      .then(() => storeBook(initial.id, next));
    writes.current.catch(() =>
      setMessage(
        "Хранилище вкладки недоступно. Оставьте вкладку открытой до синхронизации.",
      ),
    );
  }
  function accept(next: Session) {
    server.current = next;
    setSession(next);
  }
  function sync(): Promise<void> {
    if (flight.current) return flight.current;
    const work = async () => {
      for (const [id, entry] of Object.entries(bookRef.current.pending)) {
        if (bookRef.current.pending[id] !== entry) continue;
        try {
          const saved = await api<{ revision: number; raw: string }>(
            path + "/answers/" + id,
            "PUT",
            { raw: entry.raw, expectedRevision: entry.revision },
            entry.key,
          );
          accept({
            ...server.current,
            tasks: server.current.tasks.map((t) =>
              t.taskId === id ? { ...t, answer: saved } : t,
            ),
          });
          const now = bookRef.current,
            pending = { ...now.pending };
          if (pending[id]?.key === entry.key) delete pending[id];
          else if (pending[id])
            pending[id] = {
              ...pending[id],
              revision: saved.revision,
              key: crypto.randomUUID(),
            };
          update({ ...now, pending });
          setMessage("");
        } catch (e) {
          if (e instanceof HttpError && e.status === 409) {
            const fresh = await api<Session>(path);
            accept(fresh);
            if (fresh.status !== "ACTIVE") {
              setMessage("Приём ответов закрыт сервером.");
              return;
            }
            setConflict(id);
          }
          setMessage(errorMessage(e));
          return;
        }
      }
    };
    flight.current = work().finally(() => {
      flight.current = null;
    });
    return flight.current;
  }
  useEffect(() => {
    let active = true;
    readBook(initial.id)
      .then((value) => {
        if (active) {
          bookRef.current = value;
          setBook(value);
          setReady(true);
        }
      })
      .catch(() =>
        setMessage("Не удалось открыть сохранённый черновик этой вкладки."),
      );
    return () => {
      active = false;
    };
  }, [initial.id]);
  useEffect(() => {
    if (!ready) return;
    const tick = () =>
      setSeconds(Math.max(0, Math.ceil((end.current - Date.now()) / 1000)));
    const timer = setInterval(tick, 500);
    const flush = () => {
      if (!conflict && server.current.status === "ACTIVE")
        void sync().catch((e) => setMessage(errorMessage(e)));
    };
    const queue = setInterval(flush, 1200);
    window.addEventListener("online", flush);
    return () => {
      clearInterval(timer);
      clearInterval(queue);
      window.removeEventListener("online", flush);
    };
  }, [ready, conflict]);
  useEffect(() => {
    if (seconds > 0 || server.current.status !== "ACTIVE") return;
    const refresh = () =>
      api<Session>(path)
        .then((fresh) => {
          accept(fresh);
          end.current = Date.now() + fresh.remainingSeconds * 1000;
        })
        .catch((e) => setMessage(errorMessage(e)));
    void refresh();
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [seconds, path]);
  useEffect(() => {
    let active = true;
    const tick = async () => {
      try {
        const clock = await api<{
          remainingSeconds: number;
          status: string;
          announcement: string;
        }>("/stand" + path + "/clock");
        if (!active) return;
        setAnnouncement(clock.announcement);
        end.current = Date.now() + clock.remainingSeconds * 1000;
        if (clock.status !== server.current.status) {
          accept({ ...server.current, status: clock.status });
          setMessage("Приём ответов закрыт сервером.");
        }
      } catch {
        /* Offline drafts stay editable until the last known deadline. */
      }
    };
    const timer = setInterval(tick, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [path]);
  useEffect(() => {
    const record = (type: string) => {
      if (server.current.status === "ACTIVE")
        void api(
          path + "/proctor-events",
          "POST",
          { eventType: type },
          crypto.randomUUID(),
        ).catch(() => {});
    };
    const visibility = () => {
      if (document.hidden) record("TAB_HIDDEN");
    };
    const fullscreen = () => {
      if (!document.fullscreenElement) record("FULLSCREEN_EXIT");
    };
    const clipboard = (event: Event) => {
      if (server.current.status !== "ACTIVE") return;
      event.preventDefault();
      record("CLIPBOARD_" + event.type.toUpperCase());
    };
    const print = () => record("PRINT_ATTEMPT");
    document.addEventListener("visibilitychange", visibility);
    document.addEventListener("fullscreenchange", fullscreen);
    ["copy", "cut", "paste"].forEach((name) =>
      document.addEventListener(name, clipboard),
    );
    window.addEventListener("beforeprint", print);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      document.removeEventListener("fullscreenchange", fullscreen);
      ["copy", "cut", "paste"].forEach((name) =>
        document.removeEventListener(name, clipboard),
      );
      window.removeEventListener("beforeprint", print);
    };
  }, [path]);
  const task = session.tasks[Math.min(book.index, session.tasks.length - 1)];
  if (!task) return <p>В варианте нет заданий.</p>;
  const id = task.taskId,
    pending = Object.keys(book.pending).length,
    raw = book.pending[id]?.raw ?? task.answer?.raw ?? "";
  const editable =
    ready && !closing && session.status === "ACTIVE" && seconds > 0;
  const answered = session.tasks.filter((t) =>
    (book.pending[t.taskId]?.raw ?? t.answer?.raw ?? "").trim(),
  ).length;
  const change = (value: string) => {
    const now = bookRef.current;
    update({
      ...now,
      pending: {
        ...now.pending,
        [id]: {
          raw: value,
          revision:
            server.current.tasks.find((t) => t.taskId === id)?.answer
              ?.revision ?? 0,
          key: crypto.randomUUID(),
        },
      },
    });
  };
  async function finish() {
    setClosing(true);
    try {
      await sync();
      if (Object.keys(bookRef.current.pending).length)
        throw Error("Сначала дождитесь сохранения всех ответов.");
      await api(path + "/submit", "POST", undefined, crypto.randomUUID());
      await writes.current;
      sessionStorage.removeItem("oge.live.book." + initial.id);
      done();
    } catch (e) {
      setMessage(errorMessage(e));
      setClosing(false);
      setConfirm(false);
    }
  }
  return (
    <>
      <div className="livebar">
        <h1>Экзаменационный бланк</h1>
        <strong>
          Осталось {Math.floor(seconds / 3600)}:
          {String(Math.floor(seconds / 60) % 60).padStart(2, "0")}:
          {String(seconds % 60).padStart(2, "0")}
        </strong>
      </div>
      {announcement && (
        <p role="status">Сообщение организатора · {announcement}</p>
      )}
      <div className="paper exam-paper">
        <div className="numbers">
          {session.tasks.map((t, i) => (
            <button
              key={t.taskId}
              className={i === book.index ? "current" : ""}
              aria-current={i === book.index ? "step" : undefined}
              onClick={() => {
                update({ ...bookRef.current, index: i });
                setFormula("");
                if (!conflict)
                  void sync().catch((e) => setMessage(errorMessage(e)));
              }}
              disabled={!ready}
            >
              {i + 1}
              {book.flags[t.taskId]
                ? " ⚑"
                : (book.pending[t.taskId]?.raw ?? t.answer?.raw)
                  ? " ✓"
                  : ""}
            </button>
          ))}
        </div>
        <details>
          <summary>Справочные материалы</summary>
          {(subject === "MATH"
            ? ["math_ref_alg", "math_ref_geo", "math_ref_pow", "math_ref_sq"]
            : ["phys_ref_table1", "phys_ref_table2"]
          ).map((file, i) => (
            <img
              key={file}
              style={{ maxWidth: "100%", display: "block" }}
              src={"./reference/" + file + ".png"}
              alt={"Справочный лист " + (i + 1)}
            />
          ))}
        </details>
        {seconds <= 300 && (
          <p role="status">
            {seconds === 0
              ? "Время экзамена истекло"
              : "До завершения осталось менее пяти минут"}
          </p>
        )}
        <h2>Задание {task.ordinal}</h2>
        <Material body={task.body} />
        <label>
          Ваш ответ
          <textarea
            value={raw}
            disabled={!editable}
            rows={task.answerType === "ESSAY" ? 6 : 2}
            onChange={(e) => change(e.target.value)}
          />
        </label>
        {task.answerType === "ESSAY" && (
          <details>
            <summary>Ввод формулы</summary>
            <label>
              Формула LaTeX
              <input
                value={formula}
                onChange={(e) => setFormula(e.target.value)}
              />
            </label>
            <div
              dangerouslySetInnerHTML={{
                __html: katex.renderToString(formula, {
                  throwOnError: false,
                  trust: false,
                }),
              }}
            />
            <button
              disabled={!editable || !formula}
              onClick={() => {
                change(raw + " $" + formula + "$");
                setFormula("");
              }}
            >
              Добавить в ответ
            </button>
          </details>
        )}
        <label>
          <input
            type="checkbox"
            checked={!!book.flags[id]}
            disabled={!editable}
            onChange={(e) =>
              update({
                ...bookRef.current,
                flags: { ...bookRef.current.flags, [id]: e.target.checked },
              })
            }
          />{" "}
          Отметить для возврата
        </label>
        <details>
          <summary>Личные заметки · не проверяются</summary>
          <textarea
            disabled={!editable}
            value={book.notes[id] || ""}
            onChange={(e) =>
              update({
                ...bookRef.current,
                notes: { ...bookRef.current.notes, [id]: e.target.value },
              })
            }
          />
        </details>
        <p role="status">
          {pending ? "Ожидают отправки: " + pending : "Все изменения сохранены"}{" "}
          · Заполнено {answered} из {session.tasks.length}
        </p>
        {message && <p role="alert">{message}</p>}
        {conflict && (
          <div>
            <p>
              Ответ изменился в другой вкладке. Выберите версию для задания{" "}
              {session.tasks.find((t) => t.taskId === conflict)?.ordinal}.
            </p>
            <p>
              Сервер:{" "}
              {session.tasks.find((t) => t.taskId === conflict)?.answer?.raw}
            </p>
            <p>Черновик: {book.pending[conflict]?.raw}</p>
            {["Оставить мой черновик", "Принять ответ сервера"].map(
              (label, i) => (
                <button
                  key={label}
                  onClick={() => {
                    const now = bookRef.current,
                      p = { ...now.pending };
                    if (i) delete p[conflict];
                    else
                      p[conflict] = {
                        ...p[conflict],
                        revision:
                          session.tasks.find((t) => t.taskId === conflict)
                            ?.answer?.revision ?? 0,
                        key: crypto.randomUUID(),
                      };
                    update({ ...now, pending: p });
                    setConflict("");
                    setMessage("");
                  }}
                >
                  {label}
                </button>
              ),
            )}
          </div>
        )}
        <div className="actions">
          {document.fullscreenEnabled && (
            <button
              onClick={() => {
                void (
                  document.fullscreenElement
                    ? document.exitFullscreen()
                    : document.documentElement.requestFullscreen()
                ).catch((e) => setMessage(errorMessage(e)));
              }}
            >
              Полноэкранный режим
            </button>
          )}
          <button
            disabled={closing || (session.status === "ACTIVE" && !!pending)}
            onClick={done}
          >
            В кабинет
          </button>
          {editable && (
            <button className="primary" onClick={() => setConfirm(true)}>
              Завершить экзамен
            </button>
          )}
        </div>
        {confirm && (
          <div
            className="confirm"
            role="group"
            aria-label="Подтверждение сдачи"
          >
            <strong>
              Отправить работу? Без ответа осталось{" "}
              {session.tasks.length - answered}.
            </strong>
            <p>
              Отмечены для возврата:{" "}
              {session.tasks
                .filter((t) => book.flags[t.taskId])
                .map((t) => t.ordinal)
                .join(", ") || "нет"}
              . После отправки ответы изменить нельзя.
            </p>
            <button disabled={closing} onClick={() => setConfirm(false)}>
              Продолжить экзамен
            </button>{" "}
            <button
              className="primary"
              disabled={closing || !!conflict}
              onClick={finish}
            >
              Подтвердить сдачу
            </button>
          </div>
        )}
      </div>
    </>
  );
}
