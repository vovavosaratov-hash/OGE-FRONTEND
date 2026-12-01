// Имитатор backend. Ключи доступны в демосборке. Не использовать на реальном экзамене.
import { tasks, makeAttempt } from "./data";
import {
  isFinal,
  validShort,
  parseCSV,
  type State,
  type Answer,
} from "./domain";
const keys: Record<string, number> = {
  m1: 0.875,
  m2: 2040,
  m3: 6,
  m4: 24,
  p1: 300,
  p2: 2,
  p3: 6,
  p4: 400,
};
export type Command =
  | { type: "check"; id: string }
  | { type: "start"; room: string }
  | { type: "answer"; id: string; task: string; value: Answer }
  | { type: "finish"; id: string }
  | {
      type: "review";
      id: string;
      marks: Record<string, number>;
      submit: boolean;
    }
  | { type: "publish"; room: string }
  | { type: "compensate"; id: string; minutes: number; reason: string }
  | { type: "terminate"; id: string; reason: string }
  | { type: "import"; room: string; csv: string };
export function log(
  s: State,
  room: string,
  kind: string,
  text: string,
  now = Date.now(),
) {
  s.events.unshift({ id: crypto.randomUUID(), at: now, room, kind, text });
  s.events = s.events.slice(0, 1000);
}
export function execute(source: State, c: Command, now = Date.now()) {
  const s = structuredClone(source);
  const a = "id" in c ? s.attempts.find((a) => a.id === c.id) : undefined;
  const r = s.rooms.find((r) => r.id === ("room" in c ? c.room : a?.room));
  if (!r) throw Error("Аудитория не найдена");
  const ts = tasks[r.subject];
  switch (c.type) {
    case "check":
      if (!a || a.status !== "ready")
        throw Error("Проверка доступна до начала");
      a.checked = true;
      log(s, r.id, "Готовность", "Место участника готово", now);
      break;
    case "start": {
      if (r.status !== "preparation") throw Error("Сессия уже запущена");
      const list = s.attempts.filter((a) => a.room === r.id);
      if (!list.length || list.some((a) => !a.checked))
        throw Error(
          "Сначала все участники должны подтвердить готовность в разделе «Экзамен»",
        );
      r.status = "active";
      list.forEach((a) => {
        a.status = "active";
        a.deadline = now + (r.duration + a.extra) * 60000;
      });
      log(s, r.id, "Старт", "Организатор начал экзамен", now);
      break;
    }
    case "answer": {
      if (!a || a.status !== "active" || now >= a.deadline)
        throw Error("Приём ответов закрыт");
      const t = ts.find((t) => t.id === c.task);
      if (!t) throw Error("Задание не найдено");
      if (t.kind === "short" && (!validShort(c.value.text) || c.value.formula))
        throw Error("Введите число без единиц измерения");
      a.answers[t.id] = c.value;
      break;
    }
    case "finish":
      if (!a || a.status !== "active") throw Error("Попытка не активна");
      a.status = now >= a.deadline ? "expired" : "finished";
      ts.filter((t) => t.kind === "short").forEach((t) => {
        const v = a.answers[t.id]?.text.trim().replace(",", ".");
        a.scores[t.id] =
          v && Number.isFinite(Number(v)) && Number(v) === keys[t.id]
            ? t.max
            : 0;
      });
      log(s, r.id, "Завершение", "Работа передана на проверку", now);
      break;
    case "review":
      if (!a || !["finished", "expired"].includes(a.status) || a.reviewed)
        throw Error("Работа недоступна для оценивания");
      for (const t of ts.filter((t) => t.kind === "extended"))
        for (const i of [0, 1]) {
          const n = c.marks[`${t.id}:${i}`];
          if (n === undefined && !c.submit) continue;
          if (n !== 0 && n !== 1)
            throw Error("Заполните все критерии: допустимы 0 и 1");
        }
      a.marks = { ...c.marks };
      if (c.submit) {
        ts.filter((t) => t.kind === "extended").forEach(
          (t) => (a.scores[t.id] = a.marks[`${t.id}:0`] + a.marks[`${t.id}:1`]),
        );
        a.reviewed = true;
        log(s, r.id, "Проверка", "Оценка работы отправлена", now);
      }
      break;
    case "publish": {
      const list = s.attempts.filter((a) => a.room === r.id);
      if (r.published) throw Error("Уже опубликовано");
      if (
        !list.length ||
        list.some(
          (a) => !isFinal(a) || (a.status !== "terminated" && !a.reviewed),
        )
      )
        throw Error("Завершите все экзамены и проверьте работы этой аудитории");
      r.published = true;
      r.status = "finished";
      log(s, r.id, "Публикация", "Результаты опубликованы", now);
      break;
    }
    case "compensate":
      if (
        !a ||
        a.status !== "active" ||
        now >= a.deadline ||
        !c.reason.trim() ||
        !Number.isFinite(c.minutes) ||
        c.minutes < 1 ||
        c.minutes > 60
      )
        throw Error("Нужны активная попытка, причина и от 1 до 60 минут");
      a.deadline += c.minutes * 60000;
      log(
        s,
        r.id,
        "Компенсация",
        `Добавлено ${c.minutes} мин: ${c.reason}`,
        now,
      );
      break;
    case "terminate":
      if (!a || isFinal(a) || !c.reason.trim())
        throw Error("Нужны незавершённая попытка и причина");
      a.status = "terminated";
      log(s, r.id, "Акт", `Попытка прекращена: ${c.reason}`, now);
      break;
    case "import": {
      if (r.status !== "preparation")
        throw Error("Распределение доступно до старта");
      const parsed = parseCSV(c.csv);
      if (parsed.errors.length) throw Error(parsed.errors.join(". "));
      if (
        parsed.rows.some((row) => s.attempts.some((a) => a.code === row.code))
      )
        throw Error("Код участника уже существует");
      parsed.rows.forEach((row) =>
        s.attempts.push(
          makeAttempt(crypto.randomUUID(), row.code, row.name, r.id),
        ),
      );
      log(
        s,
        r.id,
        "Импорт",
        `Добавлено участников: ${parsed.rows.length}`,
        now,
      );
      break;
    }
  }
  return s;
}
