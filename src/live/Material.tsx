import type { Body } from "./api";
export default function Material({ body }: { body: Body }) {
  return (
    <div className="material">
      <p>{body.text}</p>
      {body.images?.map((src, i) => (
        <img key={i} src={src} alt={"Иллюстрация к условию № " + (i + 1)} />
      ))}
      {body.tables?.map((t, i) => (
        <div className="scroll" key={i}>
          <table>
            <caption>{t.title}</caption>
            <thead>
              <tr>
                {t.headers.map((v, n) => (
                  <th key={n}>{v}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {t.rows.map((r, n) => (
                <tr key={n}>
                  {r.map((v, j) => (
                    <td key={j}>{v}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
