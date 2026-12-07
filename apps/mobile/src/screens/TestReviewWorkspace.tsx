import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { normalizeProblemContent, type StudentProblemContent } from "@modu/student-renderer";
import { StaticStudentApiClient } from "../services/staticApi";
import { PracticeLearningScreen } from "./PracticeLearningScreen";
import "./testReview.css";

interface ReviewAnswerEntry {
  label: string;
  value: string;
  unit?: string;
}

interface ReviewAnswerGuide {
  entries: ReviewAnswerEntry[];
  orderInsensitive: boolean;
}

function formatAnswerToken(raw: unknown, choiceMap: Map<string, string>): string {
  if (raw === null || raw === undefined) return "";
  if (typeof raw === "object" && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const inner = obj.label ?? obj.value ?? obj.answer ?? obj.choice_id ?? obj.id;
    if (inner !== undefined && inner !== raw) return formatAnswerToken(inner, choiceMap);
    return JSON.stringify(obj);
  }
  const str = String(raw).trim();
  return choiceMap.get(str) ?? str;
}

function buildReviewAnswerGuide(
  answer: Record<string, unknown> | undefined,
  content: StudentProblemContent | undefined,
): ReviewAnswerGuide {
  if (!answer) return { entries: [], orderInsensitive: false };
  const item = content ? normalizeProblemContent(content, content.problem_id ?? 0) : null;
  const choiceMap = new Map<string, string>();
  for (const field of item?.fields ?? []) {
    for (const choice of field.choices ?? []) {
      if (choice.choice_id) choiceMap.set(choice.choice_id, choice.label || choice.value);
      if (choice.value) choiceMap.set(choice.value, choice.label || choice.value);
    }
  }
  for (const choice of item?.canvasChoices ?? []) {
    const text = choice.label || choice.value || choice.choice_id || "";
    if (choice.choice_id) choiceMap.set(choice.choice_id, text);
    if (choice.value) choiceMap.set(choice.value, text);
  }

  const orderInsensitive = Boolean(answer.order_insensitive || answer.accept_any_order || answer.unordered);
  const rawList = Array.isArray(answer.values)
    ? answer.values
    : Array.isArray(answer.answers)
      ? answer.answers
      : Array.isArray(answer.choice_ids)
        ? answer.choice_ids
        : null;

  if (rawList && rawList.length > 0) {
    return {
      orderInsensitive,
      entries: rawList.map((entry, index) => {
        const field = item?.fields?.[index];
        return {
          label: field?.label || (rawList.length === 1 ? "정답" : `답 ${index + 1}`),
          value: formatAnswerToken(entry, choiceMap),
          unit: field?.unit || (rawList.length === 1 ? item?.unit : undefined) || undefined,
        };
      }),
    };
  }

  const single = answer.choice_id ?? answer.value ?? answer.answer ?? answer.expected;
  if (single !== undefined && single !== null && String(single).trim() !== "") {
    const field = item?.fields?.[0];
    return {
      orderInsensitive,
      entries: [
        {
          label: field?.label || "정답",
          value: formatAnswerToken(single, choiceMap),
          unit: field?.unit || item?.unit || undefined,
        },
      ],
    };
  }

  return { entries: [], orderInsensitive };
}

const verdicts = { fail: "불량", improve: "개선 필요", pass: "합격" } as const;
type Verdict = keyof typeof verdicts;

interface Assignment {
  id: number;
  batch: string;
  problem_key: string;
  language: string;
  version: string;
  title: string;
  original_review_id: number | null;
  opened_at: string | null;
  draft_version: number;
  draft_verdict: Verdict | null;
  draft_note: string;
  verdict: Verdict | null;
}

interface BuildItem {
  problem_key: string;
  language: string;
  version: string;
  static_id: number;
  grade?: string | null;
  category?: string | null;
}

function formatGradeLabel(grade?: string | null): string {
  const trimmed = (grade ?? "").trim();
  if (!trimmed) return "학년 미지정";
  return /^\d+$/.test(trimmed) ? `${trimmed}학년` : trimmed;
}

