import { useState } from "react";
import { api, errorMessage } from "./api";
type Props = {
  subject: string;
  room: string;
  minutes: number;
  starts: string;
  zoom: number;
  contrast: boolean;
  refresh: () => void;
};
export function BulkAssign(props: Props) {
  const [csv, setCsv] = useState(""),
    [preview, setPreview] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const config = JSON.stringify([
    csv,
    props.subject,
    props.room,
    props.minutes,
    props.starts,
    props.zoom,
    props.contrast,
  ]);
  async function submit() {
    setBusy(true);
    try {
      const [header, ...rows] = csv
        .replace(/^\uFEFF/, "")
        .trim()
        .split(/\r?\n/);
      if (header.trim() !== "login;seat" || !rows.length)
        throw Error(
          "Первая строка — login;seat. Добавьте хотя бы одного участника.",
        );
      const participants = rows.map((row, i) => {
        const cells = row.split(";");
        if (
          cells.length !== 2 ||
          !cells[0].trim() ||
          !/^\d+$/.test(cells[1].trim())
        )
          throw Error("Проверьте строку " + (i + 2));
        return { login: cells[0].trim(), seat: Number(cells[1]) };
      });
      const dry = preview !== config;
      const result = await api<{ count: number }>("/stand/group", "POST", {
        subject: props.subject,
        room: props.room,
        minutes: props.minutes,
        zoom: props.zoom,
        contrast: props.contrast,
        startsAt: props.starts ? new Date(props.starts).toISOString() : null,
        participants,
        preview: dry,
      });
      setPreview(dry ? config : "");
      setMessage(
        (dry ? "Проверено участников: " : "Назначено участников: ") +
          result.count,
      );
      if (!dry) {
        setCsv("");
        props.refresh();
      }
    } catch (e) {
      setMessage(errorMessage(e));
      setPreview("");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details>
      <summary>Распределить участников из CSV</summary>
      <p>
        Используются выбранные выше предмет, аудитория, время и особые условия.
      </p>
      <label>
        Файл CSV
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) setCsv(await f.text());
          }}
        />
      </label>
      <label>
        Логины и места
        <textarea
          rows={4}
          placeholder={"login;seat\nstudent;1"}
          value={csv}
          onChange={(e) => setCsv(e.target.value)}
        />
      </label>
      <button disabled={busy || !csv} onClick={submit}>
        {preview === config ? "Подтвердить назначение" : "Проверить список"}
      </button>
      {message && <p role="status">{message}</p>}
    </details>
  );
}
