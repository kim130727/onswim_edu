import { language, useUi } from "./editorLanguage";
import { EditorKonva } from "./konva_editor/EditorKonva";
import { useCallback, useEffect, useState } from "react";
import {
  AUTH_TOKEN_CHANGE_EVENT,
  isLocalAutoLoginPaused,
  requestLocalAutoLogin,
  sessionToken,
  setLocalAutoLoginPaused,
  storeToken,
} from "./auth/session";
import { TeacherApi } from "./teacher/api";
import type { User } from "./teacher/types";

export default function App() {
  const ui = useUi();
  const rootEl = document.getElementById("root");
  const local = rootEl?.dataset.localEditor === "true";
  const localLoginCsrf = rootEl?.dataset.localLoginCsrf ?? "";
  const [access, setAccess] = useState(local);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState(() => sessionToken());
  const [authBusy, setAuthBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const syncToken = () => setToken(sessionToken());
    window.addEventListener(AUTH_TOKEN_CHANGE_EVENT, syncToken);
    window.addEventListener("storage", syncToken);
    return () => {
      window.removeEventListener(AUTH_TOKEN_CHANGE_EVENT, syncToken);
      window.removeEventListener("storage", syncToken);
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!token) {
      setUser(null);
      if (!local) setError("교사 관리 화면에서 먼저 로그인해 주세요.");
      return;
    }
    const api = new TeacherApi();
    void api
      .get<User>("/api/v1/auth/me/")
      .then(async (me) => {
        if (!local) {
          if (me.role === "student") throw new Error(ui("교사 또는 관리자 계정이 필요합니다."));
          await api.post("/api/v1/auth/editor-session/");
        }
        if (active) {
          setUser(me);
          setAccess(true);
        }
      })
      .catch((err) => {
        if (!active) return;
        if (local) {
          storeToken("");
          setUser(null);
        } else {
          setError(err instanceof Error ? err.message : ui("권한을 확인하지 못했습니다."));
        }
      });
    return () => {
      active = false;
    };
  }, [local, token]);

  const handleLogout = useCallback(async () => {
    setAuthBusy(true);
    try {
      if (sessionToken()) {
        await new TeacherApi().post("/api/v1/auth/logout/");
      }
    } catch {
      // Proceed with client-side cleanup even if the token was already invalidated.
    }
    storeToken("");
    if (local && localLoginCsrf) {
      setLocalAutoLoginPaused(true);
    }
    window.location.assign("/editor-konva/");
  }, [local, localLoginCsrf]);

  const handleLocalRelogin = useCallback(async () => {
    if (!localLoginCsrf) return;
    setAuthBusy(true);
    setLocalAutoLoginPaused(false);
    const ok = await requestLocalAutoLogin(localLoginCsrf);
    if (ok) {
      window.location.assign("/editor-konva/");
      return;
    }
    setAuthBusy(false);
  }, [localLoginCsrf]);

  const authenticated = Boolean(token) && (!local || Boolean(user));
  const canLocalRelogin = local && Boolean(localLoginCsrf) && !authenticated && isLocalAutoLoginPaused();

  return access ? (
    <div className="authenticated-editor">
      <EditorKonva
        account={{
          local,
          authenticated,
          username: user?.username,
          role: user?.role,
          busy: authBusy,
          canLocalRelogin,
          onLogout: handleLogout,
          onLocalRelogin: handleLocalRelogin,
        }}
      />
    </div>
  ) : (
    <main style={{ padding: 40 }}>
      <language.Switch />
      <h1>{ui("온쉼에듀 문제 편집기")}</h1>
      <p>{ui(error || "교사 권한을 확인하고 있습니다…")}</p>
      <a href="/teacher/">{ui("교사 관리 화면으로 이동 →")}</a>
    </main>
  );
}
