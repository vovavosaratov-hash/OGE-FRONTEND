import { useEffect, useState } from "react";
import { api, errorMessage, type Session, type Result } from "./api";
import Material from "./Material";
export default function ResultView({
  result,
  back,
}: {
  result: Result;
  back: () => void;
}) {
  const [work, setWork] = useState<Session | null>(null),
    [history, setHistory] = useState<Result[]>([]),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    Promise.all([
      api<Session>("/sessions/" + result.sessionId),
      api<{ items: Result[] }>("/results/" + result.sessionId + "/history"),
    ])
      .then(([s, h]) => {
        if (active) {
          setWork(s);
          setHistory(h.items);
        }
      })
      .catch((e) => {
        if (active) setError(errorMessage(e));
      });
    return () => {
      active = false;
    };
  }, [result.sessionId]);
  return (
    <section className="paper">
      <h1>Результат экзамена</h1>
      <p className="grade">Оценка {result.grade}</p>
      <p>
        {result.primaryScore} из {result.maxScore} баллов · версия{" "}
        {result.version}
      </p>
      <details>
        <summary>Баллы по заданиям</summary>
        {result.breakdown.map((t, i) => {
          const task = work?.tasks.find((x) => x.taskId === t.taskVersionId);
          return (
            <details key={t.taskVersionId}>
              <summary>
                Задание {i + 1} · {t.score} / {t.maxScore}
              </summary>
              {task && (
                <>
                  <Material body={task.body} />
                  <b>Ваш ответ</b>
                  <p style={{ whiteSpace: "pre-wrap" }}>
                    {task.answer?.raw || "Ответ не дан"}
                  </p>
                </>
              )}
            </details>
          );
        })}
      </details>
      <details>
        <summary>История публикаций</summary>
        {history.map((r) => (
          <p key={r.version}>
            Версия {r.version} · {new Date(r.publishedAt).toLocaleString("ru")}{" "}
            · {r.primaryScore} из {r.maxScore}
          </p>
        ))}
      </details>
      {error && <p role="alert">{error}</p>}
      <button onClick={back}>В кабинет</button>
    </section>
  );
}
