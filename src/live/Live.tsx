import { lazy, Suspense, useEffect, useState } from "react";
import {
  api,
  remember,
  tokens,
  errorMessage,
  statusName,
  subjectName,
  HttpError,
  type Profile,
  type Assignment,
  type Session,
  type Tokens,
  type Result,
} from "./api";
import "./live.css";
import Checks from "./Checks";
const Exam = lazy(() => import("./Exam"));
const ResultView = lazy(() => import("./ResultView"));
const Staff = lazy(() => import("./Staff"));
const roles: Record<string, string> = {
  STUDENT: "Участник",
  ADMIN: "Администратор",
  ORGANIZER: "Организатор",
  EXPERT: "Эксперт",
  SENIOR_EXPERT: "Председатель комиссии",
  AUDITOR: "Ситуационный центр",
};
function Student() {
  const [selected, setSelected] = useState<Assignment | null>(null),
    [entry, setEntry] = useState<Assignment | null>(null),
    [code, setCode] = useState("");
  const [subject, setSubject] = useState("MATH");
  const [rows, setRows] = useState<Assignment[]>([]),
    [attempt, setAttempt] = useState<Session | null>(null),
    [result, setResult] = useState<Result | null>(null);
  const [err, setErr] = useState(""),
    [busy, setBusy] = useState(false),
    [loaded, setLoaded] = useState(false),
    [info, setInfo] = useState("");
  const load = () =>
    api<Assignment[]>("/stand/my-exams")
      .then((r) => {
        setRows(r);
        setLoaded(true);
        setErr("");
      })
      .catch((e) => setErr(errorMessage(e)));
  useEffect(() => {
    if (!attempt) {
      void load();
      const timer = setInterval(load, 10000);
      return () => clearInterval(timer);
    }
  }, [attempt]);
  async function open(row: Assignment, isResult = false) {
    setSelected(row);
    setSubject(row.subject);
    setBusy(true);
    setInfo("");
    setErr("");
    try {
      if (isResult) setResult(await api<Result>("/results/" + row.sessionId));
      else
        setAttempt(
          row.sessionId
            ? await api<Session>("/sessions/" + row.sessionId)
            : await api<Session>(
                "/exams/" + row.examId + "/sessions",
                "POST",
                undefined,
                undefined,
                true,
                { "X-Room-Code": code },
              ),
        );
      setEntry(null);
      setCode("");
    } catch (e) {
      if (isResult && e instanceof HttpError && e.status === 404)
        setInfo(
          "Работа принята. Результат появится после проверки и публикации.",
        );
      else setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  if (attempt)
    return (
      <div
        className={selected?.contrast ? "contrast" : ""}
        style={{ fontSize: (selected?.zoom || 100) + "%" }}
      >
        <Exam
          subject={subject}
          initial={attempt}
          done={() => {
            setAttempt(null);
            setInfo("Статус работы обновлён");
          }}
        />
      </div>
    );
  if (entry)
    return (
      <section className="paper">
        <h1>Перед началом экзамена</h1>
        <h2>{subjectName(entry.subject)}</h2>
        <p>
          {entry.count} заданий · {Math.round(entry.duration / 60)} мин. ·{" "}
          {entry.room} · место {entry.seat}
        </p>
        <p>
          Можно переходить между заданиями и отмечать их для возврата.
          Развёрнутые ответы проверят два эксперта. Отсчёт времени начнётся
          после подтверждения.
        </p>
        <Checks subject={entry.subject} />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void open(entry);
          }}
        >
          {entry.room && (
            <label>
              Код аудитории
              <input
                required
                inputMode="numeric"
                maxLength={6}
                autoComplete="off"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
          )}
          {err && <p role="alert">{err}</p>}
          <button
            type="button"
            onClick={() => {
              setEntry(null);
              setErr("");
            }}
          >
            Назад
          </button>{" "}
          <button className="primary" disabled={busy}>
            Подтвердить начало
          </button>
        </form>
      </section>
    );
  if (result)
    return <ResultView result={result} back={() => setResult(null)} />;
  return (
    <>
      <h1>Мои экзамены</h1>
      <p>Откройте назначенный вариант. Ответы сохраняются во время работы.</p>
      {err && <p role="alert">{err}</p>}
      {info && <p role="status">{info}</p>}
      <div className="cards">
        {rows.map((r) => (
          <article className="paper" key={r.examId}>
            <small>{statusName(r.status)}</small>
            <h2>{subjectName(r.subject)}</h2>
            <p>
              {new Date(r.opensAt).toLocaleString("ru")} · {r.room}
            </p>
            <p>
              {r.count} заданий · {Math.round(r.duration / 60)} мин.
            </p>
            {r.status === "ASSIGNED" || r.status === "ACTIVE" ? (
              <button
                className="primary"
                disabled={busy || (!r.available && r.status === "ASSIGNED")}
                onClick={() => (r.sessionId ? open(r) : setEntry(r))}
              >
                {r.status === "ACTIVE"
                  ? "Продолжить экзамен"
                  : r.available
                    ? "Начать экзамен"
                    : "Допуск закрыт"}
              </button>
            ) : (
              <button onClick={() => open(r, true)}>Открыть результат</button>
            )}
          </article>
        ))}
      </div>
      {loaded && !rows.length && <p>Назначенных экзаменов пока нет.</p>}
    </>
  );
}
export default function Live() {
  const [user, setUser] = useState<Profile | null>(null),
    [role, setRole] = useState(""),
    [login, setLogin] = useState(""),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const profile = async () => {
    const u = await api<Profile>("/users/me");
    setUser(u);
    setRole(u.roles[0]);
  };
  useEffect(() => {
    if (tokens()) void profile().catch((e) => setError(errorMessage(e)));
    const reset = () => {
      setUser(null);
      setError("Сессия истекла. Войдите снова.");
    };
    window.addEventListener("oge-signout", reset);
    return () => window.removeEventListener("oge-signout", reset);
  }, []);
  async function signIn() {
    setBusy(true);
    try {
      remember(
        await api<Tokens>("/auth/login", "POST", {
          login: login.trim(),
          password,
        }),
      );
      await profile();
      setPassword("");
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function signOut() {
    setBusy(true);
    try {
      await api("/auth/logout", "POST");
      remember(null);
      setUser(null);
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="live">
      <header>
        <div className="brandmark">ОГЭ</div>
        <b>Экзаменационная платформа</b>
        {user && (
          <>
            <span>
              {user.login} · {roles[role] || role}
            </span>
            <button disabled={busy} onClick={signOut}>
              Выйти
            </button>
          </>
        )}
      </header>
      <main>
        {error && <p role="alert">{error}</p>}
        {!user ? (
          <section className="login paper">
            <small>МАИ · Учебный стенд</small>
            <h1>Вход в кабинет</h1>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void signIn();
              }}
            >
              <label>
                Логин
                <input
                  autoComplete="username"
                  required
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                />
              </label>
              <label>
                Пароль
                <input
                  autoComplete="current-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <button disabled={busy} className="primary">
                {busy ? "Входим…" : "Войти"}
              </button>
            </form>
            <a href="?demo=1">Открыть автономную демонстрацию</a>
          </section>
        ) : (
          <Suspense fallback={<p>Загрузка кабинета…</p>}>
            {user.roles.length > 1 && (
              <label>
                Роль
                <select value={role} onChange={(e) => setRole(e.target.value)}>
                  {user.roles.map((r) => (
                    <option key={r} value={r}>
                      {roles[r] || r}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {role === "STUDENT" ? (
              <Student />
            ) : roles[role] ? (
              <Staff key={role} role={role} />
            ) : (
              <p>Для этой роли доступен специализированный API.</p>
            )}
          </Suspense>
        )}
      </main>
    </div>
  );
}
