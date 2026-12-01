import { describe, it, expect } from "vitest";
import { seed } from "./data";
import { execute } from "./mock";
import { remaining, parseCSV, validShort, time } from "./domain";
const now = 100000;
function active() {
  let s = seed();
  s = execute(s, { type: "check", id: "a1" }, now);
  return execute(s, { type: "start", room: "math" }, now);
}
function finished() {
  let s = active();
  s = execute(
    s,
    {
      type: "answer",
      id: "a1",
      task: "m1",
      value: { text: "0,875", formula: "" },
    },
    now + 100,
  );
  return execute(s, { type: "finish", id: "a1" }, now + 200);
}
describe("Жизненный цикл экзамена", () => {
  it("не запускает неготовую аудиторию", () =>
    expect(() =>
      execute(seed(), { type: "start", room: "math" }, now),
    ).toThrow());
  it("назначает срок с особыми условиями", () => {
    let s = seed();
    s.attempts[0].extra = 10;
    s = execute(s, { type: "check", id: "a1" }, now);
    s = execute(s, { type: "start", room: "math" }, now);
    expect(s.attempts[0].deadline).toBe(now + 40 * 60000);
  });
  it("отклоняет повторный старт", () =>
    expect(() =>
      execute(active(), { type: "start", room: "math" }, now),
    ).toThrow());
  it("сохраняет ответ без изменения исходного состояния", () => {
    const s = active();
    const next = execute(
      s,
      {
        type: "answer",
        id: "a1",
        task: "m1",
        value: { text: "0.875", formula: "" },
      },
      now + 1,
    );
    expect(next.attempts[0].answers.m1.text).toBe("0.875");
    expect(s.attempts[0].answers.m1).toBeUndefined();
  });
  it("не принимает ответ после дедлайна", () => {
    const s = active();
    expect(() =>
      execute(
        s,
        {
          type: "answer",
          id: "a1",
          task: "m1",
          value: { text: "1", formula: "" },
        },
        s.attempts[0].deadline,
      ),
    ).toThrow();
  });
  it("завершает просроченную попытку со статусом expired", () => {
    const s = active();
    expect(
      execute(s, { type: "finish", id: "a1" }, s.attempts[0].deadline)
        .attempts[0].status,
    ).toBe("expired");
  });
  it("проверяет десятичную запятую в имитаторе", () =>
    expect(finished().attempts[0].scores.m1).toBe(1));
  it("не принимает ответы в завершённой попытке", () =>
    expect(() =>
      execute(
        finished(),
        {
          type: "answer",
          id: "a1",
          task: "m1",
          value: { text: "2", formula: "" },
        },
        now + 300,
      ),
    ).toThrow());
  it("не принимает недопустимые символы", () =>
    expect(() =>
      execute(
        active(),
        {
          type: "answer",
          id: "a1",
          task: "m1",
          value: { text: "2 кг", formula: "" },
        },
        now + 1,
      ),
    ).toThrow());
  it("сохраняет развёрнутые ответы вместе с формулами", () => {
    const s = execute(
      active(),
      {
        type: "answer",
        id: "a1",
        task: "m5",
        value: { text: "Обоснование", formula: "x=2" },
      },
      now + 1,
    );
    expect(s.attempts[0].answers.m5.formula).toBe("x=2");
  });
});
describe("Проверка и публикация", () => {
  it("блокирует публикацию до проверки", () =>
    expect(() =>
      execute(finished(), { type: "publish", room: "math" }, now + 300),
    ).toThrow());
  it("не отправляет неполные критерии", () =>
    expect(() =>
      execute(
        finished(),
        { type: "review", id: "a1", marks: { "m5:0": 1 }, submit: true },
        now + 300,
      ),
    ).toThrow());
  it("запрещает баллы вне критериев", () =>
    expect(() =>
      execute(
        finished(),
        { type: "review", id: "a1", marks: { "m5:0": 2 }, submit: false },
        now + 300,
      ),
    ).toThrow());
  it("проходит полный сценарий до публикации и блокирует редактирование", () => {
    const marks = { "m5:0": 1, "m5:1": 1, "m6:0": 1, "m6:1": 0 };
    let s = execute(
      finished(),
      { type: "review", id: "a1", marks, submit: true },
      now + 300,
    );
    expect(s.attempts[0].scores.m5).toBe(2);
    expect(() =>
      execute(s, { type: "review", id: "a1", marks, submit: false }, now + 400),
    ).toThrow();
    s = execute(s, { type: "publish", room: "math" }, now + 500);
    expect(s.rooms[0].published).toBe(true);
    expect(s.events[0].kind).toBe("Публикация");
  });
});
describe("Организатор и CSV", () => {
  it("требует причину компенсации", () =>
    expect(() =>
      execute(
        active(),
        { type: "compensate", id: "a1", minutes: 5, reason: "" },
        now + 1,
      ),
    ).toThrow());
  it("добавляет время и записывает событие", () => {
    const s = active();
    const next = execute(
      s,
      { type: "compensate", id: "a1", minutes: 5, reason: "Сбой" },
      now + 1,
    );
    expect(next.attempts[0].deadline - s.attempts[0].deadline).toBe(300000);
    expect(next.events[0].kind).toBe("Компенсация");
  });
  it("прекращение сохраняет ответы", () => {
    let s = active();
    s = execute(
      s,
      {
        type: "answer",
        id: "a1",
        task: "m1",
        value: { text: "1", formula: "" },
      },
      now + 1,
    );
    s = execute(
      s,
      { type: "terminate", id: "a1", reason: "Техническая причина" },
      now + 2,
    );
    expect(s.attempts[0].answers.m1.text).toBe("1");
    expect(s.attempts[0].status).toBe("terminated");
  });
  it("отклоняет CSV целиком при дубликате", () => {
    const s = seed();
    expect(() =>
      execute(s, {
        type: "import",
        room: "math",
        csv: "participant;name\nNEW;Новый\nOGE001;Дубликат",
      }),
    ).toThrow();
    expect(s.attempts).toHaveLength(2);
  });
  it("импортирует корректный CSV", () => {
    const s = execute(seed(), {
      type: "import",
      room: "math",
      csv: "participant;name\nNEW;Демо",
    });
    expect(s.attempts).toHaveLength(3);
  });
  it("обнаруживает ошибки и повторы внутри CSV", () => {
    expect(
      parseCSV("participant;name\nA;Один\nA;Два").errors.length,
    ).toBeGreaterThan(0);
    expect(parseCSV("wrong\n;").errors.length).toBeGreaterThan(0);
  });
  it("таймер не становится отрицательным", () => {
    expect(remaining(1000, 2000)).toBe(0);
    expect(time(3601)).toBe("01:00:01");
  });
  it("проверяет формат краткого ответа", () => {
    expect(validShort("-0,25")).toBe(true);
    expect(validShort("<script>")).toBe(false);
  });
});