function formatCategoryLabel(category?: string | null): string {
  const trimmed = (category ?? "").trim();
  if (!trimmed) return "단원 미지정";
  return trimmed.replace(/_/g, " · ");
}

function compareGradeKeys(a: string, b: string): number {
  const na = Number(a);
  const nb = Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb) && a !== "" && b !== "") return na - nb;
  if (!a) return 1;
  if (!b) return -1;
  return a.localeCompare(b, "ko");
}

interface WorkspaceData {
  name: string;
  assignments: Assignment[];
  build: { build_id: string; items: BuildItem[] };
}

function itemKey(item: { problem_key: string; language: string }) {
  return `${item.language}:${item.problem_key}`;
}

async function loadWorkspace(client: SupabaseClient): Promise<WorkspaceData> {
  const base = import.meta.env.BASE_URL.replace(/\/+$/, "");
  const [profile, response] = await Promise.all([
    client.from("review_reviewers").select("display_name").maybeSingle(),
    fetch(`${base}/static-data/review-manifest.json`, { cache: "no-store" }),
  ]);
  if (profile.error) throw new Error("검토자 정보를 확인하지 못했습니다.");
  if (!profile.data) throw new Error("관리자가 지정한 활성 검토자 계정으로 로그인해 주세요.");
  if (!response.ok) throw new Error("Cloudflare 테스트 배포 정보를 불러오지 못했습니다.");
  const build = await response.json();
  if (!build.build_id || !Array.isArray(build.items)) throw new Error("테스트 배포 정보를 읽지 못했습니다.");
  const assignments: Assignment[] = [];
  const size = 250;
  for (let start = 0; ; start += size) {
    const { data, error } = await client.from("review_assignments").select(
      "id,batch,problem_key,language,version,title,original_review_id,opened_at,draft_version,draft_verdict,draft_note,verdict",
    ).order("id").range(start, start + size - 1);
    if (error) throw new Error("배정 목록을 불러오지 못했습니다.");
    assignments.push(...data);
    if (data.length < size) break;
  }
  return { name: profile.data.display_name, assignments, build };
}

function displayError(error: unknown) {
  return error instanceof Error ? error.message : "요청을 처리하지 못했습니다. 다시 시도해 주세요.";
}

function hasAuthCallbackToken(): boolean {
  const hash = location.hash;
  const params = new URLSearchParams(location.search);
  return (
    hash.includes("access_token=") ||
    hash.includes("type=invite") ||
    hash.includes("type=recovery") ||
    params.has("code") ||
    params.has("token_hash")
  );
}

export default function TestReviewWorkspace() {
  const url = import.meta.env.VITE_REVIEW_SUPABASE_URL?.trim();
  const key = import.meta.env.VITE_REVIEW_SUPABASE_PUBLISHABLE_KEY?.trim();
  const client = useMemo(() => url && key ? createClient(url, key, {
    auth: { storageKey: "onswim-review-auth" },
  }) : null, [url, key]);
  const [session, setSession] = useState<Session | null | undefined>();
  const [settingPassword, setSettingPassword] = useState(
    () => new URLSearchParams(location.search).has("reviewInvite") && hasAuthCallbackToken(),
  );

  useEffect(() => {
    if (!client) return;
    const { data } = client.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === "PASSWORD_RECOVERY") setSettingPassword(true);
    });
    return () => data.subscription.unsubscribe();
  }, [client]);

  return <div className="student-app-shell" data-mm-surface="student">
    <header className="student-topbar"><span className="student-brand">온쉼에듀 문항 검토</span></header>
    <main className="student-main test-review">
      {!client ? <p role="alert">검토용 Supabase 연결 설정이 필요합니다.</p>
        : session === undefined ? <p role="status">로그인 상태 확인 중…</p>
        : !session || settingPassword ? <ReviewLogin client={client} settingPassword={Boolean(session && settingPassword)}
          onPasswordSet={() => { history.replaceState(null, "", location.pathname); setSettingPassword(false); }} />
        : <ReviewAssignments key={session.user.id} client={client} />}
    </main>
  </div>;
}

