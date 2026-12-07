import React from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import App from "./App";
import { sessionToken, storeToken } from "./auth/session";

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
  if (csrfToken && !sessionToken()) {
    try {
      const response = await fetch("/editor-konva/local-login/", {
        method: "POST",
        headers: { "X-CSRFToken": csrfToken },
        signal: AbortSignal.timeout(5000),
      });
      if (response.ok) {
        const { token } = await response.json();
        if (typeof token === "string" && !sessionToken()) storeToken(token);
      }
    } catch {
      // The editor still opens and offers the regular review sign-in.
    }
  }
  createRoot(rootElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
