import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { safetyApi } from "./api.ts";
import { App } from "./app.tsx";
import { Chat } from "./chat.ts";
import { connect } from "./connection.ts";
import "./index.css";

const chat = new Chat(connect, safetyApi);
window.addEventListener("offline", () => chat.goOffline());

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <App chat={chat} />
  </StrictMode>,
);
