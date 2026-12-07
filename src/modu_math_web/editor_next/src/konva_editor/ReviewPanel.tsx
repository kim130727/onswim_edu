import { useCallback, useEffect, useState, type FormEvent } from "react";
import { EditorRequestError } from "../api/editorApi";
import { sessionToken, storeToken } from "../auth/session";
import { ApiError, TeacherApi } from "../teacher/api";
import { editReview, loadReviewAdmin, loadReviewHistory, saveReviewAdmin, verdictLabels,
  type ReviewAdminData, type ReviewHistory } from "../api/reviewApi";
import "./ReviewPanel.css";

const dateFormat = new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Seoul" });
const authApi = new TeacherApi();

function reviewAccessError(reason: unknown) {
  if (!(reason instanceof EditorRequestError)) return String(reason);
  if (reason.status === 403 || reason.status === 404) return "이 문항의 검토 기록을 볼 수 있는 교사 또는 관리자 권한을 확인해 주세요.";
  return reason.message.replace(/^HTTP \d+: /, "");
}

export function ReviewPanel({ problemId, isAdmin, refreshVersion, onChange }: {
  problemId: string; isAdmin: boolean; refreshVersion: number; onChange: () => void;
}) {
  const [view, setView] = useState<"history" | "admin">("history");
  const [signedIn, setSignedIn] = useState(() => Boolean(sessionToken()));
  const requireSignIn = useCallback(() => { storeToken(""); setSignedIn(false); }, []);
  return <section className="editor-review-panel" role="tabpanel" aria-label="검토 기록">
    {signedIn && isAdmin && <div className="editor-review-actions">
      <button type="button" aria-pressed={view === "history"} onClick={() => setView("history")}>문항 이력</button>
      <button type="button" aria-pressed={view === "admin"} onClick={() => setView("admin")}>검토 관리</button>
    </div>}
    {!signedIn ? <ReviewSignIn onSuccess={() => { setSignedIn(true); onChange(); }} />
      : view === "admin" && isAdmin ? <ReviewAdmin onChange={onChange} onUnauthorized={requireSignIn} />
      : problemId ? <ReviewHistoryPanel key={problemId} problemId={problemId} refreshVersion={refreshVersion} onChange={onChange} onUnauthorized={requireSignIn} />
        : <p>문제 탐색에서 문항을 열어 주세요.</p>}
  </section>;
}

