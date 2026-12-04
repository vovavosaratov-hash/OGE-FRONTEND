export type Profile = { id: string; login: string; roles: string[] };
export type Tokens = { access_token: string; refresh_token: string };
export type Assignment = {
  assignmentId: string | null;
  opensAt: string;
  room: string | null;
  seat: number | null;
  zoom: number;
  contrast: boolean;
  examId: string;
  subject: string;
  login: string;
  sessionId: string | null;
  status: string;
  available: boolean;
  duration: number;
  count: number;
  saved: number;
};
export type Body = {
  text: string;
  images?: string[];
  tables?: { title: string; headers: string[]; rows: string[][] }[];
};
export type Task = {
  taskId: string;
  ordinal: number;
  body: Body;
  answerType: string;
  maxScore: number;
  answer: { raw: string; revision: number } | null;
};
export type Session = {
  id: string;
  status: string;
  remainingSeconds: number;
  tasks: Task[];
};
export type Result = {
  sessionId: string;
  publishedAt: string;
  primaryScore: number;
  maxScore: number;
  grade: number;
  version: number;
  breakdown: { taskVersionId: string; score: number; maxScore: number }[];
};
export type Review = {
  id: string;
  owned?: boolean;
  round?: number;
  task: Body;
  answer: string | null;
  criteria: {
    criteria: {
      code: string;
      maxScore: number;
      levels?: { points: number; description: string }[];
    }[];
  };
  firstScore?: number;
  secondScore?: number;
};
export type Audit = {
  id: string;
  action: string;
  objectType: string;
  createdAt: string;
};
const storage = "oge.live.auth";
export function tokens(): Tokens | null {
  return JSON.parse(sessionStorage.getItem(storage) || "null");
}
export function remember(value: Tokens | null) {
  if (value) sessionStorage.setItem(storage, JSON.stringify(value));
  else sessionStorage.removeItem(storage);
}
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
let refresh: Promise<void> | null = null;
export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
  key?: string,
  retry = true,
  extra: Record<string, string> = {},
): Promise<T> {
  const current = tokens();
  const response = await fetch("/api/v1" + path, {
    method,
    cache: "no-store",
    keepalive: path.endsWith("/proctor-events"),
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(current ? { Authorization: "Bearer " + current.access_token } : {}),
      ...(key ? { "Idempotency-Key": key } : {}),
      ...extra,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (
    response.status === 401 &&
    current &&
    retry &&
    (!path.startsWith("/auth/") || path === "/auth/logout")
  ) {
    if (!refresh)
      refresh = api<Tokens>(
        "/auth/refresh",
        "POST",
        { refresh_token: current.refresh_token },
        undefined,
        false,
      )
        .then((pair) => {
          if (tokens()?.refresh_token === current.refresh_token) remember(pair);
        })
        .catch((error) => {
          if (error instanceof HttpError && error.status === 401) {
            remember(null);
            window.dispatchEvent(new Event("oge-signout"));
          }
          throw error;
        })
        .finally(() => {
          refresh = null;
        });
    await refresh;
    return api<T>(path, method, body, key, false, extra);
  }
  if (!response.ok) {
    const message = await response.json().catch(() => ({}));
    throw new HttpError(
      response.status,
      (message.message || "Сервер недоступен (" + response.status + ")") +
        (message.correlationId
          ? " · Код обращения " + message.correlationId
          : ""),
    );
  }
  return response.status === 204 ? undefined : response.json();
}
export const subjectName = (id: string) =>
  id === "MATH" ? "Математика" : "Физика";
export const statusName = (id: string) =>
  ({
    ACTIVE: "В процессе",
    ASSIGNED: "Назначен",
    SUBMITTED: "На проверке",
    COMPLETED: "Проверен",
    EXPIRED: "Время истекло",
  })[id] || id;
export const errorMessage = (e: unknown) =>
  e instanceof TypeError
    ? "Не удалось связаться с сервером. Проверьте подключение."
    : (e as Error).message;
