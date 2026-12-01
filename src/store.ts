import { useSyncExternalStore } from "react";
import { seed } from "./data";
import { execute, type Command } from "./mock";
import type { State } from "./domain";
const KEY = "oge-demo-v1";
let warning = "";
function load(): State {
  try {
    const data = localStorage.getItem(KEY);
    if (data) {
      const s = JSON.parse(data);
      if (
        s.version === 1 &&
        Array.isArray(s.rooms) &&
        s.rooms.length &&
        Array.isArray(s.attempts) &&
        Array.isArray(s.events) &&
        Array.isArray(s.staff)
      )
        return s;
      warning = "Сохранение несовместимо. Демо восстановлено.";
    }
  } catch {
    warning = "Сохранение повреждено. Демо восстановлено.";
  }
  return seed();
}
let state = load();
const listeners = new Set<() => void>();
export const storageWarning = () => warning;
function commit(next: State) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    throw Error(
      "Хранилище недоступно. Изменение не сохранено. Проверьте разрешения браузера.",
    );
  }
  state = next;
  listeners.forEach((f) => f());
}
export function update(fn: (s: State) => void) {
  const next = structuredClone(state);
  fn(next);
  commit(next);
}
export function dispatch(c: Command) {
  commit(execute(state, c));
}
export function reset() {
  commit(seed());
}
export function useStore() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    () => state,
  );
}
window.addEventListener("storage", (e) => {
  if (e.key === KEY) {
    state = load();
    listeners.forEach((f) => f());
  }
});