function ReviewSignIn({ onSuccess }: { onSuccess: () => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await authApi.signIn(String(data.get("username") ?? "").trim(), String(data.get("password") ?? ""));
      onSuccess();
    } catch (reason) {
      setError(reason instanceof ApiError && [400, 401].includes(reason.status)
        ? "아이디와 비밀번호를 확인해 주세요." : reason instanceof Error ? reason.message : "로그인하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <h3>검토 기록 로그인</h3>
    <p>교사 또는 관리자 계정으로 로그인해 주세요. 관리자는 검토자도 초대할 수 있습니다.</p>
    <form onSubmit={submit}>
      <label>아이디<input name="username" autoComplete="username" required /></label>
      <label>비밀번호<input name="password" type="password" autoComplete="current-password" required /></label>
      {error && <p role="alert">{error}</p>}
      <button className="editor-review-primary" disabled={busy}>{busy ? "로그인 중…" : "로그인"}</button>
    </form>
  </>;
}

function ReviewHistoryPanel({ problemId, refreshVersion, onChange, onUnauthorized }: {
  problemId: string; refreshVersion: number; onChange: () => void; onUnauthorized: () => void;
}) {
  const [data, setData] = useState<ReviewHistory>();
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError("");
    setData(undefined);
    void loadReviewHistory(problemId).then((result) => { if (!cancelled) setData(result); })
      .catch((reason) => {
        if (cancelled) return;
        if (reason instanceof EditorRequestError && reason.status === 401) onUnauthorized();
        else setError(reviewAccessError(reason));
      });
    return () => { cancelled = true; };
  }, [problemId, refreshVersion, reload, onUnauthorized]);

  async function save(recordId: number, action: "note" | "retest") {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const operation = action === "note" ? { action, note: notes[recordId] ?? "" } as const
        : { action, version: data?.published?.version ?? "" } as const;
      await editReview(problemId, { review_id: recordId, ...operation });
      if (action === "note") setNotes((previous) => ({ ...previous, [recordId]: "" }));
      setStatus(action === "note" ? "수정 메모를 저장했습니다." : "재검토를 요청했습니다.");
      setReload((value) => value + 1);
      onChange();
    } catch (reason) {
      if (reason instanceof EditorRequestError && reason.status === 401) onUnauthorized();
      else setError(reviewAccessError(reason));
    } finally {
      setBusy(false);
    }
  }

  return <>
    <div className="editor-review-actions"><h3>문항 검토 이력</h3>
      <button type="button" disabled={busy} onClick={() => setReload((value) => value + 1)}>새로고침</button></div>
    {error && <p role="alert">{error}</p>}
    {status && <p role="status">{status}</p>}
    {!error && !data && <p role="status">검토 기록 불러오는 중…</p>}
    {data && <>
      <p>{data.published ? `테스트 빌드 ${data.published.build_id} · ${data.ready ? "저장된 문항과 일치" : "저장된 문항과 배포 버전이 다름"}` : "테스트 배포에 포함되지 않은 문항입니다."}</p>
      {!data.records.length && <p>등록된 검토 기록이 없습니다.</p>}
      {data.records.map((record) => {
        const existing = data.records.find((row) => row.original_review_id === record.id && row.version === data.published?.version);
        return <article key={record.id} className="editor-review-record">
          <header><strong data-verdict={record.verdict ?? undefined}>{record.verdict ? verdictLabels[record.verdict] : "재검토 대기"}</strong>
            <span>{record.display_name}{record.original_review_id ? ` · 재검토 #${record.original_review_id}` : ""}</span></header>
          <small>#{record.id} · 버전 <code title={record.version}>{record.version.slice(0, 12)}</code>
            {record.version === data.published?.version ? " · 현재 테스트 버전" : " · 이전 테스트 버전"}</small>
          {record.submitted_at && <small>{dateFormat.format(new Date(record.submitted_at))} · 빌드 {record.tested_build_id}</small>}
          {record.note && <p className="editor-review-note">{record.note}</p>}
          {record.editor_notes.map((note) => <div key={note.id} className="editor-review-response">
            <small>{note.editor_name} · {dateFormat.format(new Date(note.created_at))}</small>
            <p className="editor-review-note">{note.note}</p>
          </div>)}
          {record.submitted_at && <details><summary>수정 메모와 재검토</summary>
            <label>수정 메모<textarea rows={3} maxLength={4000} value={notes[record.id] ?? ""}
              onChange={(event) => setNotes((previous) => ({ ...previous, [record.id]: event.target.value }))} /></label>
            <div className="editor-review-actions">
              <button type="button" disabled={busy || !notes[record.id]?.trim()} onClick={() => void save(record.id, "note")}>메모 저장</button>
              {record.verdict !== "pass" && <button type="button"
                disabled={busy || Boolean(existing) || !data.ready || data.published?.version === record.version}
                onClick={() => void save(record.id, "retest")}>{existing ? `재검토 #${existing.id}` : "재검토 요청"}</button>}
            </div>
          </details>}
        </article>;
      })}
    </>}
  </>;
}

const ALL_GROUPS = "__ALL__";
const ASSIGN_CHUNK_SIZE = 500;

