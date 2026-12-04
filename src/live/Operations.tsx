import { useEffect, useState } from "react";
import { api, errorMessage, subjectName } from "./api";
type Publication = {
  id: string;
  login: string;
  subject: string;
  version: number;
  score: number;
  maximum: number;
};
export function Publications() {
  const [list, setList] = useState<Publication[]>([]),
    [error, setError] = useState(""),
    [confirm, setConfirm] = useState(""),
    [busy, setBusy] = useState(false);
  const refresh = () =>
    api<Publication[]>("/stand/publication")
      .then(setList)
      .catch((e) => setError(errorMessage(e)));
  useEffect(() => {
    void refresh();
    const timer = setInterval(refresh, 7000);
    return () => clearInterval(timer);
  }, []);
  async function publish(id: string) {
    setBusy(true);
    try {
      await api("/stand/publication/" + id, "POST");
      setConfirm("");
      await refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="paper">
      <h2>Публикация результатов</h2>
      {error && <p role="alert">{error}</p>}
      {!list.length && <p>Нет работ, ожидающих публикации.</p>}
      {list.map((r) => (
        <div className="item" key={r.id}>
          <strong>
            {subjectName(r.subject)} · {r.login}
          </strong>
          <span>
            {r.score} / {r.maximum} · версия {r.version}
          </span>
          {confirm === r.id ? (
            <>
              <button onClick={() => setConfirm("")}>Отмена</button>
              <button disabled={busy} onClick={() => publish(r.id)}>
                Подтвердить публикацию
              </button>
            </>
          ) : (
            <button onClick={() => setConfirm(r.id)}>Опубликовать</button>
          )}
        </div>
      ))}
    </section>
  );
}
export function Intervention({ id, after }: { id: string; after: () => void }) {
  const [action, setAction] = useState("extend"),
    [minutes, setMinutes] = useState(5),
    [reason, setReason] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <details>
      <summary>Действия с попыткой</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!window.confirm("Применить действие к этой попытке?")) return;
          setBusy(true);
          try {
            await api("/stand/attempts/" + id + "/intervention", "POST", {
              action,
              minutes,
              reason,
            });
            setError("");
            after();
          } catch (ex) {
            setError(errorMessage(ex));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Действие
          <select value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="extend">Компенсировать время</option>
            <option value="finish">Завершить с актом</option>
          </select>
        </label>
        {action === "extend" && (
          <label>
            Минуты
            <input
              type="number"
              min={1}
              max={60}
              value={minutes}
              onChange={(e) => setMinutes(Number(e.target.value))}
            />
          </label>
        )}
        <label>
          Причина
          <input
            required
            minLength={3}
            maxLength={255}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <button disabled={busy}>Применить</button>
        {error && <p role="alert">{error}</p>}
      </form>
    </details>
  );
}
export function Rooms() {
  type Room = { name: string; code: string; announcement: string };
  const [rooms, setRooms] = useState<Room[]>([]),
    [name, setName] = useState(""),
    [msg, setMsg] = useState(""),
    [error, setError] = useState("");
  const refresh = () =>
    api<Room[]>("/stand/rooms")
      .then((rooms) => {
        setRooms(rooms);
        setName((n) => n || rooms[0]?.name || "");
      })
      .catch((e) => setError(errorMessage(e)));
  useEffect(() => {
    void refresh();
    const timer = setInterval(refresh, 7000);
    return () => clearInterval(timer);
  }, []);
  const current = rooms.find((r) => r.name === name);
  if (!current) return error ? <p role="alert">{error}</p> : null;
  const path = "/stand/rooms/" + encodeURIComponent(name);
  return (
    <section className="paper">
      <h2>Код и сообщения аудитории</h2>
      <label>
        Аудитория
        <select value={name} onChange={(e) => setName(e.target.value)}>
          {rooms.map((r) => (
            <option key={r.name}>{r.name}</option>
          ))}
        </select>
      </label>
      <div className="item">
        <strong>Код для входа: {current.code}</strong>
        <button
          onClick={async () => {
            try {
              await api(path + "/code", "POST");
              await refresh();
            } catch (e) {
              setError(errorMessage(e));
            }
          }}
        >
          Выпустить новый код
        </button>
      </div>
      <form
        className="inline"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api(path + "/announcement", "PUT", { text: msg });
            setMsg("");
            await refresh();
          } catch (ex) {
            setError(errorMessage(ex));
          }
        }}
      >
        <label>
          Сообщение участникам
          <input
            maxLength={500}
            value={msg}
            onChange={(e) => setMsg(e.target.value)}
          />
        </label>
        <button>Обновить сообщение</button>
      </form>
      {current.announcement && <p>{current.announcement}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
export function Accounts() {
  type Account = {
    id: string;
    login: string;
    roles: string[];
    active: boolean;
  };
  const [users, setUsers] = useState<Account[]>([]),
    [error, setError] = useState("");
  const fetchUsers = () =>
    api<Account[]>("/stand/accounts")
      .then(setUsers)
      .catch((e) => setError(errorMessage(e)));
  useEffect(() => {
    void fetchUsers();
  }, []);
  const labels: Record<string, string> = {
    STUDENT: "Участник",
    EXPERT: "Эксперт",
    SENIOR_EXPERT: "Председатель",
    ADMIN: "Администратор",
    AUDITOR: "Аудитор",
    ORGANIZER: "Организатор",
    CONTENT_MANAGER: "Контент-менеджер",
    BI_SERVICE: "Аналитика",
  };
  async function change(u: Account, body: unknown) {
    try {
      await api("/admin/users/" + u.id, "PATCH", body);
      await fetchUsers();
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  return (
    <details className="paper">
      <summary>Учётные записи и роли</summary>
      <button onClick={fetchUsers}>Обновить список</button>
      {users.map((u) => (
        <div className="item" key={u.id}>
          <strong>{u.login}</strong>
          <label>
            Роль
            <select
              value={u.roles[0]}
              onChange={(e) => {
                const next = e.target.value;
                if (
                  window.confirm("Изменить роль пользователя " + u.login + "?")
                )
                  void change(u, { roles: [next] });
              }}
            >
              {Object.keys(labels).map((r) => (
                <option key={r} value={r}>
                  {labels[r]}
                </option>
              ))}
            </select>
          </label>
          <button
            onClick={() => {
              if (
                window.confirm("Изменить доступ пользователя " + u.login + "?")
              )
                void change(u, { is_active: !u.active });
            }}
          >
            {u.active ? "Заблокировать" : "Восстановить доступ"}
          </button>
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
