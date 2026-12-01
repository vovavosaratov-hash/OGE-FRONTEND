export type Subject = "math" | "physics";
export const subjects = { math: "Математика", physics: "Физика" };
export type Status = "ready" | "active" | "finished" | "expired" | "terminated";
export const statuses: Record<Status, string> = {
  ready: "Ожидает начала",
  active: "Выполняет",
  finished: "Завершено",
  expired: "Время истекло",
  terminated: "Прекращено",
};
export interface Task {
  id: string;
  number: number;
  text: string;
  formula?: string;
  kind: "short" | "extended";
  max: number;
}
export interface Answer {
  text: string;
  formula: string;
}
export interface Attempt {
  id: string;
  code: string;
  name: string;
  room: string;
  status: Status;
  checked: boolean;
  answers: Record<string, Answer>;
  notes: Record<string, string>;
  flags: string[];
  current: number;
  deadline: number;
  extra: number;
  contrast: boolean;
  scale: number;
  marks: Record<string, number>;
  scores: Record<string, number>;
  reviewed: boolean;
}
export interface Room {
  id: string;
  number: string;
  subject: Subject;
  duration: number;
  date: string;
  code: string;
  status: "preparation" | "active" | "finished";
  published: boolean;
  message: string;
}
export interface Event {
  id: string;
  at: number;
  room: string;
  kind: string;
  text: string;
}
export interface State {
  version: 1;
  rooms: Room[];
  attempts: Attempt[];
  events: Event[];
  staff: { id: string; name: string; role: string; blocked: boolean }[];
}
export const isFinal = (a: Attempt) =>
  ["finished", "expired", "terminated"].includes(a.status);
export const answered = (a?: Answer) => !!(a?.text.trim() || a?.formula.trim());
export const remaining = (deadline: number, now: number) =>
  Math.max(0, Math.ceil((deadline - now) / 1000));
export const time = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
export const validShort = (s: string) => /^-?\d*(?:[.,]\d*)?$/.test(s);
export function parseCSV(csv: string) {
  const lines = csv
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/);
  const errors: string[] = [];
  const rows: { code: string; name: string }[] = [];
  const seen = new Set<string>();
  if (lines[0] !== "participant;name")
    errors.push("Заголовок должен быть participant;name");
  lines.slice(1).forEach((line, i) => {
    const cells = line.split(";").map((v) => v.trim());
    if (cells.length !== 2 || !cells[0] || !cells[1])
      errors.push(`Строка ${i + 2}: требуются код и имя`);
    else if (seen.has(cells[0]))
      errors.push(`Строка ${i + 2}: код повторяется`);
    else {
      seen.add(cells[0]);
      rows.push({ code: cells[0], name: cells[1] });
    }
  });
  if (!rows.length) errors.push("Нет участников");
  return { rows, errors };
}
