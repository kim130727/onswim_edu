import { useState } from "react";
import {
  grantStudioAssignment, loadStudioAssignments, revokeStudioAssignment, searchStudioUsers, type StudioGrant,
  type StudioRole,
} from "../api/studioApi";

const roleLabels = { editor: "편집자", reviewer: "검토자" };

export function StudioAssignmentsPanel({ editorId }: { editorId: string }) {
  const [grants, setGrants] = useState<StudioGrant[] | null>(null);
  const [users, setUsers] = useState<{ id: number; username: string }[] | null>(null);
  const [term, setTerm] = useState("");
  const [role, setRole] = useState<StudioRole>("editor");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    setGrants((await loadStudioAssignments(editorId)).items);
  }

  return <section className="editor-review-panel" aria-label="Studio 문항 배정">
    <details onToggle={event => {
      if (event.currentTarget.open && !grants && !busy) void run(refresh);
    }}>
      <summary>Studio 문항 배정</summary>
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">문항 배정 상태를 처리 중입니다.</p>}
      {!grants && !busy && <button type="button" onClick={() => void run(refresh)}>배정 목록 다시 확인</button>}
      {grants?.length === 0 && <p>직접 배정된 사용자가 없습니다.</p>}
      {grants?.map(grant => <article key={grant.id} className="editor-review-record">
        <strong>{grant.user__username} · {roleLabels[grant.role]}</strong>
        <button type="button" disabled={busy} aria-label={`${grant.user__username} 배정 해제`} onClick={() => void run(async () => {
          await revokeStudioAssignment(editorId, grant.id);
          await refresh();
        })}>배정 해제</button>
      </article>)}
      <form onSubmit={event => {
        event.preventDefault();
        void run(async () => setUsers((await searchStudioUsers(term.trim())).items));
      }}>
        <label>교사 계정 검색<input value={term} onChange={event => setTerm(event.target.value)} maxLength={150} /></label>
        <button disabled={busy || !term.trim()}>검색</button>
      </form>
      {users && (users.length ? <>
        <label>배정 역할<select value={role} onChange={event => setRole(event.target.value === "reviewer" ? "reviewer" : "editor")}>
          <option value="editor">편집자</option>
          <option value="reviewer">검토자</option>
        </select></label>
        {users.map(user => <article key={user.id} className="editor-review-record">
          <strong>{user.username}</strong>
          <button type="button" disabled={busy} aria-label={`${user.username} 문항 배정`} onClick={() => void run(async () => {
            await grantStudioAssignment(editorId, user.id, role);
            await refresh();
          })}>배정</button>
        </article>)}
      </> : <p>검색과 일치하는 교사 계정이 없습니다.</p>)}
    </details>
  </section>;
}
