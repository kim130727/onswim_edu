import { useCallback, useEffect, useState } from "react";
import {
  AUTH_TOKEN_CHANGE_EVENT,
  isLocalAutoLoginPaused,
  requestLocalAutoLogin,
  sessionToken,
  setLocalAutoLoginPaused,
  storeToken,
} from "../../auth/session";
import { TeacherApi } from "../../teacher/api";
import type { User } from "../../teacher/types";
import { StudioV2Workspace } from "./StudioV2Workspace";

export default function V2App() {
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
          if (me.role === "student") throw new Error("교사 또는 관리자 계정이 필요합니다.");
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
          setError(err instanceof Error ? err.message : "권한을 확인하지 못했습니다.");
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
      // Proceed with client-side cleanup.
    }
    storeToken("");
    if (local && localLoginCsrf) {
      setLocalAutoLoginPaused(true);
    }
    window.location.assign("/editor-v2/");
  }, [local, localLoginCsrf]);

  const handleLocalRelogin = useCallback(async () => {
    if (!localLoginCsrf) return;
    setAuthBusy(true);
    setLocalAutoLoginPaused(false);
    const ok = await requestLocalAutoLogin(localLoginCsrf);
    if (ok) {
      window.location.assign("/editor-v2/");
      return;
    }
    setAuthBusy(false);
  }, [localLoginCsrf]);

  const authenticated = Boolean(token) && (!local || Boolean(user));
  const canLocalRelogin =
    local && Boolean(localLoginCsrf) && !authenticated && isLocalAutoLoginPaused();

  if (!access) {
    return (
      <main style={{ padding: 40 }}>
        <h1>OnSwim Studio V2</h1>
        <p>{error || "교사 권한을 확인하고 있습니다..."}</p>
        <a href="/teacher/" className="v2-btn">
          교사 로그인 화면으로 이동
        </a>
      </main>
    );
  }

  return (
    <StudioV2Workspace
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
  );
}
