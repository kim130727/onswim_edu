import { useCallback, useEffect, useState, type FormEvent } from "react";
import { EditorRequestError } from "../api/editorApi";
import { sessionToken, storeToken } from "../auth/session";
import { ApiError, TeacherApi } from "../teacher/api";
import { editReview, loadReviewAdmin, loadReviewHistory, saveReviewAdmin, verdictLabels,
  type ReviewAdminData, type ReviewHistory, type ReviewSummary } from "../api/reviewApi";
import "./ReviewPanel.css";

const dateFormat = new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Seoul" });
const authApi = new TeacherApi();

function reviewAccessError(reason: unknown) {
  if (!(reason instanceof EditorRequestError)) return String(reason);
  if (reason.status === 403 || reason.status === 404) return "이 문항의 검토 기록을 볼 수 있는 교사 또는 관리자 권한을 확인해 주세요.";
  return reason.message.replace(/^HTTP \d+: /, "");
}

export function ReviewTrafficLight({
  summary,
  compact = false,
  onClick,
  title,
}: {
  summary?: ReviewSummary | null;
  compact?: boolean;
  onClick?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  title?: string;
}) {
  const fail = summary?.fail ?? 0;
  const improve = summary?.improve ?? 0;
  const pass = summary?.pass ?? 0;
  const total = fail + improve + pass;
  const tooltip =
    title ??
    (total > 0
      ? `검토 투표: 불량 ${fail} · 개선 필요 ${improve} · 합격 ${pass} (클릭하여 검토 내용 보기)`
      : "검토 내용 보기 (아직 투표 없음)");

  const content = (
    <>
      <span className={`review-lamp is-red${fail > 0 ? " is-on" : ""}`} aria-label={`불량 ${fail}표`}>
        <i className="review-lamp-dot" aria-hidden="true" />
        {(!compact || fail > 0) && <span>{fail}</span>}
      </span>
      <span className={`review-lamp is-yellow${improve > 0 ? " is-on" : ""}`} aria-label={`개선 필요 ${improve}표`}>
        <i className="review-lamp-dot" aria-hidden="true" />
        {(!compact || improve > 0) && <span>{improve}</span>}
      </span>
      <span className={`review-lamp is-green${pass > 0 ? " is-on" : ""}`} aria-label={`합격 ${pass}표`}>
        <i className="review-lamp-dot" aria-hidden="true" />
        {(!compact || pass > 0) && <span>{pass}</span>}
      </span>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        className={`review-traffic-light${compact ? " is-compact" : ""}${total === 0 ? " is-empty" : ""}`}
        title={tooltip}
        onClick={onClick}
      >
        {content}
      </button>
    );
  }
  return (
    <span className={`review-traffic-light${compact ? " is-compact" : ""}${total === 0 ? " is-empty" : ""}`} title={tooltip}>
      {content}
    </span>
  );
}