function ReviewLogin({ client, settingPassword, onPasswordSet }: {
  client: SupabaseClient; settingPassword: boolean; onPasswordSet: () => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function authenticate(reset = false) {
    setBusy(true);
    setStatus("");
    try {
      if (settingPassword) {
        const { error } = await client.auth.updateUser({ password });
        if (error) throw new Error("비밀번호를 저장하지 못했습니다. 8자 이상인지 확인해 주세요.");
        onPasswordSet();
      } else if (reset) {
        if (!email) throw new Error("이메일을 입력해 주세요.");
        const redirectTo = new URL(location.pathname, location.origin);
        redirectTo.searchParams.set("reviewInvite", "1");
        const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: redirectTo.href });
        if (error) throw new Error("비밀번호 재설정 메일 요청에 실패했습니다.");
        setStatus("비밀번호 재설정 메일을 확인해 주세요.");
      } else {
        const { error } = await client.auth.signInWithPassword({ email, password });
        if (error) throw new Error("로그인하지 못했습니다. 이메일과 비밀번호를 확인해 주세요.");
        if (new URLSearchParams(location.search).has("reviewInvite")) {
          history.replaceState(null, "", location.pathname);
        }
      }
    } catch (error) {
      setStatus(displayError(error));
    } finally {
      setBusy(false);
    }
  }

  return <form className="test-review-card test-review-login" onSubmit={(event) => { event.preventDefault(); void authenticate(); }}>
    <h1>{settingPassword ? "검토 계정 비밀번호 설정" : "검토자 로그인"}</h1>
    {!settingPassword && <label>이메일<input type="email" autoComplete="username" value={email}
      onChange={(event) => setEmail(event.target.value)} required /></label>}
    <label>비밀번호<input type="password" autoComplete={settingPassword ? "new-password" : "current-password"}
      minLength={settingPassword ? 8 : undefined} value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
    <button className="student-btn primary" disabled={busy}>{settingPassword ? "비밀번호 저장" : "로그인"}</button>
    {!settingPassword && <button type="button" className="student-btn" disabled={busy} onClick={() => void authenticate(true)}>비밀번호 재설정 메일 받기</button>}
    {status && <p role="status">{status}</p>}
  </form>;
}

