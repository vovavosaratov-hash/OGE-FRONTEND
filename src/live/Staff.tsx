import { useCallback, useEffect, useState } from "react";
import {
  api,
  errorMessage,
  statusName,
  subjectName,
  type Assignment,
  type Review,
  type Audit,
} from "./api";
import { Publications, Intervention, Rooms, Accounts } from "./Operations";
import { subscribe } from "./events";
import { BulkAssign } from "./BulkAssign";
import { JournalExport } from "./Journal";
import Material from "./Material";

function ReviewForm({
  item,
  senior,
  finished,
}: {
  item: Review;
  senior: boolean;
  finished: () => void;
}) {
  const [scores, setScores] = useState<Record<string, number>>(() =>
      JSON.parse(sessionStorage.getItem("oge.scores." + item.id) || "{}"),
    ),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState("");
  const criteria = Array.isArray(item.criteria)
    ? item.criteria
    : item.criteria.criteria || [];
  async function save() {
    if (!window.confirm("Отправить итоговую оценку?")) return;
    setBusy(true);
    try {
      if (senior)
        await api("/reviews/disputes/" + item.id + "/resolve", "POST", {
          scores,
        });
      else {
        await api("/reviews/" + item.id + "/scores", "PUT", { scores });
        await api("/reviews/" + item.id + "/finalize", "POST");
      }
      sessionStorage.removeItem("oge.scores." + item.id);
      finished();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="paper">
      <h2>Проверка ответа</h2>
      <Material body={item.task} />
      <blockquote>{item.answer || "Ответ не дан"}</blockquote>
      {senior && (
        <p>
          Первый эксперт — {item.firstScore}, второй — {item.secondScore}
        </p>
      )}
      {criteria.map((c) => (
        <label key={c.code}>
          Критерий {c.code}
          {c.levels?.map(
            (l: { points: number; description: string }, i: number) => (
              <small key={i}>
                {l.points} — {l.description}
              </small>
            ),
          )}
          <select
            value={scores[c.code] ?? ""}
            onChange={(e) => {
              const next = { ...scores, [c.code]: Number(e.target.value) };
              setScores(next);
              sessionStorage.setItem(
                "oge.scores." + item.id,
                JSON.stringify(next),
              );
            }}
          >
            <option disabled value="">
              Выберите балл
            </option>
            {Array.from({ length: c.maxScore + 1 }, (_, i) => (
              <option key={i}>{i}</option>
            ))}
          </select>
        </label>
      ))}
      <p>Сумма баллов: {Object.values(scores).reduce((a, b) => a + b, 0)}</p>
      {err && <p role="alert">{err}</p>}
      <button
        disabled={
          busy ||
          !criteria.length ||
          Object.keys(scores).length !== criteria.length
        }
        className="primary"
        onClick={save}
      >
        Завершить проверку
      </button>
    </section>
  );
}

export default function Staff({ role }: { role: string }) {
  const [rows, setRows] = useState<Assignment[]>([]),
    [reviews, setReviews] = useState<Review[]>([]),
    [audit, setAudit] = useState<Audit[]>([]);
  const [active, setActive] = useState<Review | null>(null),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false);
  const [starts, setStarts] = useState("");
  const [room, setRoom] = useState("А-101"),
    [seat, setSeat] = useState(1),
    [zoom, setZoom] = useState(100),
    [contrast, setContrast] = useState(false);
  const [login, setLogin] = useState("student"),
    [subject, setSubject] = useState("MATH"),
    [minutes, setMinutes] = useState(235),
    [filter, setFilter] = useState("");
  const [notice, setNotice] = useState(""),
    [newLogin, setNewLogin] = useState(""),
    [password, setPassword] = useState("");
  const senior = role === "SENIOR_EXPERT",
    expert = role === "EXPERT" || senior,
    auditor = role === "AUDITOR";
  const refresh = useCallback(async () => {
    try {
      if (expert)
        setReviews(
          (
            await api<{ items: Review[] }>(
              senior ? "/reviews/disputes" : "/reviews/queue",
            )
          ).items,
        );
      else if (auditor)
        setAudit(
          (
            await api<{ items: Audit[] }>(
              "/audit/events?limit=100" +
                (filter ? "&action=" + encodeURIComponent(filter) : ""),
            )
          ).items,
        );
      else setRows(await api<Assignment[]>("/stand/room"));
      setErr("");
    } catch (e) {
      setErr(errorMessage(e));
    }
  }, [expert, senior, auditor, filter]);
  useEffect(() => {
    void refresh();
    const t = setInterval(refresh, 7000);
    const unsubscribe = subscribe(refresh);
    return () => {
      clearInterval(t);
      unsubscribe();
    };
  }, [refresh]);
  async function act(job: () => Promise<void>) {
    setBusy(true);
    setNotice("");
    try {
      await job();
      await refresh();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="livebar">
        <h1>
          {expert
            ? senior
              ? "Спорные работы"
              : "Экспертная проверка"
            : auditor
              ? "Журнал событий"
              : role === "ADMIN"
                ? "Управление экзаменами"
                : "Аудитория"}
        </h1>
        <button onClick={refresh}>Обновить</button>
      </div>
      {err && <p role="alert">{err}</p>}
      {notice && <p role="status">{notice}</p>}
      {expert ? (
        active ? (
          <ReviewForm
            key={active.id}
            item={active}
            senior={senior}
            finished={() => {
              setActive(null);
              setNotice("Баллы приняты сервером");
              void refresh();
            }}
          />
        ) : (
          <section className="paper">
            <h2>Очередь работ</h2>
            {reviews.length === 0 ? (
              <p>Сейчас работ в очереди нет.</p>
            ) : (
              reviews.map((r, i) => (
                <div className="item" key={r.id}>
                  <div>
                    <strong>Работа {i + 1}</strong>
                    <small>{r.task.text.slice(0, 115)}</small>
                  </div>
                  <button
                    disabled={busy}
                    onClick={() =>
                      act(async () => {
                        if (!senior && !r.owned)
                          await api("/reviews/" + r.id + "/claim", "POST");
                        setActive(r);
                      })
                    }
                  >
                    Открыть проверку
                  </button>
                </div>
              ))
            )}
          </section>
        )
      ) : auditor ? (
        <section className="paper">
          <label>
            Код события
            <input
              placeholder="Например, ANSWER_SAVED"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </label>
          <JournalExport events={audit} />{" "}
          {audit.map((a) => (
            <div key={a.id} className="item">
              <strong>{a.action}</strong>
              <span>{a.objectType}</span>
              <time>{new Date(a.createdAt).toLocaleString("ru")}</time>
            </div>
          ))}
          {!audit.length && <p>Событий нет.</p>}
        </section>
      ) : (
        <>
          <Rooms />
          {role === "ADMIN" && (
            <section className="paper">
              <h2>Новое назначение</h2>
              <form
                className="inline"
                onSubmit={(e) => {
                  e.preventDefault();
                  void act(async () => {
                    await api("/stand/assignments", "POST", {
                      login,
                      subject,
                      minutes,
                      room,
                      seat,
                      zoom,
                      contrast,
                      startsAt: starts ? new Date(starts).toISOString() : null,
                    });
                    setNotice("Экзамен назначен");
                  });
                }}
              >
                <label>
                  Участник
                  <input
                    value={login}
                    required
                    onChange={(e) => setLogin(e.target.value)}
                  />
                </label>
                <label>
                  Предмет
                  <select
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                  >
                    <option value="MATH">Математика</option>
                    <option value="PHYS">Физика</option>
                  </select>
                </label>
                <label>
                  Начало (местное время)
                  <input
                    type="datetime-local"
                    value={starts}
                    onChange={(e) => setStarts(e.target.value)}
                  />
                </label>
                <label>
                  Минуты
                  <input
                    type="number"
                    min={1}
                    max={300}
                    required
                    value={minutes}
                    onChange={(e) => setMinutes(Number(e.target.value))}
                  />
                </label>
                <label>
                  Аудитория
                  <input
                    value={room}
                    required
                    onChange={(e) => setRoom(e.target.value)}
                  />
                </label>
                <label>
                  Место
                  <input
                    type="number"
                    min={1}
                    max={150}
                    value={seat}
                    onChange={(e) => setSeat(Number(e.target.value))}
                  />
                </label>
                <label>
                  Масштаб, %
                  <input
                    type="number"
                    min={100}
                    max={200}
                    value={zoom}
                    onChange={(e) => setZoom(Number(e.target.value))}
                  />
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={contrast}
                    onChange={(e) => setContrast(e.target.checked)}
                  />{" "}
                  Высокий контраст
                </label>
                <button className="primary" disabled={busy}>
                  Назначить экзамен
                </button>
              </form>
              <BulkAssign
                subject={subject}
                room={room}
                minutes={minutes}
                starts={starts}
                zoom={zoom}
                contrast={contrast}
                refresh={refresh}
              />
              <details>
                <summary>Зарегистрировать участника</summary>
                <form
                  className="inline"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void act(async () => {
                      await api("/admin/users", "POST", {
                        login: newLogin,
                        password,
                        roles: ["STUDENT"],
                      });
                      setLogin(newLogin);
                      setPassword("");
                      setNewLogin("");
                      setNotice("Участник зарегистрирован");
                    });
                  }}
                >
                  <label>
                    Новый логин
                    <input
                      required
                      value={newLogin}
                      onChange={(e) => setNewLogin(e.target.value)}
                    />
                  </label>
                  <label>
                    Пароль
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </label>
                  <button disabled={busy}>Создать участника</button>
                </form>
              </details>
            </section>
          )}
          {role === "ADMIN" && (
            <>
              <Accounts />
              <Publications />
            </>
          )}
          <section className="paper">
            <h2>Назначения и ход экзамена</h2>
            {rows.map((r) => (
              <div className="item" key={r.examId + r.login}>
                <div>
                  <strong>
                    {subjectName(r.subject)} · {r.login}
                  </strong>
                  <small>
                    {r.room} · Место {r.seat} · {statusName(r.status)} ·
                    Сохранено ответов {r.saved} из {r.count}
                  </small>
                </div>
                <button
                  disabled={busy}
                  onClick={() =>
                    act(async () => {
                      if (
                        !window.confirm(
                          r.available
                            ? "Закрыть допуск к экзамену?"
                            : "Открыть допуск к экзамену?",
                        )
                      )
                        return;
                      await api(
                        "/stand/exams/" + r.examId + "/admission",
                        "PUT",
                        { available: !r.available },
                      );
                      setNotice(
                        r.available
                          ? "Допуск к новым попыткам закрыт"
                          : "Допуск открыт",
                      );
                    })
                  }
                >
                  {r.available ? "Закрыть допуск" : "Открыть допуск"}
                </button>
                {r.assignmentId && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      const target = window.prompt(
                        "Новое место (1–150)",
                        String(r.seat),
                      );
                      if (target)
                        void act(async () => {
                          await api("/stand/desks/" + r.assignmentId, "PUT", {
                            seat: Number(target),
                          });
                          setNotice("Место обновлено");
                        });
                    }}
                  >
                    Пересадить
                  </button>
                )}
                {r.sessionId && r.status === "ACTIVE" && (
                  <Intervention id={r.sessionId} after={refresh} />
                )}
              </div>
            ))}
          </section>
        </>
      )}
    </>
  );
}
