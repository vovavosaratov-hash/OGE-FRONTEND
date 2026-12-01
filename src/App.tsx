import { useState, useEffect, useRef, type ReactNode } from "react";
import {
  LayoutDashboard,
  BookOpen,
  Users,
  ClipboardCheck,
  Settings,
  Activity,
  BarChart3,
  ArrowUpRight,
  ArrowRight,
  Check,
  Clock,
  ChevronLeft,
  ChevronRight,
  Flag,
  Download,
  Plus,
  ShieldCheck,
  GraduationCap,
  RotateCcw,
  Menu,
  X,
  Info,
  FileText,
} from "lucide-react";
import katex from "katex";
import "katex/dist/katex.min.css";
import { tasks, references, criteria } from "./data";
import {
  subjects,
  statuses,
  answered,
  isFinal,
  remaining,
  time,
  parseCSV,
  type State,
  type Subject,
  type Attempt,
} from "./domain";
import { useStore, dispatch, update, reset, storageWarning } from "./store";
import { log } from "./mock";
type Page =
  | "overview"
  | "exam"
  | "room"
  | "expert"
  | "admin"
  | "monitor"
  | "results";
const nav: {
  id: Page;
  label: string;
  icon: typeof BookOpen;
  module: string;
  description: string;
}[] = [
  {
    id: "overview",
    label: "Обзор платформы",
    icon: LayoutDashboard,
    module: "",
    description: "",
  },
  {
    id: "exam",
    label: "Экзамен",
    icon: BookOpen,
    module: "М1",
    description: "Задания, таймер и сохранение ответов",
  },
  {
    id: "room",
    label: "Аудитория",
    icon: Users,
    module: "М2",
    description: "Готовность мест и проведение экзамена",
  },
  {
    id: "expert",
    label: "Проверка работ",
    icon: ClipboardCheck,
    module: "М3",
    description: "Развёрнутые ответы и критерии оценки",
  },
  {
    id: "admin",
    label: "Администрирование",
    icon: Settings,
    module: "М4",
    description: "Сессии, участники и публикация",
  },
  {
    id: "monitor",
    label: "Мониторинг",
    icon: Activity,
    module: "М5",
    description: "Состояние аудиторий и журнал событий",
  },
  {
    id: "results",
    label: "Мои результаты",
    icon: BarChart3,
    module: "М6",
    description: "Баллы и подробности выполненных работ",
  },
];
function Formula({ value }: { value: string }) {
  return (
    <div
      className="formula"
      dangerouslySetInnerHTML={{
        __html: katex.renderToString(value, {
          throwOnError: false,
          trust: false,
          displayMode: true,
          strict: "ignore",
        }),
      }}
    />
  );
}
function Rich({ text }: { text: string }) {
  return (
    <div className="rich">
      {text.split("\n").map((line, i) => (
        <p key={i}>
          {(line.startsWith("- ") ? "• " + line.slice(2) : line)
            .split(/(\*\*.*?\*\*)/g)
            .map((v, j) =>
              v.startsWith("**") ? (
                <strong key={j}>{v.slice(2, -2)}</strong>
              ) : (
                v
              ),
            )}
        </p>
      ))}
    </div>
  );
}
function Badge({
  children,
  tone = "",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return (
    <span className={`badge ${tone}`}>
      <i />
      {children}
    </span>
  );
}
function Heading({
  title,
  text,
  module,
  children,
}: {
  title: string;
  text: string;
  module: string;
  children?: ReactNode;
}) {
  return (
    <div className="heading">
      <div>
        <div className="eyebrow">{module}</div>
        <h1>{title}</h1>
        <p>{text}</p>
      </div>
      {children}
    </div>
  );
}
function Metric({
  label,
  value,
  note,
  icon: Icon = Activity,
}: {
  label: string;
  value: ReactNode;
  note: string;
  icon?: typeof Activity;
}) {
  return (
    <div className="metric">
      <span>
        {label}
        <Icon size={18} />
      </span>
      <strong>{value}</strong>
      <small>{note}</small>
    </div>
  );
}
function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty">
      <FileText size={32} />
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}
function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    ref.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "Tab") {
        const items = Array.from(
          ref.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]',
          ) ?? [],
        );
        const first = items[0],
          last = items.at(-1);
        if (
          e.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === ref.current)
        ) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, []);
  return (
    <div className="overlay" onClick={close}>
      <section
        tabIndex={-1}
        ref={ref}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="section-head">
          <h2>{title}</h2>
          <button className="icon" aria-label="Закрыть" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}