export function ProblemReviewModal({
  problemId,
  problemLabel,
  summary,
  refreshVersion,
  onChange,
  onClose,
}: {
  problemId: string;
  problemLabel: string;
  summary?: ReviewSummary | null;
  refreshVersion: number;
  onChange: () => void;
  onClose: () => void;
}) {
  const [signedIn, setSignedIn] = useState(() => Boolean(sessionToken()));
  const requireSignIn = useCallback(() => { storeToken(""); setSignedIn(false); }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div className="review-modal-backdrop" role="dialog" aria-modal="true" aria-label="문항 검토 내용" onClick={onClose}>
      <div className="review-modal-dialog" onClick={(event) => event.stopPropagation()}>
        <header className="review-modal-header">
          <div className="review-modal-title-group">
            <h3>{problemLabel || "문항 검토 내용"}</h3>
            <ReviewTrafficLight summary={summary} />
          </div>
          <button type="button" className="review-modal-close" aria-label="닫기" onClick={onClose}>×</button>
        </header>
        <div className="review-modal-body">
          {!signedIn ? (
            <div className="review-modal-signin">
              <ReviewSignIn onSuccess={() => { setSignedIn(true); onChange(); }} />
            </div>
          ) : !problemId ? (
            <p className="review-admin-empty">좌측 문제 탐색에서 문항을 먼저 선택해 주세요.</p>
          ) : (
            <ReviewHistoryPanel
              key={problemId}
              problemId={problemId}
              refreshVersion={refreshVersion}
              onChange={onChange}
              onUnauthorized={requireSignIn}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export function ReviewPanel({ problemId, summary, isAdmin, refreshVersion, onChange, onOpenAdminWorkspace }: {
  problemId: string; summary?: ReviewSummary | null; isAdmin: boolean; refreshVersion: number; onChange: () => void; onOpenAdminWorkspace?: () => void;
}) {
  const [signedIn, setSignedIn] = useState(() => Boolean(sessionToken()));
  const requireSignIn = useCallback(() => { storeToken(""); setSignedIn(false); }, []);
  return <section className="editor-review-panel" role="tabpanel" aria-label="검토 기록">
    <div className="editor-review-actions" style={{ justifyContent: "space-between" }}>
      <ReviewTrafficLight summary={summary} />
      {signedIn && isAdmin && onOpenAdminWorkspace && (
        <button type="button" onClick={onOpenAdminWorkspace}>검토 관리 ↗</button>
      )}
    </div>
    {!signedIn ? <ReviewSignIn onSuccess={() => { setSignedIn(true); onChange(); }} />
      : problemId ? <ReviewHistoryPanel key={problemId} problemId={problemId} refreshVersion={refreshVersion} onChange={onChange} onUnauthorized={requireSignIn} />
        : <p>문제 탐색에서 문항을 열어 주세요.</p>}
  </section>;
}

export function ReviewAdminWorkspace({ onChange, onClose }: {
  onChange: () => void; onClose: () => void;
}) {
  const [signedIn, setSignedIn] = useState(() => Boolean(sessionToken()));
  const requireSignIn = useCallback(() => { storeToken(""); setSignedIn(false); }, []);
  return (
    <section className="review-admin-workspace" aria-label="검토 관리">
      <header className="review-admin-header">
        <div>
          <h2>검토 관리</h2>
          <p>검토자를 초대·등록하고 전체 또는 선택한 문항을 배정해 검토를 요청합니다.</p>
        </div>
        <div className="review-admin-header-actions">
          <button type="button" onClick={onClose}>편집으로 돌아가기</button>
        </div>
      </header>
      <div className="review-admin-body">
        {!signedIn ? (
          <div className="review-admin-signin-card">
            <ReviewSignIn onSuccess={() => { setSignedIn(true); onChange(); }} />
          </div>
        ) : (
          <ReviewAdmin onChange={onChange} onUnauthorized={requireSignIn} />
        )}
      </div>
    </section>
  );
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

function parseBulkReviewers(raw: string): Array<{ name: string; email: string; password?: string }> {
  const results: Array<{ name: string; email: string; password?: string }> = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/[,\t]/).map((part) => part.trim()).filter(Boolean);
    if (parts.length >= 3) {
      const [first, second, third] = parts;
      if (first.includes("@") && !second.includes("@")) {
        results.push({ name: second, email: first, password: third });
      } else {
        results.push({ name: first, email: second, password: third });
      }
    } else if (parts.length === 2) {
      const [first, second] = parts;
      if (first.includes("@") && !second.includes("@")) {
        results.push({ name: second, email: first });
      } else {
        results.push({ name: first, email: second });
      }
    } else if (parts.length === 1 && parts[0].includes("@")) {
      results.push({ name: parts[0].split("@")[0], email: parts[0] });
    }
  }
  return results;
}

function ReviewAdmin({ onChange, onUnauthorized }: { onChange: () => void; onUnauthorized: () => void }) {
  const [data, setData] = useState<ReviewAdminData>();
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [bulkPassword, setBulkPassword] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [reviewerId, setReviewerId] = useState("");
  const [batch, setBatch] = useState("");
  const [group, setGroup] = useState(ALL_GROUPS);
  const [search, setSearch] = useState("");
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
  const groupItems = group === ALL_GROUPS ? (data?.items ?? []) : (groups.get(group) ?? []);
  const query = search.trim().toLowerCase();
  const visibleItems = query
    ? groupItems.filter((item) =>
        item.title.toLowerCase().includes(query) ||
        (item.problem_key ?? String(item.static_id)).toLowerCase().includes(query) ||
        (item.category ?? "").toLowerCase().includes(query))
    : groupItems;

  async function submit(action: "invite" | "assign") {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      if (action === "invite") {
        if (bulkMode) {
          const entries = parseBulkReviewers(bulkText);
          if (!entries.length) {
            setError("한 줄에 '이름, 이메일' 또는 '이름, 이메일, 비밀번호' 형식으로 입력해 주세요.");
            return;
          }
          let createdCount = 0;
          let linkedCount = 0;
          for (const entry of entries) {
            const entryPassword = entry.password ?? bulkPassword;
            const result = await saveReviewAdmin({ action, email: entry.email, name: entry.name, password: entryPassword || undefined });
            if (result.created || result.invited) createdCount += 1; else linkedCount += 1;
          }
          setStatus(`총 ${entries.length}명 등록 완료 (신규 계정 생성 ${createdCount}명, 기존 계정 연결 ${linkedCount}명)`);
          setBulkText("");
          setBulkPassword("");
        } else {
          const result = await saveReviewAdmin({ action, email, name, password: password || undefined });
          setStatus(result.created || result.invited ? "Supabase 검토자 계정을 생성하고 등록했습니다." : "기존 Supabase 계정을 검토자로 등록했습니다.");
          setEmail(""); setName(""); setPassword("");
        }
      } else {
        const allItems = data?.items ?? [];
        const ids = allItems.filter((item) => selected.has(item.static_id)).map((item) => item.static_id);
        const buildId = allItems[0]?.build_id ?? "";
        let totalCreated = 0;
        for (let offset = 0; offset < ids.length; offset += ASSIGN_CHUNK_SIZE) {
          const chunk = ids.slice(offset, offset + ASSIGN_CHUNK_SIZE);
          const result = await saveReviewAdmin({ action, reviewer_id: reviewerId, batch, build_id: buildId, items: chunk });
          totalCreated += typeof result.created === "number" ? result.created : 0;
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

  const allVisibleSelected = visibleItems.length > 0 && visibleItems.every((item) => selected.has(item.static_id));

  return (
    <div className="review-admin-grid">
      <div className="review-admin-banner">
        {status && <p className="review-admin-status" role="status">{status}</p>}
        {error && <p className="review-admin-error" role="alert">{error}</p>}
      </div>

      {!data && !error && <p className="review-admin-loading" role="status">검토 관리 정보 불러오는 중…</p>}

      {data && (
        <>
          <aside className="review-admin-sidebar">
            <section className="review-admin-card">
              <div className="review-admin-card-head">
                <h3>검토자 계정 생성 · 등록</h3>
                <button type="button" className="review-admin-link-btn" onClick={() => setBulkMode((v) => !v)}>
                  {bulkMode ? "1명씩 입력" : "여러 명 일괄 등록"}
                </button>
              </div>
              <form className="review-admin-form" onSubmit={(event) => { event.preventDefault(); void submit("invite"); }}>
                {bulkMode ? (
                  <>
                    <label>
                      공통 초기 비밀번호 (신규 계정 8자 이상)
                      <input
                        type="text"
                        minLength={8}
                        maxLength={128}
                        value={bulkPassword}
                        placeholder="예: onswim2026!"
                        onChange={(event) => setBulkPassword(event.target.value)}
                      />
                    </label>
                    <label>
                      이름, 이메일[, 개별비밀번호] (한 줄에 1명)
                      <textarea
                        rows={4}
                        value={bulkText}
                        placeholder={"홍길동, hong@example.com\n김철수, kim@example.com, custom1234"}
                        onChange={(event) => setBulkText(event.target.value)}
                        required
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <label>이름<input value={name} required maxLength={120} placeholder="예: 김선생" onChange={(event) => setName(event.target.value)} /></label>
                    <label>이메일<input value={email} required type="email" placeholder="reviewer@example.com" onChange={(event) => setEmail(event.target.value)} /></label>
                    <label>
                      초기 비밀번호 (신규 계정 8자 이상)
                      <input
                        type="text"
                        minLength={8}
                        maxLength={128}
                        value={password}
                        placeholder="기존 Supabase 계정은 비워도 됨"
                        onChange={(event) => setPassword(event.target.value)}
                      />
                    </label>
                  </>
                )}
                <p className="review-admin-hint">메일 발송 없이 Supabase 계정을 즉시 생성(인증 완료)하고 검토자로 등록합니다. 검토자는 로그인 후 직접 비밀번호를 변경할 수 있습니다.</p>
                <button className="editor-review-primary" disabled={busy}>{bulkMode ? "일괄 계정 생성 · 등록" : "계정 생성 · 등록"}</button>
              </form>
            </section>

            <section className="review-admin-card">
              <div className="review-admin-card-head">
                <h3>검토자 현황 ({data.reviewers.length}명)</h3>
                <button type="button" disabled={busy} onClick={() => { setError(""); void refresh().catch(handleError); }}>새로고침</button>
              </div>
              {!data.reviewers.length && <p className="review-admin-empty">등록된 검토자가 없습니다.</p>}
              <div className="review-admin-reviewer-list">
                {data.reviewers.map((person) => {
                  const isPicked = reviewerId === person.id;
                  return (
                    <button
                      type="button"
                      key={person.id}
                      className={`review-admin-reviewer-item${isPicked ? " is-selected" : ""}`}
                      disabled={!person.active}
                      onClick={() => setReviewerId(person.id)}
                    >
                      <strong>{person.display_name}{person.active ? "" : " (비활성)"}</strong>
                      <span>배정 {person.assigned} · 완료 {person.completed} · 남음 {person.assigned - person.completed}{person.pending ? ` · 재검토 ${person.pending}` : ""}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          </aside>

          <section className="review-admin-main review-admin-card">
            <form className="review-admin-assign-form" onSubmit={(event) => { event.preventDefault(); void submit("assign"); }}>
              <div className="review-admin-card-head">
                <h3>문항 선택 및 검토 요청</h3>
                <span className="review-admin-count-badge">선택 {selected.size} / 전체 {data.items.length}문항</span>
              </div>

              <div className="review-admin-assign-bar">
                <label>
                  검토자
                  <select required value={reviewerId} onChange={(event) => setReviewerId(event.target.value)}>
                    <option value="">검토자 선택</option>
                    {data.reviewers.filter((person) => person.active).map((person) => (
                      <option key={person.id} value={person.id}>{person.display_name}</option>
                    ))}
                  </select>
                </label>
                <label>
                  배정 이름
                  <input required maxLength={120} value={batch} placeholder="예: 1차 전체 검토" onChange={(event) => setBatch(event.target.value)} />
                </label>
                <button className="editor-review-primary review-admin-submit-btn" disabled={busy || !selected.size}>
                  {selected.size > 0 ? `${selected.size}문항 검토 요청` : "문항을 선택하세요"}
                </button>
              </div>

              <div className="review-admin-filter-bar">
                <select aria-label="단원 필터" value={group} onChange={(event) => setGroup(event.target.value)}>
                  <option value={ALL_GROUPS}>전체 단원 ({data.items.length}문항)</option>
                  {[...groups.keys()].map((key) => (
                    <option key={key} value={key}>{key} ({groups.get(key)?.length ?? 0})</option>
                  ))}
                </select>
                <input
                  type="search"
                  aria-label="문항 검색"
                  value={search}
                  placeholder="문항 제목 또는 ID 검색…"
                  onChange={(event) => setSearch(event.target.value)}
                />
                <div className="review-admin-select-btns">
                  <button
                    type="button"
                    disabled={!visibleItems.length}
                    onClick={() => setSelected((prev) => {
                      const next = new Set(prev);
                      for (const item of visibleItems) next.add(item.static_id);
                      return next;
                    })}
                  >
                    {allVisibleSelected ? "현재 목록 모두 선택됨" : `현재 목록 전체 선택 (${visibleItems.length})`}
                  </button>
                  <button type="button" disabled={!selected.size} onClick={() => setSelected(new Set())}>선택 해제</button>
                </div>
              </div>

              {!data.items.length ? (
                <p className="review-admin-empty">등록된 테스트 배포에 문항이 없습니다.</p>
              ) : !visibleItems.length ? (
                <p className="review-admin-empty">검색 조건에 맞는 문항이 없습니다.</p>
              ) : (
                <div className="review-admin-table-wrap">
                  <table className="review-admin-table">
                    <thead>
                      <tr>
                        <th style={{ width: 38 }}>
                          <input
                            type="checkbox"
                            aria-label="현재 목록 전체 선택"
                            checked={allVisibleSelected}
                            onChange={(event) => {
                              setSelected((prev) => {
                                const next = new Set(prev);
                                for (const item of visibleItems) {
                                  if (event.target.checked) next.add(item.static_id);
                                  else next.delete(item.static_id);
                                }
                                return next;
                              });
                            }}
                          />
                        </th>
                        <th>단원</th>
                        <th>문항 제목</th>
                        <th>문제 ID</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleItems.map((item) => {
                        const checked = selected.has(item.static_id);
                        return (
                          <tr
                            key={item.static_id}
                            className={checked ? "is-checked" : undefined}
                            onClick={() => setSelected((prev) => {
                              const next = new Set(prev);
                              if (next.has(item.static_id)) next.delete(item.static_id);
                              else next.add(item.static_id);
                              return next;
                            })}
                          >
                            <td onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => setSelected((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(item.static_id)) next.delete(item.static_id);
                                  else next.add(item.static_id);
                                  return next;
                                })}
                              />
                            </td>
                            <td className="review-admin-cell-unit">
                              {item.language.toUpperCase()} · {item.grade ? `${item.grade}학년` : "-"} · {item.category || "미지정"}
                            </td>
                            <td className="review-admin-cell-title">{item.title}</td>
                            <td className="review-admin-cell-key"><code>{item.problem_key ?? `#${item.static_id}`}</code></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </form>
          </section>
        </>
      )}
    </div>
  );
}
