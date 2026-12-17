import React from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import "./editor-compact.css";
import "./studio-v2-polish.css";
import App from "./App";
import { isLocalAutoLoginPaused, requestLocalAutoLogin, sessionToken } from "./auth/session";

const root = document.getElementById("root") as (HTMLElement & { __moduKonvaMounted?: boolean }) | null;

if (!root) {
  throw new Error("root element not found");
}

if (!root.__moduKonvaMounted) {
  root.__moduKonvaMounted = true;
  void mountEditor(root);
}

async function mountEditor(rootElement: HTMLElement) {
  const csrfToken = rootElement.dataset.localLoginCsrf;
  if (csrfToken && !sessionToken() && !isLocalAutoLoginPaused()) {
    await requestLocalAutoLogin(csrfToken);
  }
  createRoot(rootElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