type Props = {
  state: State;
  act: (fn: () => void, message?: string) => void;
  go: (p: Page) => void;
  now: number;
};
export default function App() {
  const state = useStore();
  const readPage = () =>
    nav.find((n) => n.id === location.hash.slice(1))?.id ?? "overview";
  const [page, setPage] = useState<Page>(readPage);
  const [mobile, setMobile] = useState(false);
  const [toast, setToast] = useState("");
  const [resetOpen, setResetOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  const act = (fn: () => void, message = "Изменения сохранены") => {
    try {
      fn();
      if (message) setToast(message);
    } catch (e) {
      setToast("Ошибка: " + (e as Error).message);
    }
  };
  const go = (p: Page) => {
    setPage(p);
    location.hash = p;
    setMobile(false);
  };
  useEffect(() => {
    const fn = () => setPage(readPage());
    window.addEventListener("hashchange", fn);
    const timer = setInterval(() => setNow(Date.now()), 1000);
    if (storageWarning()) setToast(storageWarning());
    return () => {
      clearInterval(timer);
      window.removeEventListener("hashchange", fn);
    };
  }, []);
  useEffect(() => {
    state.attempts
      .filter((a) => a.status === "active" && now >= a.deadline)
      .forEach((a) =>
        act(
          () => dispatch({ type: "finish", id: a.id }),
          "Время истекло. Ответы сохранены.",
        ),
      );
  }, [now, state.attempts]);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(""), 6500);
      return () => clearTimeout(t);
    }
  }, [toast]);
  const props = { state, act, go, now };
  return (
    <div className="app">
      <aside className={`sidebar ${mobile ? "visible" : ""}`}>
        <a href="#overview" className="brand">
          <span>
            <GraduationCap size={24} />
          </span>
          <b>
            ОГЭ<small>Экзаменационная платформа</small>
          </b>
        </a>
        <div className="nav-caption">РАБОЧЕЕ ПРОСТРАНСТВО</div>
        <nav>
          {nav.map((n) => (
            <button
              className={page === n.id ? "nav active" : "nav"}
              key={n.id}
              onClick={() => go(n.id)}
            >
              <n.icon size={19} />
              <span>{n.label}</span>
              <small>{n.module}</small>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="demo-note">
            <i />
            Учебный стенд
            <p>
              Локальный имитатор API
              <br />
              Только демонстрационные данные
            </p>
          </div>
          <button className="reset" onClick={() => setResetOpen(true)}>
            <RotateCcw size={14} />
            Сбросить демонстрацию
          </button>
          <div className="account">
            <span>Ф</span>
            <div>
              Команда Frontend<small>МАИ · ФИПИ-ОГЭ</small>
            </div>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header>
          <button
            className="icon mobile-menu"
            aria-label="Меню"
            onClick={() => setMobile(!mobile)}
          >
            <Menu />
          </button>
          <div className="breadcrumb">
            Платформа <span>/</span>{" "}
            <b>{nav.find((n) => n.id === page)?.label}</b>
          </div>
          <div className="top-right">
            <span>Учебная кампания 2026</span>
            <i>Ф</i>
          </div>
        </header>
        <main className="content">
          {page === "overview" ? (
            <Overview {...props} />
          ) : page === "exam" ? (
            <Exam {...props} />
          ) : page === "room" ? (
            <Rooms {...props} />
          ) : page === "expert" ? (
            <Expert {...props} />
          ) : page === "admin" ? (
            <Admin {...props} />
          ) : page === "monitor" ? (
            <Monitor {...props} />
          ) : (
            <Results {...props} />
          )}
        </main>
        <footer>
          ВП ТС ОГЭ<span>Учебный проект · Версия 0.1</span>
        </footer>
      </div>
      {toast && (
        <div
          className={`toast ${toast.startsWith("Ошибка") ? "error" : ""}`}
          role="status"
        >
          <Info size={18} />
          <span>{toast}</span>
          <button aria-label="Закрыть сообщение" onClick={() => setToast("")}>
            <X size={16} />
          </button>
        </div>
      )}
      {resetOpen && (
        <Modal title="Сбросить демонстрацию?" close={() => setResetOpen(false)}>
          <p>
            Все ответы, оценки и созданные сессии будут удалены из этого
            браузера.
          </p>
          <div className="actions">
            <button className="btn" onClick={() => setResetOpen(false)}>
              Отмена
            </button>
            <button
              className="btn danger"
              onClick={() =>
                act(() => {
                  reset();
                  sessionStorage.removeItem("oge-participant");
                  setResetOpen(false);
                  go("overview");
                }, "Начальные данные восстановлены")
              }
            >
              Сбросить данные
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
function Overview({ state, go }: Props) {
  return (
    <>
      <Heading
        module="ЕДИНАЯ ЭКЗАМЕНАЦИОННАЯ СРЕДА"
        title="Всё готово к новому старту"
        text="Проведение экзаменов, проверка работ и результаты — в одном пространстве."
      />
      <section className="hero">
        <div>
          <Badge tone="light">Демонстрационный режим</Badge>
          <h2>
            От первого задания
            <br />
            до итогового результата.
          </h2>
          <p>
            Пройдите весь путь участника и посмотрите,
            <br />
            как работают остальные роли платформы.
          </p>
          <button className="btn white" onClick={() => go("exam")}>
            Открыть экзамен <ArrowUpRight size={17} />
          </button>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="orbit" />
          <div className="orbit second" />
          <div className="paper">
            <small>ОГЭ / 2026</small>
            <div className="line" />
            <div className="line short" />
            <span>
              <Check size={27} />
            </span>
            <b>Готов к экзамену</b>
            <small>Математика · Физика</small>
          </div>
          <div className="floating">
            <ShieldCheck size={18} /> Сохранение ответов
          </div>
        </div>
      </section>
      <div className="metrics">
        <Metric
          label="Экзаменационные сессии"
          value={state.rooms.length}
          note="Математика и физика"
          icon={BookOpen}
        />
        <Metric
          label="Участники"
          value={state.attempts.length}
          note="В учебной кампании"
          icon={Users}
        />
        <Metric
          label="Завершённые попытки"
          value={state.attempts.filter(isFinal).length}
          note="Сохранены в этом браузере"
          icon={ClipboardCheck}
        />
        <Metric
          label="Работы на проверке"
          value={
            state.attempts.filter(
              (a) => ["finished", "expired"].includes(a.status) && !a.reviewed,
            ).length
          }
          note="Очередь эксперта"
          icon={Clock}
        />
      </div>
      <div className="section-head">
        <h2>Рабочие пространства</h2>
        <small>6 модулей платформы</small>
      </div>
      <div className="module-grid">
        {nav.slice(1).map((n, i) => (
          <button className="module-card" key={n.id} onClick={() => go(n.id)}>
            <div className="module-top">
              <span className={`module-icon c${i}`}>
                <n.icon size={23} />
              </span>
              <small>
                {n.module}
                <ArrowUpRight size={16} />
              </small>
            </div>
            <h3>{n.label}</h3>
            <p>{n.description}</p>
          </button>
        ))}
      </div>
      <section className="panel onboarding">
        <div>
          <h3>Первый запуск? Начните здесь</h3>
          <p>
            Вход OGE001 / MATH26 → проверка готовности → старт аудитории 301 →
            экзамен → проверка экспертом → публикация результата.
          </p>
        </div>
        <button className="btn" onClick={() => go("exam")}>
          Начать <ArrowRight size={16} />
        </button>
      </section>
    </>
  );
}
function RoomSelect({
  state,
  value,
  change,
}: {
  state: State;
  value: string;
  change: (v: string) => void;
}) {
  return (
    <select
      aria-label="Аудитория"
      value={value}
      onChange={(e) => change(e.target.value)}
    >
      {state.rooms.map((r) => (
        <option key={r.id} value={r.id}>
          {r.number} · {subjects[r.subject]}
        </option>
      ))}
    </select>
  );
}
function Exam({ state, act, go, now }: Props) {
  const [id, setId] = useState(
    () => sessionStorage.getItem("oge-participant") ?? "",
  );
  const [code, setCode] = useState("OGE001");
  const [roomCode, setRoomCode] = useState("MATH26");
  const [ready, setReady] = useState(false);
  const [refOpen, setRefOpen] = useState(false);
  const [finish, setFinish] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const a = state.attempts.find((a) => a.id === id);
  const r = state.rooms.find((r) => r.id === a?.room);
  useEffect(() => {
    if (a?.status !== "active" || !r) return;
    const handler = () => {
      if (document.hidden)
        act(
          () =>
            update((s) =>
              log(s, r.id, "Целостность", "Потеря видимости вкладки участника"),
            ),
          "",
        );
    };
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, [a?.status, r?.id]);
  const leave = () => {
    sessionStorage.removeItem("oge-participant");
    setId("");
    setReady(false);
  };
  if (!a || !r)
    return (
      <>
        <Heading
          module="М1 · УЧАСТНИК"
          title="Вход на экзамен"
          text="Введите код участника и код аудитории."
        />
        <div className="login-grid">
          <section className="panel login">
            <span className="module-icon c0">
              <BookOpen />
            </span>
            <h2>Добро пожаловать</h2>
            <p className="subtle">Учебная экзаменационная сессия</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                act(() => {
                  const p = state.attempts.find(
                    (a) =>
                      a.code === code.trim() &&
                      state.rooms.some(
                        (r) => r.id === a.room && r.code === roomCode.trim(),
                      ),
                  );
                  if (!p) throw Error("Проверьте код участника и аудитории");
                  sessionStorage.setItem("oge-participant", p.id);
                  setId(p.id);
                }, "Вход выполнен");
              }}
            >
              <label>
                Код участника
                <input
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </label>
              <label>
                Код аудитории
                <input
                  required
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value)}
                />
              </label>
              <button className="btn primary full">
                Продолжить <ArrowRight size={17} />
              </button>
            </form>
          </section>
          <section className="login-help">
            <div className="eyebrow">ДОСТУП ДЛЯ ДЕМОНСТРАЦИИ</div>
            <h2>Выберите свой предмет</h2>
            {state.attempts.map((p) => {
              const room = state.rooms.find((r) => r.id === p.room)!;
              return (
                <button
                  key={p.id}
                  className="credential"
                  onClick={() => {
                    setCode(p.code);
                    setRoomCode(room.code);
                  }}
                >
                  <span>
                    <b>{subjects[room.subject]}</b>
                    <small>
                      {p.code} / {room.code}
                    </small>
                  </span>
                  <ArrowUpRight size={17} />
                </button>
              );
            })}
            <p>
              Это имитация входа. Все роли доступны для демонстрации. Не вводите
              реальные персональные данные.
            </p>
          </section>
        </div>
      </>
    );
  const ts = tasks[r.subject];
  const t = ts[a.current] ?? ts[0];
  if (a.status === "ready")
    return (
      <>
        <Heading
          module="М1 · ПОДГОТОВКА"
          title="Перед началом экзамена"
          text={`${subjects[r.subject]} · Аудитория ${r.number}`}
        >
          <button className="btn" onClick={leave}>
            Сменить участника
          </button>
        </Heading>
        <div className="columns">
          <section className="panel">
            <h2>Проверка рабочего места</h2>
            <div className="check-row">
              <span>Размер окна</span>
              <Badge tone={innerWidth >= 1024 ? "green" : "amber"}>
                {innerWidth >= 1024 ? "Готово" : "Рекомендуется от 1024 px"}
              </Badge>
            </div>
            <div className="check-row">
              <span>Рендеринг формул</span>
              <Formula value="a^2+b^2=c^2" />
            </div>
            <div className="check-row">
              <span>Справочные материалы</span>
              <Badge tone="green">Включены в сборку</Badge>
            </div>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={ready}
                onChange={(e) => setReady(e.target.checked)}
              />
              Формула читается, инструкция понятна
            </label>
            <button
              className="btn primary"
              disabled={!ready || a.checked}
              onClick={() =>
                act(
                  () => dispatch({ type: "check", id: a.id }),
                  "Готовность передана организатору",
                )
              }
            >
              {a.checked ? "Готовность подтверждена" : "Подтвердить готовность"}
            </button>
          </section>
          <section className="panel">
            <h2>Инструкция участника</h2>
            <p>
              В учебном варианте 6 заданий: 4 с кратким ответом и 2 с
              развёрнутым. Это демонстрационные задания, не официальный КИМ.
            </p>
            <ul className="instruction">
              <li>Продолжительность: {r.duration + a.extra} минут.</li>
              <li>
                Можно переходить между заданиями и отмечать их для возврата.
              </li>
              <li>
                Ответы сохраняются в этом браузере после каждого изменения.
              </li>
              <li>Развёрнутые ответы проверит эксперт.</li>
            </ul>
            <div className="notice">
              <Clock size={18} />
              После подтверждения готовности запустите сессию из кабинета
              организатора.
            </div>
            <button className="btn" onClick={() => go("room")}>
              Открыть аудиторию <ArrowUpRight size={16} />
            </button>
          </section>
        </div>
      </>
    );
  if (isFinal(a))
    return (
      <>
        <Heading
          module="М1 · ПОПЫТКА ЗАВЕРШЕНА"
          title={statuses[a.status]}
          text="Ввод ответов закрыт. Работа сохранена в учебном стенде."
        />
        <section className="panel completion">
          <div className="success">
            <Check size={35} />
          </div>
          <h2>
            {a.status === "terminated"
              ? "Попытка прекращена"
              : "Ваша работа сохранена"}
          </h2>
          <p>
            {subjects[r.subject]} ·{" "}
            {Object.values(a.answers).filter(answered).length} из 6 заданий с
            ответом
          </p>
          <div className="actions">
            <button className="btn primary" onClick={() => go("expert")}>
              Перейти к проверке
            </button>
            <button className="btn" onClick={() => go("results")}>
              Мои результаты
            </button>
            <button className="btn" onClick={leave}>
              Другой участник
            </button>
          </div>
        </section>
      </>
    );
  const ans = a.answers[t.id] ?? { text: "", formula: "" };
  const count = Object.values(a.answers).filter(answered).length;
  const select = (n: number) =>
    act(
      () =>
        update((s) => {
          s.attempts.find((p) => p.id === a.id)!.current = n;
        }),
      "",
    );
  return (
    <div
      className={a.contrast ? "exam contrast" : "exam"}
      style={{ fontSize: `${a.scale}%` }}
    >
      <Heading
        module={`М1 · ${subjects[r.subject].toUpperCase()}`}
        title="Экзаменационная работа"
        text={`${a.code} · Аудитория ${r.number} · Учебный вариант`}
      >
        <div
          className={`timer ${remaining(a.deadline, now) < 300 ? "urgent" : ""}`}
        >
          <Clock size={21} />
          <div>
            <small>Осталось времени</small>
            <strong>{time(remaining(a.deadline, now))}</strong>
          </div>
        </div>
      </Heading>
      {r.message && (
        <div className="notice">
          <Info size={18} />
          Организатор: {r.message}
        </div>
      )}
      <div className="exam-layout">
        <aside className="panel task-nav">
          <div className="section-head">
            <h3>Задания</h3>
            <small>{count} / 6</small>
          </div>
          <div className="progress">
            <i style={{ width: `${(count / 6) * 100}%` }} />
          </div>
          <div className="task-grid">
            {ts.map((task, i) => (
              <button
                className={`${a.current === i ? "selected " : ""}${answered(a.answers[task.id]) ? "answered" : ""}`}
                key={task.id}
                aria-label={`Задание ${i + 1}${answered(a.answers[task.id]) ? ", есть ответ" : ""}`}
                aria-current={a.current === i ? "step" : undefined}
                onClick={() => select(i)}
              >
                {i + 1}
                {a.flags.includes(task.id) && <Flag size={11} />}
              </button>
            ))}
          </div>
          <p className="subtle">
            Зелёный — есть ответ
            <br />
            Флажок — вернуться позже
          </p>
          <button className="btn full" onClick={() => setRefOpen(true)}>
            <BookOpen size={15} />
            Справочные материалы
          </button>
          <button
            className="btn primary full"
            onClick={() => {
              setFinish(true);
              setConfirm(false);
            }}
          >
            Завершить экзамен
          </button>
          <small className="local-status">
            <Check size={13} />
            Сохранение в этом браузере
          </small>
        </aside>
        <section className="panel task">
          <div className="section-head">
            <Badge>
              {t.kind === "short" ? "Краткий ответ" : "Развёрнутый ответ"}
            </Badge>
            <button
              className={`flag ${a.flags.includes(t.id) ? "marked" : ""}`}
              onClick={() =>
                act(
                  () =>
                    update((s) => {
                      const p = s.attempts.find((p) => p.id === a.id)!;
                      p.flags = p.flags.includes(t.id)
                        ? p.flags.filter((id) => id !== t.id)
                        : [...p.flags, t.id];
                    }),
                  "",
                )
              }
            >
              <Flag size={16} />
              {a.flags.includes(t.id) ? "Отмечено" : "Вернуться позже"}
            </button>
          </div>
          <h2>Задание {t.number}</h2>
          <p className="task-text">{t.text}</p>
          {t.formula && <Formula value={t.formula} />}
          <div className="answer-area">
            <label>
              {t.kind === "short" ? "Ваш ответ" : "Ваше решение"}
              {t.kind === "short" ? (
                <input
                  className="short-answer"
                  inputMode="decimal"
                  placeholder="Введите число"
                  value={ans.text}
                  onChange={(e) =>
                    act(
                      () =>
                        dispatch({
                          type: "answer",
                          id: a.id,
                          task: t.id,
                          value: { ...ans, text: e.target.value },
                        }),
                      "",
                    )
                  }
                />
              ) : (
                <textarea
                  rows={7}
                  maxLength={20000}
                  placeholder="Запишите ход решения. Поддерживаются **жирный текст**, абзацы и списки через -"
                  value={ans.text}
                  onChange={(e) =>
                    act(
                      () =>
                        dispatch({
                          type: "answer",
                          id: a.id,
                          task: t.id,
                          value: { ...ans, text: e.target.value },
                        }),
                      "",
                    )
                  }
                />
              )}
            </label>
            {t.kind === "short" ? (
              <small>
                Введите целое число или дробь. Единицы измерения не нужны.
              </small>
            ) : (
              <>
                <label>
                  Формула LaTeX (необязательно)
                  <input
                    maxLength={2000}
                    value={ans.formula}
                    placeholder="x = \\frac{5 \\pm 1}{2}"
                    onChange={(e) =>
                      act(
                        () =>
                          dispatch({
                            type: "answer",
                            id: a.id,
                            task: t.id,
                            value: { ...ans, formula: e.target.value },
                          }),
                        "",
                      )
                    }
                  />
                </label>
                {answered(ans) && (
                  <div className="answer-preview">
                    <small>ПРЕДПРОСМОТР ОТВЕТА</small>
                    <Rich text={ans.text} />
                    {ans.formula && <Formula value={ans.formula} />}
                  </div>
                )}
              </>
            )}
          </div>
          <details className="notes">
            <summary>Черновик · не проверяется</summary>
            <textarea
              aria-label="Черновик"
              rows={3}
              value={a.notes[t.id] ?? ""}
              onChange={(e) =>
                act(
                  () =>
                    update((s) => {
                      s.attempts.find((p) => p.id === a.id)!.notes[t.id] =
                        e.target.value;
                    }),
                  "",
                )
              }
            />
          </details>
          <div className="task-footer">
            <button
              className="btn"
              disabled={a.current === 0}
              onClick={() => select(a.current - 1)}
            >
              <ChevronLeft size={16} />
              Назад
            </button>
            <small>{t.number} из 6</small>
            <button
              className="btn"
              disabled={a.current === 5}
              onClick={() => select(a.current + 1)}
            >
              Далее
              <ChevronRight size={16} />
            </button>
          </div>
        </section>
      </div>
      {refOpen && (
        <Modal
          title={`Справочные материалы · ${subjects[r.subject]}`}
          close={() => setRefOpen(false)}
        >
          {references[r.subject].map(([title, formula]) => (
            <div className="reference" key={title}>
              <h3>{title}</h3>
              <Formula value={formula} />
            </div>
          ))}
        </Modal>
      )}
      {finish && (
        <Modal title="Завершить экзамен?" close={() => setFinish(false)}>
          <p>После завершения ответы нельзя будет изменить.</p>
          <div className="summary">
            <div>
              <strong>{count}</strong>с ответом
            </div>
            <div>
              <strong>{6 - count}</strong>без ответа
            </div>
            <div>
              <strong>{a.flags.length}</strong>отмечено
            </div>
          </div>
          <p>
            Без ответа:{" "}
            {ts
              .filter((t) => !answered(a.answers[t.id]))
              .map((t) => t.number)
              .join(", ") || "нет"}
          </p>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={confirm}
              onChange={(e) => setConfirm(e.target.checked)}
            />
            Я проверил ответы и хочу завершить работу
          </label>
          <div className="actions">
            <button className="btn" onClick={() => setFinish(false)}>
              Продолжить
            </button>
            <button
              className="btn primary"
              disabled={!confirm}
              onClick={() =>
                act(() => {
                  dispatch({ type: "finish", id: a.id });
                  setFinish(false);
                }, "Работа передана на проверку")
              }
            >
              Подтвердить завершение
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
function Rooms({ state, act, now }: Props) {
  const [rid, setRid] = useState(state.rooms[0].id);
  const r = state.rooms.find((r) => r.id === rid) ?? state.rooms[0];
  const list = state.attempts.filter((a) => a.room === r.id);
  const [start, setStart] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [manage, setManage] = useState<Attempt | null>(null);
  const [reason, setReason] = useState("Технический сбой рабочего места");
  const [minutes, setMinutes] = useState(5);
  const [message, setMessage] = useState("");
  return (
    <>
      <Heading
        module="М2 · ОРГАНИЗАТОР"
        title={`Аудитория ${r.number}`}
        text="Подготовка рабочих мест и контроль экзаменационной сессии."
      >
        <RoomSelect state={state} value={r.id} change={setRid} />
      </Heading>
      <div className="metrics three">
        <Metric
          label="Участники"
          value={list.length}
          note={`${subjects[r.subject]} · ${r.duration} минут`}
          icon={Users}
        />
        <Metric
          label="Рабочие места готовы"
          value={`${list.filter((a) => a.checked).length} / ${list.length}`}
          note="Подтверждение участников"
          icon={ShieldCheck}
        />
        <Metric
          label="Код аудитории"
          value={r.code}
          note="Для входа в учебный экзамен"
          icon={BookOpen}
        />
      </div>
      <section className="panel">
        <div className="section-head">
          <div>
            <h2>Рабочие места</h2>
            <p className="subtle">
              {r.status === "preparation"
                ? "Ожидание старта"
                : r.status === "active"
                  ? "Экзамен запущен"
                  : "Сессия завершена"}
            </p>
          </div>
          {r.status === "preparation" && (
            <div className="actions">
              <button
                className="btn"
                onClick={() =>
                  act(
                    () =>
                      update((s) => {
                        s.rooms.find((x) => x.id === r.id)!.code = crypto
                          .randomUUID()
                          .slice(0, 6)
                          .toUpperCase();
                        log(s, r.id, "Код", "Код аудитории перевыпущен");
                      }),
                    "Новый код действует, старый аннулирован",
                  )
                }
              >
                Обновить код
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  setStart(true);
                  setConfirm(false);
                }}
              >
                Начать экзамен <ArrowRight size={16} />
              </button>
            </div>
          )}
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Место / участник</th>
                <th>Готовность</th>
                <th>Состояние</th>
                <th>Ответы</th>
                <th>Время</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((a, i) => (
                <tr key={a.id}>
                  <td>
                    <div className="person">
                      <span>{String(i + 1).padStart(2, "0")}</span>
                      <div>
                        <b>{a.name}</b>
                        <small>{a.code}</small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <Badge tone={a.checked ? "green" : "amber"}>
                      {a.checked ? "Готово" : "Ожидание"}
                    </Badge>
                  </td>
                  <td>{statuses[a.status]}</td>
                  <td>
                    {Object.values(a.answers).filter(answered).length} / 6
                  </td>
                  <td className="mono">
                    {a.status === "active"
                      ? time(remaining(a.deadline, now))
                      : "—"}
                  </td>
                  <td>
                    <button
                      className="btn small"
                      disabled={isFinal(a)}
                      onClick={() => setManage(a)}
                    >
                      Действия
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel">
        <h2>Сообщение аудитории</h2>
        <p className="subtle">Участники увидят сообщение над заданиями.</p>
        <div className="inline-form">
          <input
            aria-label="Сообщение участникам"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={500}
            placeholder="Например: до конца экзамена осталось 15 минут"
          />
          <button
            className="btn"
            disabled={!message.trim()}
            onClick={() =>
              act(
                () =>
                  update((s) => {
                    s.rooms.find((x) => x.id === r.id)!.message =
                      message.trim();
                    log(s, r.id, "Сообщение", message.trim());
                  }),
                "Сообщение отправлено",
              )
            }
          >
            Отправить
          </button>
        </div>
      </section>
      {start && (
        <Modal title="Начать экзамен?" close={() => setStart(false)}>
          <p>
            {subjects[r.subject]} · {r.duration} минут. Для запуска все
            участники должны подтвердить готовность.
          </p>
          <p>
            Не готовы:{" "}
            {list
              .filter((a) => !a.checked)
              .map((a) => a.code)
              .join(", ") || "нет"}
            .
          </p>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={confirm}
              onChange={(e) => setConfirm(e.target.checked)}
            />
            Инструктаж проведён, состав участников проверен
          </label>
          <button
            className="btn primary"
            disabled={!confirm}
            onClick={() =>
              act(() => {
                dispatch({ type: "start", room: r.id });
                setStart(false);
              }, "Экзамен начат")
            }
          >
            Подтвердить старт
          </button>
        </Modal>
      )}
      {manage && (
        <Modal
          title={`Действия · ${manage.code}`}
          close={() => setManage(null)}
        >
          <label>
            Причина
            <textarea
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <label>
            Компенсация, минуты
            <input
              type="number"
              min={1}
              max={60}
              value={minutes}
              onChange={(e) => setMinutes(Number(e.target.value))}
            />
          </label>
          <div className="actions">
            <button
              className="btn"
              onClick={() =>
                act(() => {
                  dispatch({
                    type: "compensate",
                    id: manage.id,
                    minutes,
                    reason,
                  });
                  setManage(null);
                }, "Время компенсировано")
              }
            >
              Добавить время
            </button>
            <button
              className="btn danger"
              onClick={() => {
                if (
                  window.confirm(
                    "Прекратить попытку? Ответы сохранятся, продолжить будет нельзя.",
                  )
                )
                  act(() => {
                    dispatch({ type: "terminate", id: manage.id, reason });
                    setManage(null);
                  }, "Попытка прекращена, акт записан");
              }}
            >
              Прекратить с актом
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
function Expert({ state, act }: Props) {
  const [subject, setSubject] = useState("all");
  const [selected, setSelected] = useState("");
  const [confirm, setConfirm] = useState(false);
  const queue = state.attempts.filter((a) =>
    ["finished", "expired"].includes(a.status),
  );
  const filtered = queue.filter(
    (a) =>
      subject === "all" ||
      state.rooms.find((r) => r.id === a.room)?.subject === subject,
  );
  const a = filtered.find((a) => a.id === selected) ?? filtered[0];
  const r = state.rooms.find((r) => r.id === a?.room);
  return (
    <>
      <Heading
        module="М3 · ЭКСПЕРТ"
        title="Проверка работ"
        text="Обезличенные ответы и единые критерии оценивания."
      >
        <select
          aria-label="Фильтр предмета"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
        >
          <option value="all">Все предметы</option>
          <option value="math">Математика</option>
          <option value="physics">Физика</option>
        </select>
      </Heading>
      <div className="metrics three">
        <Metric
          label="Поступило работ"
          value={queue.length}
          note="Завершённые экзамены"
          icon={FileText}
        />
        <Metric
          label="Ожидают проверки"
          value={queue.filter((a) => !a.reviewed).length}
          note="Доступны эксперту"
          icon={Clock}
        />
        <Metric
          label="Проверено"
          value={queue.filter((a) => a.reviewed).length}
          note="Оценки отправлены"
          icon={ClipboardCheck}
        />
      </div>
      {!a || !r ? (
        <section className="panel">
          <Empty
            title="Пока нет работ для проверки"
            text="Завершите экзамен участника. Его развёрнутые ответы автоматически появятся здесь."
          />
        </section>
      ) : (
        <div className="expert-layout">
          <aside className="panel queue">
            <h3>Очередь работ</h3>
            {filtered.map((p) => (
              <button
                key={p.id}
                className={`queue-item ${a.id === p.id ? "selected" : ""}`}
                onClick={() => setSelected(p.id)}
              >
                <span>
                  <b>Работа {String(queue.indexOf(p) + 1).padStart(3, "0")}</b>
                  <small>
                    {
                      subjects[
                        state.rooms.find((r) => r.id === p.room)!.subject
                      ]
                    }
                  </small>
                </span>
                {p.reviewed ? <Check size={17} /> : <ChevronRight size={17} />}
              </button>
            ))}
          </aside>
          <div>
            <section className="panel review-head">
              <div>
                <h2>Работа {String(queue.indexOf(a) + 1).padStart(3, "0")}</h2>
                <p className="subtle">
                  {subjects[r.subject]} · Персональные данные скрыты
                </p>
              </div>
              <Badge tone={a.reviewed ? "green" : "amber"}>
                {a.reviewed ? "Оценка отправлена" : "На проверке"}
              </Badge>
            </section>
            {tasks[r.subject]
              .filter((t) => t.kind === "extended")
              .map((t) => (
                <section className="panel review-task" key={t.id}>
                  <h3>Задание {t.number}</h3>
                  <p>{t.text}</p>
                  {t.formula && <Formula value={t.formula} />}
                  <div className="review-columns">
                    <div className="answer-preview">
                      <small>ОТВЕТ УЧАСТНИКА</small>
                      <Rich
                        text={
                          a.answers[t.id]?.text || "Текстовый ответ отсутствует"
                        }
                      />
                      {a.answers[t.id]?.formula && (
                        <Formula value={a.answers[t.id].formula} />
                      )}
                    </div>
                    <div>
                      <h4>Критерии оценивания</h4>
                      {criteria.map((c, i) => (
                        <label className="criterion" key={c}>
                          {c}
                          <select
                            disabled={a.reviewed}
                            value={a.marks[`${t.id}:${i}`] ?? ""}
                            onChange={(e) =>
                              act(
                                () =>
                                  dispatch({
                                    type: "review",
                                    id: a.id,
                                    marks: {
                                      ...a.marks,
                                      [`${t.id}:${i}`]: Number(e.target.value),
                                    },
                                    submit: false,
                                  }),
                                "",
                              )
                            }
                          >
                            <option value="" disabled>
                              Выберите балл
                            </option>
                            <option value={0}>0 из 1</option>
                            <option value={1}>1 из 1</option>
                          </select>
                        </label>
                      ))}
                    </div>
                  </div>
                </section>
              ))}
            <section className="panel review-footer">
              <div>
                <h3>
                  За развёрнутые ответы:{" "}
                  {Object.values(a.marks).reduce((s, n) => s + n, 0)} / 4
                </h3>
                <small>
                  Черновик сохраняется при каждом изменении. Отправленная оценка
                  блокируется.
                </small>
              </div>
              <button
                className="btn primary"
                disabled={a.reviewed}
                onClick={() => setConfirm(true)}
              >
                Отправить оценку
              </button>
            </section>
          </div>
        </div>
      )}
      {a && confirm && (
        <Modal title="Отправить оценку?" close={() => setConfirm(false)}>
          <p>
            Проверьте все критерии. После отправки редактирование будет закрыто.
          </p>
          <div className="actions">
            <button className="btn" onClick={() => setConfirm(false)}>
              Назад
            </button>
            <button
              className="btn primary"
              onClick={() =>
                act(() => {
                  dispatch({
                    type: "review",
                    id: a.id,
                    marks: a.marks,
                    submit: true,
                  });
                  setConfirm(false);
                }, "Оценка отправлена")
              }
            >
              Подтвердить
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
function Admin({ state, act }: Props) {
  const [tab, setTab] = useState("sessions");
  const [create, setCreate] = useState(false);
  const [rid, setRid] = useState(state.rooms[0].id);
  const r = state.rooms.find((r) => r.id === rid) ?? state.rooms[0];
  const [sub, setSub] = useState<Subject>("math");
  const [num, setNum] = useState("303");
  const [duration, setDuration] = useState(30);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [csv, setCsv] = useState("participant;name\nOGE003;Демо-участник 03");
  const [preview, setPreview] = useState(false);
  const [publish, setPublish] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [name, setName] = useState("");
  const [role, setRole] = useState("Организатор");
  const parsed = parseCSV(csv);
  return (
    <>
      <Heading
        module="М4 · АДМИНИСТРАТОР"
        title="Управление кампанией"
        text="Сессии, распределение участников и публикация результатов."
      >
        <button className="btn primary" onClick={() => setCreate(true)}>
          <Plus size={17} />
          Новая сессия
        </button>
      </Heading>
      <div className="tabs">
        {[
          ["sessions", "Сессии"],
          ["participants", "Участники"],
          ["staff", "Персонал"],
        ].map(([id, title]) => (
          <button
            key={id}
            className={tab === id ? "active" : ""}
            onClick={() => setTab(id)}
          >
            {title}
          </button>
        ))}
      </div>
      {tab === "sessions" ? (
        <section className="panel">
          <div className="section-head">
            <h2>Экзаменационные сессии</h2>
            <small>Всего: {state.rooms.length}</small>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Предмет</th>
                  <th>Дата</th>
                  <th>Аудитория</th>
                  <th>Статус</th>
                  <th>Результаты</th>
                </tr>
              </thead>
              <tbody>
                {state.rooms.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <b>{subjects[r.subject]}</b>
                      <small className="table-small">
                        Учебный пакет · 6 заданий · {r.duration} мин
                      </small>
                    </td>
                    <td>{r.date}</td>
                    <td>{r.number}</td>
                    <td>
                      <Badge tone={r.status === "active" ? "green" : ""}>
                        {r.status === "preparation"
                          ? "Подготовка"
                          : r.status === "active"
                            ? "Запущена"
                            : "Завершена"}
                      </Badge>
                    </td>
                    <td>
                      {r.published ? (
                        <Badge tone="green">Опубликованы</Badge>
                      ) : (
                        <button
                          className="btn small"
                          onClick={() => {
                            setPublish(r.id);
                            setConfirm(false);
                          }}
                        >
                          Опубликовать
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : tab === "participants" ? (
        <>
          <section className="panel">
            <div className="section-head">
              <h2>Участники и особые условия</h2>
              <RoomSelect state={state} value={r.id} change={setRid} />
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Участник</th>
                    <th>Доп. минуты</th>
                    <th>Контраст</th>
                    <th>Масштаб</th>
                  </tr>
                </thead>
                <tbody>
                  {state.attempts
                    .filter((a) => a.room === r.id)
                    .map((a) => (
                      <tr key={a.id}>
                        <td>
                          <b>{a.name}</b>
                          <small className="table-small">{a.code}</small>
                        </td>
                        <td>
                          <input
                            aria-label={`Дополнительное время ${a.code}`}
                            disabled={a.status !== "ready"}
                            type="number"
                            min={0}
                            max={120}
                            value={a.extra}
                            onChange={(e) =>
                              act(
                                () =>
                                  update((s) => {
                                    s.attempts.find(
                                      (p) => p.id === a.id,
                                    )!.extra = Math.min(
                                      120,
                                      Math.max(0, Number(e.target.value)),
                                    );
                                  }),
                                "",
                              )
                            }
                          />
                        </td>
                        <td>
                          <input
                            aria-label={`Контраст ${a.code}`}
                            type="checkbox"
                            disabled={a.status !== "ready"}
                            checked={a.contrast}
                            onChange={(e) =>
                              act(
                                () =>
                                  update((s) => {
                                    s.attempts.find(
                                      (p) => p.id === a.id,
                                    )!.contrast = e.target.checked;
                                  }),
                                "",
                              )
                            }
                          />
                        </td>
                        <td>
                          <select
                            aria-label={`Масштаб ${a.code}`}
                            disabled={a.status !== "ready"}
                            value={a.scale}
                            onChange={(e) =>
                              act(
                                () =>
                                  update((s) => {
                                    s.attempts.find(
                                      (p) => p.id === a.id,
                                    )!.scale = Number(e.target.value);
                                  }),
                                "",
                              )
                            }
                          >
                            <option value={100}>100 %</option>
                            <option value={150}>150 %</option>
                            <option value={200}>200 %</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="panel">
            <h2>Импорт распределения CSV</h2>
            <p className="subtle">
              Разделитель — точка с запятой. Сначала проверка, затем применение
              целиком.
            </p>
            <textarea
              aria-label="CSV участников"
              rows={5}
              value={csv}
              onChange={(e) => {
                setCsv(e.target.value);
                setPreview(false);
              }}
            />
            <div className="actions">
              <button className="btn" onClick={() => setPreview(true)}>
                Проверить данные
              </button>
              <button
                className="btn primary"
                disabled={
                  !preview ||
                  parsed.errors.length > 0 ||
                  r.status !== "preparation"
                }
                onClick={() =>
                  act(() => {
                    dispatch({ type: "import", room: r.id, csv });
                    setPreview(false);
                  }, "Участники импортированы")
                }
              >
                Применить распределение
              </button>
            </div>
            {preview && (
              <div className="notice">
                <Info size={17} />
                {parsed.errors.length
                  ? parsed.errors.join(". ")
                  : `Формат корректен: ${parsed.rows.length} участников. Дубликаты с текущими участниками проверяются при применении.`}
              </div>
            )}
          </section>
        </>
      ) : (
        <section className="panel">
          <h2>Учебные записи персонала</h2>
          <p className="subtle">
            Демонстрационный справочник. Настоящие пароли и права доступа
            требуют backend.
          </p>
          <div className="inline-form">
            <input
              aria-label="Имя сотрудника"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Имя сотрудника"
            />
            <select
              aria-label="Роль сотрудника"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              {[
                "Организатор",
                "Эксперт",
                "Председатель",
                "Администратор",
                "Наблюдатель",
              ].map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
            <button
              className="btn"
              disabled={!name.trim()}
              onClick={() =>
                act(() => {
                  update((s) =>
                    s.staff.push({
                      id: crypto.randomUUID(),
                      name: name.trim(),
                      role,
                      blocked: false,
                    }),
                  );
                  setName("");
                })
              }
            >
              <Plus size={16} />
              Добавить
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Сотрудник</th>
                  <th>Роль</th>
                  <th>Состояние записи</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {state.staff.map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td>{p.role}</td>
                    <td>{p.blocked ? "Заблокирована" : "Активна"}</td>
                    <td>
                      <button
                        className="btn small"
                        onClick={() =>
                          act(() =>
                            update((s) => {
                              s.staff.find((x) => x.id === p.id)!.blocked =
                                !p.blocked;
                            }),
                          )
                        }
                      >
                        {p.blocked ? "Восстановить" : "Блокировать"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {create && (
        <Modal
          title="Новая экзаменационная сессия"
          close={() => setCreate(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              act(() => {
                if (
                  !num.trim() ||
                  state.rooms.some((r) => r.number === num.trim())
                )
                  throw Error("Укажите уникальный номер аудитории");
                if (
                  !Number.isFinite(duration) ||
                  duration < 1 ||
                  duration > 300
                )
                  throw Error("Длительность от 1 до 300 минут");
                update((s) => {
                  const id = crypto.randomUUID();
                  s.rooms.push({
                    id,
                    number: num.trim(),
                    subject: sub,
                    duration,
                    date,
                    code: crypto.randomUUID().slice(0, 6).toUpperCase(),
                    status: "preparation",
                    published: false,
                    message: "",
                  });
                  log(s, id, "Сессия", "Создана новая сессия");
                });
                setCreate(false);
              }, "Сессия создана. Добавьте участников на вкладке «Участники».");
            }}
          >
            <label>
              Предмет
              <select
                value={sub}
                onChange={(e) => setSub(e.target.value as Subject)}
              >
                <option value="math">Математика</option>
                <option value="physics">Физика</option>
              </select>
            </label>
            <label>
              Аудитория
              <input
                required
                value={num}
                onChange={(e) => setNum(e.target.value)}
              />
            </label>
            <div className="two-fields">
              <label>
                Дата
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>
              <label>
                Длительность, мин
                <input
                  type="number"
                  required
                  min={1}
                  max={300}
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                />
              </label>
            </div>
            <p className="subtle">
              Сессия использует встроенный учебный пакет из 6 заданий.
            </p>
            <button className="btn primary">Создать сессию</button>
          </form>
        </Modal>
      )}
      {publish && (
        <Modal title="Опубликовать результаты?" close={() => setPublish("")}>
          <p>
            Все попытки выбранной аудитории должны быть завершены, а работы —
            проверены.
          </p>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={confirm}
              onChange={(e) => setConfirm(e.target.checked)}
            />
            Готовность результатов проверена
          </label>
          <button
            className="btn primary"
            disabled={!confirm}
            onClick={() =>
              act(() => {
                dispatch({ type: "publish", room: publish });
                setPublish("");
              }, "Результаты опубликованы")
            }
          >
            Подтвердить публикацию
          </button>
        </Modal>
      )}
    </>
  );
}
function exportCSV(rows: string[][]) {
  const content =
    "\uFEFF" +
    rows
      .map((r) =>
        r
          .map(
            (c) => '"' + c.replace(/"/g, '""').replace(/^[=+@-]/, "'$&") + '"',
          )
          .join(";"),
      )
      .join("\r\n");
  const url = URL.createObjectURL(
    new Blob([content], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "oge-audit.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function Monitor({ state }: Props) {
  const [rid, setRid] = useState("all");
  const [kind, setKind] = useState("all");
  const [q, setQ] = useState("");
  const filtered = state.events.filter(
    (e) =>
      (rid === "all" || e.room === rid) &&
      (kind === "all" || e.kind === kind) &&
      e.text.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <>
      <Heading
        module="М5 · СИТУАЦИОННЫЙ ЦЕНТР"
        title="Мониторинг кампании"
        text="Сводка по аудиториям и журнал событий в режиме чтения."
      >
        <Badge tone="green">Локальный учебный стенд</Badge>
      </Heading>
      <div className="metrics three">
        <Metric
          label="Активные попытки"
          value={state.attempts.filter((a) => a.status === "active").length}
          note="Выполняются сейчас"
        />
        <Metric
          label="Завершённые попытки"
          value={state.attempts.filter(isFinal).length}
          note="Включая прекращённые"
          icon={ClipboardCheck}
        />
        <Metric
          label="События целостности"
          value={
            state.events.filter((e) => ["Целостность", "Акт"].includes(e.kind))
              .length
          }
          note="За текущую демонстрацию"
          icon={ShieldCheck}
        />
      </div>
      <div className="room-cards">
        {state.rooms.map((r) => (
          <section className="panel" key={r.id}>
            <div className="section-head">
              <h3>Аудитория {r.number}</h3>
              <Badge tone={r.status === "active" ? "green" : ""}>
                {r.status === "active"
                  ? "Идёт экзамен"
                  : r.status === "finished"
                    ? "Завершена"
                    : "Подготовка"}
              </Badge>
            </div>
            <p>{subjects[r.subject]}</p>
            <div className="room-numbers">
              <b>
                {state.attempts.filter((a) => a.room === r.id).length}
                <small>участников</small>
              </b>
              <b>
                {
                  state.attempts.filter((a) => a.room === r.id && isFinal(a))
                    .length
                }
                <small>завершили</small>
              </b>
            </div>
          </section>
        ))}
      </div>
      <section className="panel">
        <div className="section-head">
          <h2>Журнал событий</h2>
          <button
            className="btn"
            onClick={() =>
              exportCSV([
                ["Время", "Аудитория", "Тип", "Событие"],
                ...filtered.map((e) => [
                  new Date(e.at).toISOString(),
                  state.rooms.find((r) => r.id === e.room)?.number ?? e.room,
                  e.kind,
                  e.text,
                ]),
              ])
            }
          >
            <Download size={16} />
            Экспорт CSV
          </button>
        </div>
        <div className="filters">
          <input
            aria-label="Поиск событий"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Поиск по событию"
          />
          <select
            aria-label="Фильтр аудитории"
            value={rid}
            onChange={(e) => setRid(e.target.value)}
          >
            <option value="all">Все аудитории</option>
            {state.rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.number}
              </option>
            ))}
          </select>
          <select
            aria-label="Тип события"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option value="all">Все события</option>
            {[...new Set(state.events.map((e) => e.kind))].map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </div>
        {filtered.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Время</th>
                  <th>Аудитория</th>
                  <th>Тип</th>
                  <th>Событие</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((e) => (
                  <tr key={e.id}>
                    <td className="mono">
                      {new Date(e.at).toLocaleTimeString("ru-RU")}
                    </td>
                    <td>{state.rooms.find((r) => r.id === e.room)?.number}</td>
                    <td>
                      <Badge>{e.kind}</Badge>
                    </td>
                    <td>{e.text}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="Событий пока нет"
            text="Здесь появятся старты экзаменов, завершения, проверка и публикация результатов."
          />
        )}
      </section>
    </>
  );
}
function Results({ state }: Props) {
  const [id, setId] = useState(
    () => sessionStorage.getItem("oge-participant") ?? state.attempts[0]?.id,
  );
  const a = state.attempts.find((a) => a.id === id) ?? state.attempts[0];
  const r = state.rooms.find((r) => r.id === a?.room);
  const [detail, setDetail] = useState("");
  if (!a || !r)
    return (
      <Empty
        title="Нет участников"
        text="Добавьте участника в разделе администрирования."
      />
    );
  const ts = tasks[r.subject];
  const total = ts.reduce((s, t) => s + (a.scores[t.id] ?? 0), 0);
  const t = ts.find((t) => t.id === detail);
  return (
    <>
      <Heading
        module="М6 · ЛИЧНЫЙ КАБИНЕТ"
        title="Мои результаты"
        text="Итоговые баллы и подробности выполнения заданий."
      >
        <select
          aria-label="Демонстрационный участник"
          value={a.id}
          onChange={(e) => {
            setId(e.target.value);
            setDetail("");
          }}
        >
          {state.attempts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.code}
            </option>
          ))}
        </select>
      </Heading>
      <div className="notice">
        <Info size={17} />
        Учебный просмотр: переключение участников доступно для демонстрации. В
        рабочей системе нужна авторизация.
      </div>
      {!r.published ? (
        <section className="panel completion">
          <Clock size={40} />
          <h2>Результат ещё не опубликован</h2>
          <p>
            {a.reviewed
              ? "Проверка завершена. Ожидается публикация администратором."
              : isFinal(a)
                ? "После проверки работа будет готова к публикации."
                : "Сначала завершите экзаменационную работу."}
          </p>
          <Badge>{statuses[a.status]}</Badge>
        </section>
      ) : a.status === "terminated" ? (
        <section className="panel">
          <Empty
            title="Попытка прекращена"
            text="Результат не сформирован. Акт доступен организатору в журнале событий."
          />
        </section>
      ) : (
        <>
          <div className="result-hero">
            <div>
              <Badge tone="light">Результаты опубликованы</Badge>
              <h2>{subjects[r.subject]}</h2>
              <p>Учебный вариант · {r.date} · 6 заданий</p>
              <small>
                Первичные баллы. Перевод в официальную отметку не выполняется.
              </small>
            </div>
            <div className="score">
              <strong>
                {total}
                <span> / 8</span>
              </strong>
              <small>первичных баллов</small>
            </div>
          </div>
          <section className="panel">
            <div className="section-head">
              <h2>Результат по заданиям</h2>
              <small>Посмотрите свой ответ и баллы</small>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Задание</th>
                    <th>Тип ответа</th>
                    <th>Балл</th>
                    <th>Результат</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {ts.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <b>Задание {t.number}</b>
                      </td>
                      <td>{t.kind === "short" ? "Краткий" : "Развёрнутый"}</td>
                      <td>
                        {a.scores[t.id] ?? 0} / {t.max}
                      </td>
                      <td>
                        <Badge
                          tone={a.scores[t.id] === t.max ? "green" : "amber"}
                        >
                          {a.scores[t.id] === t.max
                            ? "Полный балл"
                            : (a.scores[t.id] ?? 0) > 0
                              ? "Частичный балл"
                              : "Без баллов"}
                        </Badge>
                      </td>
                      <td>
                        <button
                          className="btn small"
                          onClick={() => setDetail(t.id)}
                        >
                          Подробнее <ArrowUpRight size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
      {t && r.published && (
        <Modal
          title={`Задание ${t.number} · ${a.scores[t.id] ?? 0} из ${t.max}`}
          close={() => setDetail("")}
        >
          <p>{t.text}</p>
          {t.formula && <Formula value={t.formula} />}
          <div className="answer-preview">
            <small>ВАШ ОТВЕТ</small>
            <Rich
              text={a.answers[t.id]?.text || "Текстовый ответ отсутствует"}
            />
            {a.answers[t.id]?.formula && (
              <Formula value={a.answers[t.id].formula} />
            )}
          </div>
          {t.kind === "extended" &&
            criteria.map((c, i) => (
              <div className="check-row" key={c}>
                <span>{c}</span>
                <b>{a.marks[`${t.id}:${i}`] ?? 0} / 1</b>
              </div>
            ))}
        </Modal>
      )}
    </>
  );
}
