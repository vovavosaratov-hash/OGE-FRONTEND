import { tokens } from "./api";
export function subscribe(refresh: () => void) {
  let socket: WebSocket | undefined,
    stopped = false,
    timer: ReturnType<typeof setTimeout> | undefined,
    latest = "";
  const open = () => {
    const auth = tokens();
    if (stopped || !auth) return;
    const url = new URL("/api/v1/stand/events", location.href);
    url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
    socket = new WebSocket(url);
    socket.onopen = () => {
      socket?.send(JSON.stringify({ access_token: auth.access_token }));
      refresh();
    };
    socket.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === "REFRESH" && data.eventId !== latest) {
        latest = data.eventId;
        refresh();
      }
    };
    socket.onclose = () => {
      if (!stopped) timer = setTimeout(open, 5000);
    };
  };
  open();
  return () => {
    stopped = true;
    clearTimeout(timer);
    if (socket) {
      socket.onopen = null;
      socket.onclose = null;
      socket.close();
    }
  };
}