function ReviewAdmin({ onChange, onUnauthorized }: { onChange: () => void; onUnauthorized: () => void }) {
  const [data, setData] = useState<ReviewAdminData>();
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [reviewerId, setReviewerId] = useState("");
  const [batch, setBatch] = useState("");
  const [group, setGroup] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const refresh = useCallback(async () => { setData(await loadReviewAdmin()); }, []);
  const handleError = useCallback((reason: unknown) => {
    if (reason instanceof EditorRequestError && reason.status === 401) onUnauthorized();
    else setError(reviewAccessError(reason));
  }, [onUnauthorized]);
  useEffect(() => { void refresh().catch(handleError); }, [refresh, handleError]);

  const groups = new Map<string, NonNullable<typeof data>["items"]>();
  for (const item of data?.items ?? []) {
    const key = `${item.language.toUpperCase()} · ${item.grade ? `${item.grade}학년` : "학년 미지정"} · ${item.category || "단원 미지정"}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const items = group === ALL_GROUPS ? (data?.items ?? []) : (groups.get(group) ?? []);

  async function submit(action: "invite" | "assign") {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      if (action === "invite") {
        const result = await saveReviewAdmin({ action, email, name });
        setStatus(result.invited ? "초대 메일을 발송했습니다." : "기존 계정을 검토자로 등록했습니다.");
        setEmail(""); setName("");
      } else {
        const ids = items.filter((item) => selected.has(item.static_id)).map((item) => item.static_id);
        const buildId = items[0]?.build_id ?? "";
        let totalCreated = 0;
        for (let offset = 0; offset < ids.length; offset += ASSIGN_CHUNK_SIZE) {
          const chunk = ids.slice(offset, offset + ASSIGN_CHUNK_SIZE);
          const result = await saveReviewAdmin({ action, reviewer_id: reviewerId, batch, build_id: buildId, items: chunk });
          totalCreated += result.created ?? 0;
        }
        setStatus(totalCreated ? `${totalCreated}문항을 배정했습니다.` : "선택한 문항이 이미 배정되어 있습니다.");
        setSelected(new Set());
        onChange();
      }
      await refresh();
    } catch (reason) {
      handleError(reason);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <div className="editor-review-actions"><h3>검토 관리</h3><button type="button" disabled={busy} onClick={() => {
      setError(""); void refresh().catch(handleError);
    }}>새로고침</button></div>
    {status && <p role="status">{status}</p>}
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p role="status">검토 관리 정보 불러오는 중…</p>}
    {data && <>
      <form onSubmit={(event) => { event.preventDefault(); void submit("invite"); }}>
        <h4>검토자 초대</h4>
        <label>이름<input value={name} required maxLength={120} onChange={(event) => setName(event.target.value)} /></label>
        <label>이메일<input value={email} required type="email" onChange={(event) => setEmail(event.target.value)} /></label>
        <button disabled={busy}>초대</button>
      </form>
      <form onSubmit={(event) => { event.preventDefault(); void submit("assign"); }}>
        <h4>문항 배정</h4>
        <label>검토자<select required value={reviewerId} onChange={(event) => setReviewerId(event.target.value)}>
          <option value="">선택</option>{data.reviewers.filter((person) => person.active).map((person) =>
            <option key={person.id} value={person.id}>{person.display_name}</option>)}
        </select></label>
        <label>배정 이름<input required maxLength={120} value={batch} onChange={(event) => setBatch(event.target.value)} /></label>
        <label>단원<select value={group} required onChange={(event) => {
          const nextGroup = event.target.value;
          setGroup(nextGroup);
          setSelected(nextGroup === ALL_GROUPS ? new Set(data.items.map((item) => item.static_id)) : new Set());
        }}>
          <option value="">선택</option>
          {data.items.length > 0 && <option value={ALL_GROUPS}>전체 단원 ({data.items.length}문항)</option>}
          {[...groups.keys()].map((key) => <option key={key}>{key}</option>)}
        </select></label>
        {!data.items.length && <p>등록된 테스트 배포에 문항이 없습니다.</p>}
        {items.length > 0 && <details open><summary>{selected.size}/{items.length}문항 선택</summary>
          <div className="editor-review-actions"><button type="button" onClick={() => setSelected(new Set(items.map((item) => item.static_id)))}>전체 선택</button>
            <button type="button" onClick={() => setSelected(new Set())}>선택 해제</button></div>
          <div className="editor-review-item-picker">{items.map((item) => <label key={item.static_id}>
            <input type="checkbox" checked={selected.has(item.static_id)} onChange={() => setSelected((previous) => {
              const updated = new Set(previous);
              if (updated.has(item.static_id)) updated.delete(item.static_id); else updated.add(item.static_id);
              return updated;
            })} />{item.title}
          </label>)}</div>
        </details>}
        <button disabled={busy || !selected.size}>문항 배정</button>
      </form>
      <h4>검토자별 진행</h4>
      {!data.reviewers.length && <p>등록된 검토자가 없습니다.</p>}
      {data.reviewers.map((person) => <div className="editor-review-record" key={person.id}>
        <strong>{person.display_name}{person.active ? "" : " (비활성)"}</strong>
        <p>배정 {person.assigned} · 완료 {person.completed} · 남음 {person.assigned - person.completed} · 재검토 대기 {person.pending}</p>
      </div>)}
    </>}
  </>;
}
