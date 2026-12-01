import type { Subject, Task, State, Attempt } from "./domain";
export const tasks: Record<Subject, Task[]> = {
  math: [
    {
      id: "m1",
      number: 1,
      kind: "short",
      text: "Найдите значение выражения.",
      formula: "\\frac{3}{4}+\\frac{1}{8}",
      max: 1,
    },
    {
      id: "m2",
      number: 2,
      kind: "short",
      text: "Рюкзак стоил 2400 рублей. Цена снизилась на 15 %. Сколько рублей стоит рюкзак после скидки?",
      max: 1,
    },
    {
      id: "m3",
      number: 3,
      kind: "short",
      text: "Решите уравнение.",
      formula: "3x-7=11",
      max: 1,
    },
    {
      id: "m4",
      number: 4,
      kind: "short",
      text: "Катеты прямоугольного треугольника равны 6 и 8 см. Найдите его площадь в см².",
      max: 1,
    },
    {
      id: "m5",
      number: 5,
      kind: "extended",
      text: "Решите уравнение. Запишите ход решения и оба корня.",
      formula: "x^2-5x+6=0",
      max: 2,
    },
    {
      id: "m6",
      number: 6,
      kind: "extended",
      text: "Основания равнобедренной трапеции равны 10 и 18 см, высота — 3 см. Найдите боковую сторону и обоснуйте ответ.",
      max: 2,
    },
  ],
  physics: [
    {
      id: "p1",
      number: 1,
      kind: "short",
      text: "Автомобиль движется равномерно со скоростью 15 м/с в течение 20 с. Какой путь он пройдёт в метрах?",
      max: 1,
    },
    {
      id: "p2",
      number: 2,
      kind: "short",
      text: "Напряжение на резисторе сопротивлением 6 Ом равно 12 В. Найдите силу тока в амперах.",
      max: 1,
    },
    {
      id: "p3",
      number: 3,
      kind: "short",
      text: "Тело массой 2 кг движется с ускорением 3 м/с². Найдите равнодействующую сил в ньютонах.",
      max: 1,
    },
    {
      id: "p4",
      number: 4,
      kind: "short",
      text: "Плотность вещества 800 кг/м³, объём 0,5 м³. Найдите массу в килограммах.",
      max: 1,
    },
    {
      id: "p5",
      number: 5,
      kind: "extended",
      text: "Сколько теплоты нужно для нагревания 0,5 кг воды от 20 до 60 °C? Удельная теплоёмкость воды 4200 Дж/(кг·°C). Запишите формулу, вычисления и ответ.",
      max: 2,
    },
    {
      id: "p6",
      number: 6,
      kind: "extended",
      text: "Резисторы 4 и 8 Ом соединены последовательно с источником 24 В. Найдите силу тока и напряжение на каждом резисторе. Обоснуйте решение.",
      max: 2,
    },
  ],
};
export const references: Record<Subject, [string, string][]> = {
  math: [
    [
      "Квадратное уравнение",
      "D=b^2-4ac,\\quad x_{1,2}=\\frac{-b\\pm\\sqrt D}{2a}",
    ],
    ["Теорема Пифагора", "a^2+b^2=c^2"],
    ["Площадь трапеции", "S=\\frac{a+b}{2}h"],
  ],
  physics: [
    ["Движение", "s=vt"],
    ["Закон Ома", "I=\\frac{U}{R}"],
    ["Количество теплоты", "Q=cm\\Delta T"],
    ["Сила и плотность", "F=ma,\\quad\\rho=\\frac mV"],
  ],
};
export const criteria = [
  "Обоснованный способ решения",
  "Вычисления и верный результат",
];
export function makeAttempt(
  id: string,
  code: string,
  name: string,
  room: string,
): Attempt {
  return {
    id,
    code,
    name,
    room,
    status: "ready",
    checked: false,
    answers: {},
    notes: {},
    flags: [],
    current: 0,
    deadline: 0,
    extra: 0,
    contrast: false,
    scale: 100,
    marks: {},
    scores: {},
    reviewed: false,
  };
}
export function seed(): State {
  return {
    version: 1,
    rooms: [
      {
        id: "math",
        number: "301",
        subject: "math",
        duration: 30,
        date: new Date().toISOString().slice(0, 10),
        code: "MATH26",
        status: "preparation",
        published: false,
        message: "",
      },
      {
        id: "physics",
        number: "302",
        subject: "physics",
        duration: 30,
        date: new Date().toISOString().slice(0, 10),
        code: "PHYS26",
        status: "preparation",
        published: false,
        message: "",
      },
    ],
    attempts: [
      makeAttempt("a1", "OGE001", "Демо-участник 01", "math"),
      makeAttempt("a2", "OGE002", "Демо-участник 02", "physics"),
    ],
    events: [],
    staff: [
      {
        id: "s1",
        name: "Организатор аудитории",
        role: "Организатор",
        blocked: false,
      },
      { id: "s2", name: "Эксперт комиссии", role: "Эксперт", blocked: false },
    ],
  };
}
