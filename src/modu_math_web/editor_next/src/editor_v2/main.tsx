import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { isLocalAutoLoginPaused, requestLocalAutoLogin, sessionToken } from "../auth/session";
import "./shell/studio-v2.css";
import V2App from "./app/V2App";

async function boot() {
  const root = document.getElementById("root");
  const csrf = root?.dataset.localLoginCsrf;
  if (csrf && !sessionToken() && !isLocalAutoLoginPaused()) {
    await requestLocalAutoLogin(csrf);
  }
  if (!root) return;
  createRoot(root).render(
    <StrictMode>
      <V2App />
    </StrictMode>,
  );
}

void boot();
