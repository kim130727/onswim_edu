const TOKEN_KEY = "modu_math_teacher_token_v1";
const LOCAL_AUTO_LOGIN_PAUSED_KEY = "modu_math_local_auto_login_paused_v1";
export const AUTH_TOKEN_CHANGE_EVENT = "modu-auth-token-change";

export function sessionToken(): string {
  try {
    return window.localStorage.getItem(TOKEN_KEY) ?? window.sessionStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return window.sessionStorage.getItem(TOKEN_KEY) ?? "";
  }
}

export function storeToken(token: string): void {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_KEY, token);
      window.sessionStorage.setItem(TOKEN_KEY, token);
      window.sessionStorage.removeItem(LOCAL_AUTO_LOGIN_PAUSED_KEY);
    } else {
      window.localStorage.removeItem(TOKEN_KEY);
      window.sessionStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    if (token) {
      window.sessionStorage.setItem(TOKEN_KEY, token);
      window.sessionStorage.removeItem(LOCAL_AUTO_LOGIN_PAUSED_KEY);
    } else {
      window.sessionStorage.removeItem(TOKEN_KEY);
    }
  }
  try {
    window.dispatchEvent(new Event(AUTH_TOKEN_CHANGE_EVENT));
  } catch {
    // Ignore in non-browser environments.
  }
}

export function isLocalAutoLoginPaused(): boolean {
  try {
    return window.sessionStorage.getItem(LOCAL_AUTO_LOGIN_PAUSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function setLocalAutoLoginPaused(paused: boolean): void {
  try {
    if (paused) {
      window.sessionStorage.setItem(LOCAL_AUTO_LOGIN_PAUSED_KEY, "1");
    } else {
      window.sessionStorage.removeItem(LOCAL_AUTO_LOGIN_PAUSED_KEY);
    }
  } catch {
    // Ignore storage access errors in restricted browser contexts.
  }
}

export async function requestLocalAutoLogin(csrfToken: string): Promise<boolean> {
  if (!csrfToken) return false;
  try {
    const response = await fetch("/editor-konva/local-login/", {
      method: "POST",
      headers: { "X-CSRFToken": csrfToken },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return false;
    const { token } = await response.json();
    if (typeof token === "string" && token) {
      storeToken(token);
      return true;
    }
  } catch {
    // The editor still opens and offers the regular review sign-in.
  }
  return false;
}

export function editorAuthHeaders(): Record<string, string> {
  const token = sessionToken();
  return token ? { Authorization: `Token ${token}` } : {};
}
