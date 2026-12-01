import type { Audit } from "./api";
export function JournalExport({ events }: { events: Audit[] }) {
  function download() {
    const escape = (s: string) =>
      '"' + (/^[=+@-]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"';
    const rows = [
      ["Время", "Событие", "Объект", "Идентификатор"],
      ...events.map((e) => [e.createdAt, e.action, e.objectType, e.id]),
    ];
    const url = URL.createObjectURL(
      new Blob(
        ["\uFEFF" + rows.map((row) => row.map(escape).join(";")).join("\r\n")],
        { type: "text/csv;charset=utf-8" },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "oge-audit.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <button disabled={!events.length} onClick={download}>
      Скачать показанные события в CSV
    </button>
  );
}
