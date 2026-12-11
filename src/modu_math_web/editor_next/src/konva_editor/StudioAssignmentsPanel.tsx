import { useState } from "react";
import {
  grantStudioAssignment, grantStudioScopeAssignment, loadStudioAssignments, loadStudioScopeAssignments,
  revokeStudioAssignment, revokeStudioScopeAssignment, searchStudioUsers,
  type StudioGrant, type StudioRole, type StudioScope, type StudioScopeGrant,
} from "../api/studioApi";
import { languages, subjects } from "./StudioCatalogPanel";
import { StudioUnitSelect, studioUnitLabel } from "./StudioUnitSelect";
import { StudioProblemGroupSelect } from "./StudioProblemGroupSelect";

const roleLabels = { editor: "편집자", reviewer: "검토자" };

export function StudioAssignmentsPanel({ editorId }: { editorId?: string }) {
  const [grants, setGrants] = useState<(StudioGrant | StudioScopeGrant)[] | null>(null);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [users, setUsers] = useState<{ id: number; username: string }[] | null>(null);
  const [term, setTerm] = useState("");
  const [role, setRole] = useState<StudioRole>("editor");
  const [scope, setScope] = useState<StudioScope>({ subject: "", grade: 0, language: "", unit: "" });
  const [groupId, setGroupId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const heading = editorId ? "Studio 문항 배정" : "Studio 범위별 배정";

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

  async function refresh(offset = 0) {
    if (editorId) {
      setGrants((await loadStudioAssignments(editorId)).items);
      return;
    }
    const page = await loadStudioScopeAssignments(offset);
    setGrants(previous => offset ? [...(previous ?? []), ...page.items] : page.items);
    setNextOffset(page.next_offset);
  }

  return <section className="editor-review-panel" aria-label={heading}>
    <details onToggle={event => {
      if (event.currentTarget.open && !grants && !busy) void run(refresh);
    }}>
      <summary>{heading}</summary>
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">배정 상태를 처리 중입니다.</p>}
      {!grants && !busy && <button type="button" onClick={() => void run(refresh)}>배정 목록 다시 확인</button>}
      {grants?.length === 0 && <p>직접 배정된 사용자가 없습니다.</p>}
      {grants?.map(grant => <article key={grant.id} className="editor-review-record">
        <strong>{grant.user__username} · {roleLabels[grant.role]}</strong>
        {"subject" in grant && <p>{[
          grant.subject && (subjects[grant.subject] ?? grant.subject),
          grant.grade && `${grant.grade}학년`,
          grant.language && (languages[grant.language] ?? grant.language),
          grant.unit && studioUnitLabel(grant.unit),
          grant.group__name && (grant.group__active ? grant.group__name : `${grant.group__name} (보관)`),
        ].filter(Boolean).join(" · ")}</p>}
        <button type="button" disabled={busy} aria-label={`${grant.user__username} 배정 해제`} onClick={() => void run(async () => {
          if (editorId) await revokeStudioAssignment(editorId, grant.id);
          else await revokeStudioScopeAssignment(grant.id);
          await refresh();
        })}>배정 해제</button>
      </article>)}
      {nextOffset !== null && <button type="button" disabled={busy} onClick={() => void run(() => refresh(nextOffset))}>
        다음 배정 보기
      </button>}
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
        {!editorId && <>
          <label>과목<select aria-label="과목" value={scope.subject} onChange={event => setScope({ ...scope, subject: event.target.value, unit: "" })}>
            <option value="">전체 과목</option>
            {Object.entries(subjects).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          <label>학년<select aria-label="학년" value={scope.grade} onChange={event => setScope({ ...scope, grade: Number(event.target.value), unit: "" })}>
            <option value={0}>전체 학년</option>
            {Array.from({ length: 12 }, (_, index) => index + 1).map(grade => <option key={grade} value={grade}>{grade}학년</option>)}
          </select></label>
          <label>언어<select aria-label="언어" value={scope.language} onChange={event => setScope({ ...scope, language: event.target.value, unit: "" })}>
            <option value="">전체 언어</option>
            {Object.entries(languages).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          <StudioUnitSelect scope={scope} onChange={unit => setScope({ ...scope, unit })} />
          <StudioProblemGroupSelect id={groupId} onChange={setGroupId} />
          {!scope.subject && !scope.grade && !scope.language && !groupId && <p>과목, 학년, 언어 또는 문항 그룹 중 하나 이상을 선택하세요.</p>}
        </>}
        {users.map(user => <article key={user.id} className="editor-review-record">
          <strong>{user.username}</strong>
          <button type="button" disabled={busy || (!editorId && !scope.subject && !scope.grade && !scope.language && !groupId)}
            aria-label={`${user.username} ${editorId ? "문항" : "범위별"} 배정`} onClick={() => void run(async () => {
            if (editorId) await grantStudioAssignment(editorId, user.id, role);
            else await grantStudioScopeAssignment(user.id, role, scope, groupId);
            await refresh();
          })}>배정</button>
        </article>)}
      </> : <p>검색과 일치하는 교사 계정이 없습니다.</p>)}
    </details>
  </section>;
}