function ChangePasswordCard({ client, onClose }: { client: SupabaseClient; onClose: () => void }) {
  const [nextPassword, setNextPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setStatus("");
    if (nextPassword.length < 8) {
      setError("새 비밀번호는 8자 이상으로 입력해 주세요.");
      return;
    }
    if (nextPassword !== confirmPassword) {
      setError("비밀번호 확인이 일치하지 않습니다.");
      return;
    }
    setBusy(true);
    try {
      const { error: updateError } = await client.auth.updateUser({ password: nextPassword });
      if (updateError) {
        setError("비밀번호를 변경하지 못했습니다. 다시 시도해 주세요.");
        return;
      }
      setNextPassword("");
      setConfirmPassword("");
      setStatus("비밀번호가 변경되었습니다. 다음 로그인부터 새 비밀번호를 사용해 주세요.");
    } catch {
      setError("비밀번호를 변경하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="test-review-card test-review-login" onSubmit={(event) => { void handleSubmit(event); }}>
      <h2>비밀번호 변경</h2>
      <label>
        새 비밀번호 (8자 이상)
        <input
          type="password"
          autoComplete="new-password"
          minLength={8}
          value={nextPassword}
          onChange={(event) => setNextPassword(event.target.value)}
          required
        />
      </label>
      <label>
        새 비밀번호 확인
        <input
          type="password"
          autoComplete="new-password"
          minLength={8}
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          required
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
      <div className="test-review-actions">
        <button type="submit" className="student-btn primary" disabled={busy}>비밀번호 저장</button>
        <button type="button" className="student-btn" disabled={busy} onClick={onClose}>닫기</button>
      </div>
    </form>
  );
}

function ReviewAssignments({ client }: { client: SupabaseClient }) {
  const [data, setData] = useState<WorkspaceData>();
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<number>();
  const [logoutError, setLogoutError] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "done">("all");
  const refresh = useCallback(() => {
    setError("");
    return loadWorkspace(client).then(setData).catch((reason) => setError(displayError(reason)));
  }, [client]);
  useEffect(() => { void refresh(); }, [refresh]);

  const assignments = data?.assignments ?? [];
  const current = assignments.find((assignment) => assignment.id === selected);
  const items = new Map(data?.build.items.map((item) => [itemKey(item), item]));
  const pending = assignments.filter((assignment) => !assignment.verdict && items.get(itemKey(assignment))?.version === assignment.version);
  const resume = [...pending].filter((assignment) => assignment.opened_at)
    .sort((a, b) => (b.opened_at ?? "").localeCompare(a.opened_at ?? ""))[0] ?? pending[0];
  const filteredAssignments = assignments.filter((row) => {
    if (statusFilter === "pending") return !row.verdict;
    if (statusFilter === "done") return Boolean(row.verdict);
    return true;
  });
  const byBatch = new Map<string, Assignment[]>();
  for (const assignment of filteredAssignments) {
    const batch = byBatch.get(assignment.batch) ?? [];
    batch.push(assignment);
    byBatch.set(assignment.batch, batch);
  }

  function complete(assignment: Assignment, verdict: Verdict) {
    const next = pending.find((row) => row.id > assignment.id && row.batch === assignment.batch)
      ?? pending.find((row) => row.id !== assignment.id && row.batch === assignment.batch)
      ?? pending.find((row) => row.id !== assignment.id);
    setData((previous) => previous && { ...previous, assignments: previous.assignments.map((row) =>
      row.id === assignment.id ? { ...row, verdict } : row) });
    setSelected(next?.id);
  }

  if (data && current) {
    const item = items.get(itemKey(current));
    return <ReviewProblem key={current.id} client={client} assignment={current} item={item}
      buildId={data.build.build_id} onBack={() => { setSelected(undefined); void refresh(); }}
      onComplete={(verdict) => complete(current, verdict)} />;
  }

  return <>
    <div className="test-review-heading">
      <div><h1>내 검토</h1>{data && <p>{data.name} · {assignments.length}문항 중 {assignments.filter((row) => row.verdict).length}문항 완료</p>}</div>
      <div className="test-review-actions">
        <button type="button" className="student-btn" onClick={() => setChangingPassword((open) => !open)}>
          {changingPassword ? "비밀번호 변경 닫기" : "비밀번호 변경"}
        </button>
        <button type="button" className="student-btn" onClick={() => void client.auth.signOut().then(({ error }) => {
          if (error) setLogoutError("로그아웃하지 못했습니다. 다시 시도해 주세요.");
        })}>로그아웃</button>
      </div>
    </div>
    {changingPassword && <ChangePasswordCard client={client} onClose={() => setChangingPassword(false)} />}
    {logoutError && <p role="alert">{logoutError}</p>}
    {error ? <p role="alert">{error} <button className="student-btn" onClick={() => void refresh()}>다시 불러오기</button></p>
      : !data ? <p role="status">내 검토 불러오는 중…</p> : <>
        <div className="test-review-toolbar">
          {resume && <button type="button" className="student-btn primary" onClick={() => setSelected(resume.id)}>이어서 검토</button>}
          {assignments.length > 0 && (
            <div className="test-review-filter-chips" role="group" aria-label="문항 상태 필터">
              <button type="button" className={`test-review-chip${statusFilter === "all" ? " is-active" : ""}`} onClick={() => setStatusFilter("all")}>
                전체 ({assignments.length})
              </button>
              <button type="button" className={`test-review-chip${statusFilter === "pending" ? " is-active" : ""}`} onClick={() => setStatusFilter("pending")}>
                미검토 ({assignments.filter((row) => !row.verdict).length})
              </button>
              <button type="button" className={`test-review-chip${statusFilter === "done" ? " is-active" : ""}`} onClick={() => setStatusFilter("done")}>
                완료 ({assignments.filter((row) => row.verdict).length})
              </button>
            </div>
          )}
        </div>
        {!assignments.length && <p>배정된 문항이 없습니다.</p>}
        {assignments.length > 0 && !filteredAssignments.length && <p>선택한 조건에 맞는 문항이 없습니다.</p>}
        {[...byBatch].map(([batch, rows]) => {
          const byGrade = new Map<string, Map<string, Assignment[]>>();
          for (const row of rows) {
            const meta = items.get(itemKey(row));
            const gradeKey = (meta?.grade ?? "").trim();
            const catKey = (meta?.category ?? "").trim();
            const catMap = byGrade.get(gradeKey) ?? new Map<string, Assignment[]>();
            const list = catMap.get(catKey) ?? [];
            list.push(row);
            catMap.set(catKey, list);
            byGrade.set(gradeKey, catMap);
          }
          const sortedGrades = [...byGrade.entries()].sort(([a], [b]) => compareGradeKeys(a, b));
          const batchDone = rows.filter((row) => row.verdict).length;
          const firstPendingGrade = sortedGrades.find(([, cats]) =>
            [...cats.values()].some((list) => list.some((row) => !row.verdict)))?.[0] ?? sortedGrades[0]?.[0];

          return (
            <section key={batch} className="test-review-card test-review-batch">
              <div className="test-review-batch-head">
                <h2>{batch}</h2>
                <span className="test-review-progress-pill">{batchDone} / {rows.length} 완료</span>
              </div>
              <div className="test-review-tree">
                {sortedGrades.map(([gradeKey, catMap]) => {
                  const gradeRows = [...catMap.values()].flat();
                  const gradeDone = gradeRows.filter((row) => row.verdict).length;
                  const sortedCats = [...catMap.entries()].sort(([a], [b]) => a.localeCompare(b, "ko"));
                  const firstPendingCat = sortedCats.find(([, list]) => list.some((row) => !row.verdict))?.[0] ?? sortedCats[0]?.[0];
                  const openGradeByDefault = sortedGrades.length === 1 || gradeKey === firstPendingGrade;

                  return (
                    <details key={gradeKey || "__none__"} className="test-review-grade-node" open={openGradeByDefault}>
                      <summary className="test-review-grade-summary">
                        <span className="test-review-node-title">{formatGradeLabel(gradeKey)}</span>
                        <span className="test-review-node-meta">
                          {sortedCats.length}단원 · {gradeDone}/{gradeRows.length}
                        </span>
                      </summary>
                      <div className="test-review-cat-list">
                        {sortedCats.map(([catKey, catRows]) => {
                          const catDone = catRows.filter((row) => row.verdict).length;
                          const openCatByDefault = sortedCats.length === 1 || (openGradeByDefault && catKey === firstPendingCat);

                          return (
                            <details key={catKey || "__none__"} className="test-review-cat-node" open={openCatByDefault}>
                              <summary className="test-review-cat-summary">
                                <span className="test-review-node-title">{formatCategoryLabel(catKey)}</span>
                                <span className="test-review-node-meta">{catDone}/{catRows.length}</span>
                              </summary>
                              <ul className="test-review-list">
                                {catRows.map((row) => {
                                  const available = items.get(itemKey(row))?.version === row.version;
                                  return (
                                    <li key={row.id}>
                                      <div>
                                        {row.title}
                                        <small>
                                          {row.language.toUpperCase()} · {row.verdict ? verdicts[row.verdict] : row.original_review_id ? "재검토 대기" : "미검토"}
                                        </small>
                                      </div>
                                      {!row.verdict && (available ? (
                                        <button type="button" className="student-btn" onClick={() => setSelected(row.id)} aria-label={`${row.title} 열기`}>열기</button>
                                      ) : (
                                        <span>배정 버전 확인 필요</span>
                                      ))}
                                    </li>
                                  );
                                })}
                              </ul>
                            </details>
                          );
                        })}
                      </div>
                    </details>
                  );
                })}
              </div>
            </section>
          );
        })}
      </>}
  </>;
}

function ReviewProblem({ client, assignment, item, buildId, onBack, onComplete }: {
  client: SupabaseClient; assignment: Assignment; item?: BuildItem; buildId: string;
  onBack: () => void; onComplete: (verdict: Verdict) => void;
}) {
  const [verdict, setVerdict] = useState(assignment.draft_verdict);
  const [note, setNote] = useState(assignment.draft_note);
  const [problemState, setProblemState] = useState<"loading" | "loaded" | "error" | "mismatch">("loading");
  const [dirty, setDirty] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [draftSaving, setDraftSaving] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [showAnswerGuide, setShowAnswerGuide] = useState(true);
  const [answerGuide, setAnswerGuide] = useState<ReviewAnswerGuide>({ entries: [], orderInsensitive: false });
  const version = useRef(assignment.draft_version);
  const inFlightSave = useRef<Promise<boolean> | null>(null);
  const editSeq = useRef(0);
  const conflictRef = useRef(false);
  const verdictRef = useRef(verdict);
  const noteRef = useRef(note);
  verdictRef.current = verdict;
  noteRef.current = note;
  const mounted = useRef(false);
  const api = useMemo(() => new StaticStudentApiClient({ key: assignment.problem_key, language: assignment.language,
    version: assignment.version, buildId, onLoad: setProblemState,
    onAnswerLoaded: ({ answer, content }) => setAnswerGuide(buildReviewAnswerGuide(answer, content)) }),
    [assignment.problem_key, assignment.language, assignment.version, buildId]);
  const available = item?.version === assignment.version && problemState !== "mismatch";
  const canSubmit = Boolean(available && verdict && (verdict === "pass" || note.trim())
    && (problemState === "loaded" || (problemState === "error" && verdict === "fail")));

  useEffect(() => {
    mounted.current = true;
    void client.rpc("review_open", { assignment_id: assignment.id });
    return () => { mounted.current = false; };
  }, [client, assignment.id]);

  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);

  const runSave = useCallback(async (submit: boolean): Promise<boolean> => {
    if (conflictRef.current) return false;
    if (submit && !canSubmit) return false;
    if (submit) {
      if (submitting) return false;
      setSubmitting(true);
      setError("");
      setStatus("저장 중…");
      if (inFlightSave.current) {
        await inFlightSave.current;
        if (!mounted.current || conflictRef.current) {
          if (mounted.current) setSubmitting(false);
          return false;
        }
      }
    } else {
      if (inFlightSave.current || submitting) return false;
      setDraftSaving(true);
      setError("");
      setStatus("임시저장 중…");
    }

    const startSeq = editSeq.current;
    const currentVerdict = verdictRef.current;
    const currentNote = noteRef.current;
    const task = (async () => {
      try {
        const { data, error } = await client.rpc("review_save", {
          assignment_id: assignment.id, expected_version: version.current, selected_verdict: currentVerdict,
          review_note: currentNote, submitted_build: submit ? buildId : null,
        });
        if (!mounted.current) return false;
        if (error) {
          const changed = ["review_draft_changed", "review_already_submitted"].includes(error.message);
          conflictRef.current = changed;
          setConflict(changed);
          setError(changed ? "다른 기기에서 기록이 변경되었습니다. 현재 메모를 복사한 뒤 목록에서 다시 열어 주세요."
            : error.message === "review_build_mismatch" ? "테스트 배포 등록을 확인한 뒤 다시 시도해 주세요."
            : "저장을 확인하지 못했습니다. 다시 시도해 주세요.");
          setStatus("");
          return false;
        }
        version.current = data;
        if (editSeq.current === startSeq) setDirty(false);
        setStatus(submit ? "검토 저장 완료" : "임시저장 완료");
        return true;
      } catch {
        if (mounted.current) { setError("저장을 확인하지 못했습니다. 다시 시도해 주세요."); setStatus(""); }
        return false;
      } finally {
        inFlightSave.current = null;
        if (mounted.current) {
          if (submit) setSubmitting(false);
          else setDraftSaving(false);
        }
      }
    })();

    inFlightSave.current = task;
    return task;
  }, [assignment.id, buildId, canSubmit, client, submitting]);

  useEffect(() => {
    if (!dirty || draftSaving || submitting || error || conflict) return;
    const timer = window.setTimeout(() => void runSave(false), 1500);
    return () => window.clearTimeout(timer);
  }, [conflict, dirty, draftSaving, error, runSave, submitting]);

  async function back() {
    if (inFlightSave.current) await inFlightSave.current;
    if (!dirty || conflictRef.current || await runSave(false)) onBack();
  }

  return <>
    <div className="test-review-heading">
      <div><h1>{assignment.title}</h1><p>{assignment.batch}{assignment.original_review_id ? " · 재검토" : ""}</p></div>
      <div className="test-review-actions">
        <button
          type="button"
          className="student-btn"
          aria-pressed={showAnswerGuide}
          onClick={() => setShowAnswerGuide((open) => !open)}
        >
          {showAnswerGuide ? "정답 숨기기" : "정답 보기"}
        </button>
        <button type="button" className="student-btn" disabled={submitting} onClick={() => void back()}>내 검토 목록</button>
      </div>
    </div>
    {item && item.version === assignment.version && <PracticeLearningScreen api={api} review
      locale={assignment.language === "uk" ? "uk" : "ko"} onBack={() => void back()}
      initialContext={{ problemId: item.static_id, list: [], index: 0, page: 1, totalCount: 1, scope: "public",
        classroomId: null, grade: null, category: null, goalDone: 0, goalTarget: 0 }} />}
    {!available && <p role="alert">배정과 테스트 화면의 버전이 다릅니다. 목록을 새로 불러오거나 관리자에게 문의해 주세요.</p>}
    {showAnswerGuide && answerGuide.entries.length > 0 && (
      <section className="test-review-card test-review-answer-guide" aria-label="검토용 정답 가이드">
        <div className="test-review-batch-head">
          <h2>정답 가이드</h2>
          {answerGuide.orderInsensitive && <span className="test-review-progress-pill">순서 무관</span>}
        </div>
        <ul className="test-review-answer-list">
          {answerGuide.entries.map((entry, idx) => (
            <li key={`${entry.label}-${idx}`}>
              <span className="test-review-answer-label">{entry.label}</span>
              <strong className="test-review-answer-value">
                {entry.value}
                {entry.unit ? <small> {entry.unit}</small> : null}
              </strong>
            </li>
          ))}
        </ul>
      </section>
    )}
    <section className="test-review-card test-review-assessment" aria-label="문항 평가">
      <h2>문항 평가 {verdict && `· ${verdicts[verdict]}`}</h2>
      <form onSubmit={(event) => {
        event.preventDefault();
        if (verdictRef.current) {
          void runSave(true).then((ok) => {
            if (ok && verdictRef.current) onComplete(verdictRef.current);
          });
        }
      }}>
        <fieldset>
          <legend>문항 판정</legend>
          <div className="test-review-verdicts">{Object.entries(verdicts).map(([value, label]) => <label key={value} data-verdict={value}>
            <input type="radio" name="verdict" checked={verdict === value} disabled={submitting || conflict} onChange={() => {
              editSeq.current += 1;
              setVerdict(value as Verdict); setDirty(true); setError(""); setStatus("");
            }} /><span className="test-review-dot" aria-hidden="true" />{label}
          </label>)}</div>
          <label className="test-review-note">검토 메모 {verdict && verdict !== "pass" ? "(필수)" : ""}
            <textarea value={note} maxLength={4000} rows={4} readOnly={submitting || conflict} placeholder="어디에서 어떤 조작을 했을 때 어떤 결과가 나왔는지 적어 주세요."
              onChange={(event) => { editSeq.current += 1; setNote(event.target.value); setDirty(true); setError(""); setStatus(""); }} />
          </label>
        </fieldset>
        {status && <p role="status">{status}</p>}
        {error && <p role="alert">{error}</p>}
        <div className="test-review-actions">
          <button type="button" className="student-btn" disabled={!dirty || draftSaving || submitting || conflict} onClick={() => void runSave(false)}>임시저장</button>
          <button className="student-btn primary" disabled={!canSubmit || submitting || conflict}>{submitting ? "저장 중…" : "저장 후 다음"}</button>
        </div>
      </form>
    </section>
  </>;
}
