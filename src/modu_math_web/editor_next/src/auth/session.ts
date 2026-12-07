const TOKEN_KEY = "modu_math_teacher_token_v1";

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
    } else {
      window.localStorage.removeItem(TOKEN_KEY);
      window.sessionStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    if (token) window.sessionStorage.setItem(TOKEN_KEY, token);
    else window.sessionStorage.removeItem(TOKEN_KEY);
  }
}

export function editorAuthHeaders(): Record<string, string> {
  const token = sessionToken();
  return token ? { Authorization: `Token ${token}` } : {};
}
