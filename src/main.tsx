import { createRoot } from "react-dom/client";
const demo = new URLSearchParams(location.search).has("demo");
async function start() {
  if (demo) await import("./style.css");
  const { default: Root } = demo
    ? await import("./App")
    : await import("./live/Live");
  createRoot(document.getElementById("root")!).render(<Root />);
}
void start();
