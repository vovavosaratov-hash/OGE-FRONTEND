import { useEffect, useState } from "react";
import { api } from "./api";
export default function Checks({ subject }: { subject: string }) {
  const [items, setItems] = useState<[string, boolean][]>([]);
  useEffect(() => {
    let active = true;
    async function run() {
      const results: [string, boolean][] = [];
      try {
        await api("/health/ready");
        results.push(["Связь с сервером", true]);
      } catch {
        results.push(["Связь с сервером", false]);
      }
      try {
        const key = "oge.diagnostic";
        sessionStorage.setItem(key, "1");
        sessionStorage.removeItem(key);
        results.push(["Хранилище и шифрование черновиков", !!crypto.subtle]);
      } catch {
        results.push(["Хранилище и шифрование черновиков", false]);
      }
      const img = new Image();
      img.src =
        "./reference/" +
        (subject === "MATH" ? "math_ref_alg" : "phys_ref_table1") +
        ".png";
      try {
        await img.decode();
        results.push(["Справочный лист и изображения", true]);
      } catch {
        results.push(["Справочный лист и изображения", false]);
      }
      results.push([
        "Полноэкранный режим доступен",
        document.fullscreenEnabled,
      ]);
      if (active) setItems(results);
    }
    void run();
    return () => {
      active = false;
    };
  }, [subject]);
  return (
    <details>
      <summary>Проверка рабочего места</summary>
      <p>
        Разрешение экрана {screen.width} × {screen.height}
      </p>
      {items.map(([label, ok]) => (
        <p key={label}>
          {label} · {ok ? "готово" : "проверьте настройки браузера"}
        </p>
      ))}
    </details>
  );
}
