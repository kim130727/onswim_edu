import { language, useUi } from "../reviewLanguage";
import {
  InlineMathText, LanguageComparison, LanguageSelect, unitTitle, type StudentLocale, AuthField, ProgressButton, RocketBackToTop,
  getReviewLightState, ReviewNoteSuggestions, type ReviewLightState, type ReviewWorkflowStatus,
} from "@modu/student-renderer";
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { normalizeProblemContent, type StudentProblemContent } from "@modu/student-renderer";
import { StaticStudentApiClient } from "../services/staticApi";
import {
  captureProblemViewScreenshot,
  deleteReviewScreenshot,
  layoutTypeLabel,
  listAssignmentScreenshots,
  MAX_REVIEW_SCREENSHOTS,
  uploadReviewScreenshot,
  type ReviewScreenshotRecord,
} from "../services/reviewScreenshot";
import { captureAndSaveRenderSnapshot } from "../services/reviewRenderSnapshot";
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
  const rawList = [answer.values, answer.answers, answer.choice_ids, answer.value, answer.answer_key]
    .find((candidate): candidate is unknown[] => Array.isArray(candidate) && candidate.length > 0);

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

const ISSUE_TAG_OPTIONS = [
  { id: "overlap", label: "요소 겹침" },
  { id: "mobile_clip", label: "모바일 잘림" },
  { id: "text_math", label: "지문·수식 오류" },
  { id: "answer_grading", label: "정답·채점 오류" },
  { id: "input_ux", label: "입력 UX 불편" },
  { id: "visual_mismatch", label: "원본 그림 불일치" },
] as const;
type IssueTagId = (typeof ISSUE_TAG_OPTIONS)[number]["id"];

const RUBRIC_ITEMS = [
  { key: "content_accuracy", label: "지문·수식 정확성" },
  { key: "visual_layout", label: "시각·배치 가독성" },
  { key: "mobile_ux", label: "모바일 입력 UX" },
  { key: "answer_grading", label: "채점 정확성" },
] as const;
type RubricKey = (typeof RUBRIC_ITEMS)[number]["key"];
type RubricScores = Partial<Record<RubricKey, number>>;

function computeHumanScore(rubric: RubricScores): number | null {
  const values = RUBRIC_ITEMS.map((item) => rubric[item.key]).filter((v): v is number => typeof v === "number" && v >= 1 && v <= 5);
  if (values.length === 0) return null;
  return Math.round((values.reduce((acc, v) => acc + v, 0) / (values.length * 5)) * 100);
}

interface PreviousReviewContext {
  previous_id: number;
  verdict: Verdict | null;
  human_score: number | null;
  rubric_scores: RubricScores | null;
  issue_tags: string[] | null;
  note: string | null;
  submitted_at: string | null;
}

type WorkflowStatus = ReviewWorkflowStatus;
type TrafficLightState = ReviewLightState;
type FilterKey = "all" | TrafficLightState | "my_done";

const TRAFFIC_PRIORITY: Record<TrafficLightState, number> = {
  blue: 0,      // 1순위: 파란색 (수정 완료 · 확정 대기)
  none: 1,      // 2순위: 회색 (미진행)
  red: 2,       // 3순위: 빨간색 (불량)
  yellow: 3,    // 4순위: 노란색 (개선 필요 — 다른 사람 검토)
  green: 4,     // 5순위: 초록색 (합격 — 다른 사람 검토)
  approved: 5,  // 6순위: 최종 확정
};

const TRAFFIC_LABELS: Record<TrafficLightState, string> = {
  blue: "수정 완료 · 확정 대기",
  none: "미진행",
  red: "불량",
  yellow: "개선 필요",
  green: "합격",
  approved: "최종 확정",
};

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
  draft_issue_tags?: string[] | null;
  draft_rubric_scores?: RubricScores | null;
  draft_human_score?: number | null;
  issue_tags?: string[] | null;
  rubric_scores?: RubricScores | null;
  human_score?: number | null;
}

interface BuildItem {
  problem_key: string;
  language: string;
  version: string;
  static_id: number;
  title?: string;
  grade?: string | null;
  category?: string | null;
}

interface CollaborativeStatus {
  problem_key: string;
  language: string;
  fail_count: number;
  improve_count: number;
  pass_count: number;
  workflow_status: WorkflowStatus;
  workflow_updated_by: string;
  workflow_note: string;
}

interface ReviewRow {
  rowKey: string;
  batch: string;
  problem_key: string;
  language: string;
  version: string;
  title: string;
  grade: string;
  category: string;
  item?: BuildItem;
  assignment: Assignment | null;
  collab: CollaborativeStatus;
  lightState: TrafficLightState;
  priority: number;
  myVerdict: Verdict | null;
  canOpen: boolean;
  orderIndex: number;
}

function defaultCollab(problem_key: string, language: string): CollaborativeStatus {
  return {
    problem_key,
    language,
    fail_count: 0,
    improve_count: 0,
    pass_count: 0,
    workflow_status: "open",
    workflow_updated_by: "",
    workflow_note: "",
  };
}

function computeLightState(collab: CollaborativeStatus): TrafficLightState {
  return getReviewLightState({
    fail: collab.fail_count, improve: collab.improve_count, pass: collab.pass_count,
    workflow_status: collab.workflow_status,
  });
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

function compareReviewRows(a: ReviewRow, b: ReviewRow): number {
  if (a.priority !== b.priority) return a.priority - b.priority;
  const aDone = a.myVerdict ? 1 : 0;
  const bDone = b.myVerdict ? 1 : 0;
  if (aDone !== bDone) return aDone - bDone;
  return a.orderIndex - b.orderIndex;
}

function comparePendingQueue(a: ReviewRow, b: ReviewRow): number {
  if (a.priority !== b.priority) return a.priority - b.priority;
  const aOpened = a.assignment?.opened_at ?? "";
  const bOpened = b.assignment?.opened_at ?? "";
  if (aOpened && !bOpened) return -1;
  if (!aOpened && bOpened) return 1;
  if (aOpened && bOpened && aOpened !== bOpened) return bOpened.localeCompare(aOpened);
  return a.orderIndex - b.orderIndex;
}

interface WorkspaceData {
  name: string;
  canReviewAll: boolean;
  assignments: Assignment[];
  collaborative: Record<string, CollaborativeStatus>;
  workflowLoaded: boolean;
  build: { build_id: string; items: BuildItem[] };
}

function itemKey(item: { problem_key: string; language: string }) {
  return `${item.language}:${item.problem_key}`;
}

class WorkspaceAccessError extends Error {}

async function loadWorkspace(client: SupabaseClient, userId: string): Promise<WorkspaceData> {
  const base = import.meta.env.BASE_URL.replace(/\/+$/, "");
  const [profileRes, response] = await Promise.all([
    client.from("review_reviewers").select("display_name,can_review_all").eq("id", userId).maybeSingle(),
    fetch(`${base}/static-data/review-manifest.json`, { cache: "no-store" }).catch(() => null),
  ]);

  let profileError = profileRes.error;
  let profileStatus = profileRes.status;
  let profileData = profileRes.data as { display_name: string; can_review_all?: boolean } | null;
  if (profileError?.code === "42703" || profileError?.code === "PGRST204") {
    const fallbackProfile = await client.from("review_reviewers").select("display_name").eq("id", userId).maybeSingle();
    profileError = fallbackProfile.error;
    profileStatus = fallbackProfile.status;
    profileData = fallbackProfile.data as { display_name: string } | null;
  }
  if (profileStatus === 401) throw new WorkspaceAccessError("로그인 세션을 확인하지 못했습니다. 로그아웃한 뒤 다시 로그인해 주세요.");
  if (profileStatus === 403 || (!profileError && !profileData)) {
    throw new WorkspaceAccessError("관리자가 지정한 활성 검토자 계정으로 로그인해 주세요.");
  }
  if (profileError || !profileData) throw new Error("검토자 정보를 확인하지 못했습니다.");

  let parsedBuild: { build_id: string; items: BuildItem[] } | null = null;
  if (response?.ok) {
    const contentType = (response.headers?.get?.("content-type") ?? "").toLowerCase();
    if (!contentType || contentType.includes("json")) {
      try {
        const parsed = await response.json();
        if (parsed?.build_id && Array.isArray(parsed.items)) {
          parsedBuild = parsed as { build_id: string; items: BuildItem[] };
        }
      } catch {
        parsedBuild = null;
      }
    }
  }

  // Unified Supabase host fallback when static review-manifest.json is not bundled
  let build: { build_id: string; items: BuildItem[] };
  if (parsedBuild) {
    build = parsedBuild;
  } else {
    const { data: pubRows, error: pubError } = await client
      .from("published_problems")
      .select("numeric_id, problem_id, language, revision, title, grade, unit_category, category")
      .limit(1000);
    if (pubError || !Array.isArray(pubRows)) {
      throw new Error("검토 문항 목록을 불러오지 못했습니다.");
    }
    build = {
      build_id: "supabase-live",
      items: pubRows.map((row: Record<string, unknown>, idx: number) => ({
        static_id: Number(row.numeric_id) || idx + 1,
        problem_key: String(row.problem_id ?? ""),
        language: String(row.language ?? "ko"),
        version: String(row.revision ?? "live"),
        title: String(row.title ?? row.problem_id ?? ""),
        grade: row.grade ? String(row.grade) : undefined,
        unit: row.unit_category ? String(row.unit_category) : row.category ? String(row.category) : undefined,
      })),
    };
  }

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

  const collaborative: Record<string, CollaborativeStatus> = {};
  let workflowLoaded = false;
  try {
    const collabPageSize = 500;
    let collabOk = true;
    for (let start = 0; ; start += collabPageSize) {
      const collabRes = await client
        .rpc("review_collaborative_status", { target_build_id: build.build_id })
        .order("problem_key", { ascending: true })
        .order("language", { ascending: true })
        .range(start, start + collabPageSize - 1);
      if (!collabRes || collabRes.error || !Array.isArray(collabRes.data)) {
        collabOk = false;
        break;
      }
      const rows = collabRes.data as CollaborativeStatus[];
      for (const row of rows) {
        collaborative[itemKey(row)] = {
          problem_key: row.problem_key,
          language: row.language,
          fail_count: Number(row.fail_count) || 0,
          improve_count: Number(row.improve_count) || 0,
          pass_count: Number(row.pass_count) || 0,
          workflow_status: (row.workflow_status as WorkflowStatus) || "open",
          workflow_updated_by: row.workflow_updated_by || "",
          workflow_note: row.workflow_note || "",
        };
      }
      if (rows.length < collabPageSize) break;
    }
    if (collabOk) {
      workflowLoaded = build.items.every((item: BuildItem) => Boolean(collaborative[itemKey(item)]));
    }
  } catch {
    // The assignment list is still usable when the shared workflow is temporarily unavailable.
  }

  return {
    name: profileData.display_name,
    canReviewAll: Boolean(profileData.can_review_all),
    assignments,
    collaborative,
    workflowLoaded,
    build,
  };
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
  const ui = useUi();
  const url = (import.meta.env.VITE_REVIEW_SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL || "").trim();
  const key = (import.meta.env.VITE_REVIEW_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();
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
    <header className="student-topbar"><span className="student-brand">{ui("온쉼에듀 문항 검토")}</span><language.Switch /></header>
    <main className="student-main test-review">
      {!client ? <p role="alert">{ui("검토용 Supabase 연결 설정이 필요합니다.")}</p>
        : session === undefined ? <p role="status">{ui("로그인 상태 확인 중…")}</p>
        : !session || settingPassword ? <ReviewLogin client={client} settingPassword={Boolean(session && settingPassword)}
          onPasswordSet={() => { history.replaceState(null, "", location.pathname); setSettingPassword(false); }} />
        : <ReviewAssignments key={session.user.id} client={client} userId={session.user.id} />}
    </main>
  </div>;
}

function ReviewLogin({ client, settingPassword, onPasswordSet }: {
  client: SupabaseClient; settingPassword: boolean; onPasswordSet: () => void;
}) {
  const ui = useUi();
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
        if (error) throw new Error(ui("비밀번호를 저장하지 못했습니다. 8자 이상인지 확인해 주세요."));
        onPasswordSet();
      } else if (reset) {
        if (!email) throw new Error(ui("이메일을 입력해 주세요."));
        const redirectTo = new URL(location.pathname, location.origin);
        redirectTo.searchParams.set("reviewInvite", "1");
        const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: redirectTo.href });
        if (error) throw new Error(ui("비밀번호 재설정 메일 요청에 실패했습니다."));
        setStatus(ui("비밀번호 재설정 메일을 확인해 주세요."));
      } else {
        const { error } = await client.auth.signInWithPassword({ email, password });
        if (error) throw new Error(ui("로그인하지 못했습니다. 이메일과 비밀번호를 확인해 주세요."));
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
    <h1>{settingPassword ? ui("검토 계정 비밀번호 설정") : ui("검토자 로그인")}</h1>
    {!settingPassword && <AuthField label={ui("이메일")} type="email" autoComplete="username" value={email}
      onChange={(event) => setEmail(event.target.value)} disabled={busy} required />}
    <AuthField label={ui("비밀번호")} type="password" autoComplete={settingPassword ? "new-password" : "current-password"}
      minLength={settingPassword ? 8 : undefined} value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} required />
    <button className="student-btn primary" disabled={busy}>{settingPassword ? ui("비밀번호 저장") : ui("로그인")}</button>
    {!settingPassword && <button type="button" className="student-btn" disabled={busy} onClick={() => void authenticate(true)}>{ui("비밀번호 재설정 메일 받기")}</button>}
    {status && <p role="status">{status}</p>}
  </form>;
}

function ChangePasswordCard({ client, onClose }: { client: SupabaseClient; onClose: () => void }) {
  const ui = useUi();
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
      setError(ui("새 비밀번호는 8자 이상으로 입력해 주세요."));
      return;
    }
    if (nextPassword !== confirmPassword) {
      setError(ui("비밀번호 확인이 일치하지 않습니다."));
      return;
    }
    setBusy(true);
    try {
      const { error: updateError } = await client.auth.updateUser({ password: nextPassword });
      if (updateError) {
        setError(ui("비밀번호를 변경하지 못했습니다. 다시 시도해 주세요."));
        return;
      }
      setNextPassword("");
      setConfirmPassword("");
      setStatus(ui("비밀번호가 변경되었습니다. 다음 로그인부터 새 비밀번호를 사용해 주세요."));
    } catch {
      setError(ui("비밀번호를 변경하지 못했습니다. 다시 시도해 주세요."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="test-review-card test-review-login" onSubmit={(event) => { void handleSubmit(event); }}>
      <h2>{ui("비밀번호 변경")}</h2>
      <label>{ui("새 비밀번호 (8자 이상)")}<input
          type="password"
          autoComplete="new-password"
          minLength={8}
          value={nextPassword}
          onChange={(event) => setNextPassword(event.target.value)}
          required
        />
      </label>
      <label>{ui("새 비밀번호 확인")}<input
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
        <button type="submit" className="student-btn primary" disabled={busy}>{ui("비밀번호 저장")}</button>
        <button type="button" className="student-btn" disabled={busy} onClick={onClose}>{ui("닫기")}</button>
      </div>
    </form>
  );
}

function buildReviewRows(data: WorkspaceData | undefined): ReviewRow[] {
  if (!data) return [];
  const itemsByKey = new Map(data.build.items.map((item) => [itemKey(item), item]));
  const assignmentsByKey = new Map<string, Assignment>();
  const submittedByKey = new Map<string, Assignment>();
  for (const assignment of data.assignments) {
    const key = itemKey(assignment);
    if (itemsByKey.get(key)?.version !== assignment.version) continue;
    if (assignment.verdict && assignment.id > (submittedByKey.get(key)?.id ?? 0)) {
      submittedByKey.set(key, assignment);
    }
    const existing = assignmentsByKey.get(key);
    if (!existing || (Boolean(existing.verdict) === Boolean(assignment.verdict)
      ? assignment.id > existing.id
      : !assignment.verdict)) {
      assignmentsByKey.set(key, assignment);
    }
  }

  const keys = data.canReviewAll ? itemsByKey.keys() : assignmentsByKey.keys();
  return Array.from(keys, (key, idx) => {
    const item = itemsByKey.get(key)!;
    const assignment = assignmentsByKey.get(key) ?? null;
    const collab = data.collaborative[key] ?? defaultCollab(item.problem_key, item.language);
    const myVerdict = submittedByKey.get(key)?.verdict ?? null;
    const lightState = computeLightState(collab);
    return {
      rowKey: key,
      batch: data.canReviewAll ? "전체 협업 검토" : assignment?.batch ?? "",
      problem_key: item.problem_key,
      language: item.language,
      version: item.version,
      title: (data.canReviewAll ? item.title || assignment?.title : assignment?.title || item.title) || item.problem_key,
      grade: (item.grade ?? "").trim(),
      category: (item.category ?? "").trim(),
      item,
      assignment,
      collab,
      lightState,
      priority: TRAFFIC_PRIORITY[lightState],
      myVerdict,
      canOpen: !assignment?.verdict && lightState !== "approved",
      orderIndex: idx,
    };
  });
}

function ReviewAssignments({ client, userId }: { client: SupabaseClient; userId: string }) {
  const ui = useUi();
  const [data, setData] = useState<WorkspaceData>();
  const [error, setError] = useState("");
  const [openError, setOpenError] = useState("");
  const [openingKey, setOpeningKey] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number>();
  const [readOnlyRow, setReadOnlyRow] = useState<ReviewRow | null>(null);
  const [logoutError, setLogoutError] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [statusFilter, setStatusFilter] = useState<FilterKey>("all");
  const refreshSequence = useRef(0);

  const refresh = useCallback(() => {
    const sequence = ++refreshSequence.current;
    setError("");
    return loadWorkspace(client, userId).then((next) => {
      if (sequence !== refreshSequence.current) return;
      setData((previous) => {
        if (next.workflowLoaded || previous?.build.build_id !== next.build.build_id) return next;
        return { ...next, collaborative: previous.collaborative };
      });
    }).catch((reason) => {
      if (sequence !== refreshSequence.current) return;
      if (reason instanceof WorkspaceAccessError) setData(undefined);
      setError(displayError(reason));
    });
  }, [client, userId]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (selectedId !== undefined || readOnlyRow) return;
    const refreshOnFocus = () => { void refresh(); };
    window.addEventListener("focus", refreshOnFocus);
    return () => window.removeEventListener("focus", refreshOnFocus);
  }, [refresh, selectedId, readOnlyRow]);

  const locale = language.useLocale();
  const [filterLanguage, setFilterLanguage] = useState<StudentLocale | "all">("all");
  const allRows = useMemo(() => buildReviewRows(data), [data]);
  const rows = useMemo(() => allRows.filter(row => filterLanguage === "all" || row.language === filterLanguage), [allRows, filterLanguage]);
  function counterpart(row: Assignment | ReviewRow) {
    const other = row.language === "ko" ? "uk" : "ko";
    return allRows.find(candidate => candidate.problem_key === row.problem_key &&
      candidate.language === other && candidate.item?.version === candidate.version)?.item;
  }
  const items = useMemo(() => new Map(data?.build.items.map((item) => [itemKey(item), item])), [data]);
  const currentAssignment = data?.assignments.find((assignment) => assignment.id === selectedId);
  const currentCollab = currentAssignment
    ? (data?.collaborative[itemKey(currentAssignment)] ?? defaultCollab(currentAssignment.problem_key, currentAssignment.language))
    : undefined;

  const pendingQueue = useMemo(
    () => rows.filter((row) => row.canOpen).sort(comparePendingQueue),
    [rows],
  );
  const resumeRow = pendingQueue[0];

  const counts = useMemo(() => {
    const result: Record<FilterKey, number> = {
      all: rows.length,
      blue: 0,
      none: 0,
      red: 0,
      yellow: 0,
      green: 0,
      approved: 0,
      my_done: 0,
    };
    for (const row of rows) {
      result[row.lightState] += 1;
      if (row.myVerdict) result.my_done += 1;
    }
    return result;
  }, [rows]);

  const filteredRows = useMemo(() => rows.filter((row) => {
    if (statusFilter === "all") return true;
    if (statusFilter === "my_done") return Boolean(row.myVerdict);
    return row.lightState === statusFilter;
  }), [rows, statusFilter]);

  const byBatch = useMemo(() => {
    const map = new Map<string, ReviewRow[]>();
    for (const row of filteredRows) {
      const list = map.get(row.batch) ?? [];
      list.push(row);
      map.set(row.batch, list);
    }
    return map;
  }, [filteredRows]);

  const openRow = useCallback(async (row: ReviewRow) => {
    setOpenError("");
    if (row.lightState === "approved" && !row.assignment) {
      setReadOnlyRow(row);
      setSelectedId(undefined);
      return;
    }
    setReadOnlyRow(null);
    if (row.assignment) {
      setSelectedId(row.assignment.id);
      return;
    }
    if (!data) return;
    setOpeningKey(row.rowKey);
    try {
      const { data: ensured, error: ensureError } = await client.rpc("review_ensure_assignment", {
        target_build_id: data.build.build_id,
        target_problem_key: row.problem_key,
        target_language: row.language,
      });
      if (ensureError || !ensured) {
        if (data.build.build_id === "supabase-live") {
          setReadOnlyRow(row);
          setSelectedId(undefined);
          return;
        }
        setOpenError(
          ensureError?.message === "review_build_mismatch"
            ? ui("최신 테스트 배포 등록을 확인한 뒤 다시 시도해 주세요.")
            : ui("문항을 열지 못했습니다. 다시 시도해 주세요."),
        );
        return;
      }
      const ensuredAssignment = ensured as Assignment;
      setData((previous) => {
        if (!previous) return previous;
        const exists = previous.assignments.some((a) => a.id === ensuredAssignment.id);
        return {
          ...previous,
          assignments: exists
            ? previous.assignments.map((a) => (a.id === ensuredAssignment.id ? ensuredAssignment : a))
            : [...previous.assignments, ensuredAssignment],
        };
      });
      setSelectedId(ensuredAssignment.id);
    } catch {
      if (data.build.build_id === "supabase-live") {
        setReadOnlyRow(row);
        setSelectedId(undefined);
        return;
      }
      setOpenError(ui("문항을 열지 못했습니다. 다시 시도해 주세요."));
    } finally {
      setOpeningKey(null);
    }
  }, [client, data]);

  function complete(assignment: Assignment, verdict: Verdict) {
    const completedKey = itemKey(assignment);
    const prevVerdict = assignment.verdict;
    const wasAlreadyCompleted = Boolean(prevVerdict);
    const remaining = pendingQueue.filter((row) => itemKey(row) !== completedKey);
    const nextRow = remaining[0];

    setData((previous) => {
      if (!previous) return previous;
      const prevCollab = previous.collaborative[completedKey] ?? defaultCollab(assignment.problem_key, assignment.language);
      const nextCollab: CollaborativeStatus = {
        ...prevCollab,
        fail_count: Math.max(0, prevCollab.fail_count - (prevVerdict === "fail" ? 1 : 0)) + (verdict === "fail" ? 1 : 0),
        improve_count: Math.max(0, prevCollab.improve_count - (prevVerdict === "improve" ? 1 : 0)) + (verdict === "improve" ? 1 : 0),
        pass_count: Math.max(0, prevCollab.pass_count - (prevVerdict === "pass" ? 1 : 0)) + (verdict === "pass" ? 1 : 0),
        workflow_status:
          prevCollab.workflow_status === "fixed_pending_deploy"
            ? (verdict === "pass" ? "approved" : "open")
            : prevCollab.workflow_status,
      };
      return {
        ...previous,
        assignments: previous.assignments.map((row) =>
          row.id === assignment.id ? { ...row, verdict, draft_verdict: verdict } : row),
        collaborative: {
          ...previous.collaborative,
          [completedKey]: nextCollab,
        },
      };
    });

    if (wasAlreadyCompleted || !nextRow) {
      setSelectedId(undefined);
      if (wasAlreadyCompleted) void refresh();
      return;
    }
    if (nextRow.assignment) {
      setSelectedId(nextRow.assignment.id);
    } else {
      setSelectedId(undefined);
      void openRow(nextRow);
    }
  }

  if (data && readOnlyRow) {
    const syntheticAssignment: Assignment = {
      id: 0,
      batch: readOnlyRow.batch,
      problem_key: readOnlyRow.problem_key,
      language: readOnlyRow.language,
      version: readOnlyRow.version,
      title: readOnlyRow.title,
      original_review_id: null,
      opened_at: null,
      draft_version: 0,
      draft_verdict: null,
      draft_note: "",
      verdict: null,
    };
    return <ReviewProblem key={`ro:${readOnlyRow.rowKey}`} client={client} userId={userId} assignment={syntheticAssignment} counterpart={counterpart(readOnlyRow)}
      item={readOnlyRow.item} collab={readOnlyRow.collab} buildId={data.build.build_id} readOnly
      onBack={() => { setReadOnlyRow(null); void refresh(); }}
      onComplete={() => { setReadOnlyRow(null); }} />;
  }

  if (data && currentAssignment) {
    const item = items.get(itemKey(currentAssignment));
    const isApproved = currentCollab?.workflow_status === "approved";
    return <ReviewProblem key={currentAssignment.id} client={client} userId={userId} assignment={currentAssignment} item={item} counterpart={counterpart(currentAssignment)}
      collab={currentCollab} buildId={data.build.build_id} readOnly={isApproved}
      onBack={() => { setSelectedId(undefined); void refresh(); }}
      onComplete={(verdict) => complete(currentAssignment, verdict)} />;
  }

  const workflowKnown = Boolean(data?.build.items.every(item => data.collaborative[itemKey(item)]));
  const reviewedByTeamCount = workflowKnown ? rows.length - counts.none : "–";

  return <>
    <div className="test-review-heading">
      <div>
        <div className="test-review-title-row">
          <h1>{data?.canReviewAll ? ui("협업 검토") : ui("내 검토")}</h1>
          {data?.canReviewAll && <span className="test-review-access-pill">{ui("전체 문항 권한")}</span>}
        </div>
        {data && (
          <p>
            {data.name}{locale === "uk" ? ` · Усього ${rows.length} · Команда ${reviewedByTeamCount} · Мої ${counts.my_done} · Виправлено ${counts.blue}` : <>{ui(" · 전체 ")}{rows.length}{ui("문항 중 팀 진행 ")}{reviewedByTeamCount}{ui("문항 · 내 완료 ")}{counts.my_done}{ui("문항")}{counts.blue > 0 ? ` · 수정 확인 대기 ${counts.blue}문항` : ""}</>}
          </p>
        )}
      </div>
      <div className="test-review-actions">
        <button type="button" className="student-btn" onClick={() => setChangingPassword((open) => !open)}>
          {changingPassword ? ui("비밀번호 변경 닫기") : ui("비밀번호 변경")}
        </button>
        <button type="button" className="student-btn" onClick={() => void client.auth.signOut().then(({ error }) => {
          if (error) setLogoutError(ui("로그아웃하지 못했습니다. 다시 시도해 주세요."));
        })}>{ui("로그아웃")}</button>
      </div>
    </div>
    {changingPassword && <ChangePasswordCard client={client} onClose={() => setChangingPassword(false)} />}
    {logoutError && <p role="alert">{logoutError}</p>}
    {openError && <p role="alert">{openError}</p>}
    {(error || data?.workflowLoaded === false) && <p role="alert">
      {ui(error || "수정 완료와 최종 확정 상태를 확인하지 못했습니다.")}
      {data && error ? ui(" 마지막으로 불러온 문항을 표시합니다.") : ""}
      {" "}<button type="button" className="student-btn" onClick={() => void refresh()}>{ui("다시 불러오기")}</button>
    </p>}
    {!data ? (!error && <p role="status">{ui("내 검토 불러오는 중…")}</p>) : <>
        <div className="test-review-toolbar">
          <div className="test-review-toolbar-left">
            <LanguageSelect all locale={locale} value={filterLanguage} onChange={setFilterLanguage} />
            {resumeRow && (
              <button
                type="button"
                className="student-btn primary"
                disabled={openingKey !== null}
                onClick={() => void openRow(resumeRow)}
              >{ui("이어서 검토")}</button>
            )}
            <span className="test-review-priority-hint">{ui("우선순위: 파랑(수정확인) → 회색(미진행) → 빨강·노랑·초록(추가검토)")}</span>
          </div>
          {rows.length > 0 && (
            <div className="test-review-filter-chips" role="group" aria-label={ui("문항 상태 필터")}>
              <button type="button" className={`test-review-chip${statusFilter === "all" ? " is-active" : ""}`} onClick={() => setStatusFilter("all")}>{ui("전체 (")}{counts.all})
              </button>
              <button type="button" className={`test-review-chip${statusFilter === "blue" ? " is-active" : ""}`} aria-pressed={statusFilter === "blue"} onClick={() => setStatusFilter("blue")}>
                <i className="test-review-traffic-dot is-blue" aria-hidden="true" />{ui("수정 완료 (")}{workflowKnown ? counts.blue : "–"})
              </button>
              <button type="button" className={`test-review-chip${statusFilter === "none" ? " is-active" : ""}`} onClick={() => setStatusFilter("none")}>
                <i className="test-review-traffic-dot is-none" aria-hidden="true" />{ui("미진행 (")}{workflowKnown ? counts.none : "–"})
              </button>
              <button type="button" className={`test-review-chip${statusFilter === "red" ? " is-active" : ""}`} onClick={() => setStatusFilter("red")}>
                <i className="test-review-traffic-dot is-red" aria-hidden="true" />{ui("불량 (")}{workflowKnown ? counts.red : "–"})
              </button>
              <button type="button" className={`test-review-chip${statusFilter === "yellow" ? " is-active" : ""}`} onClick={() => setStatusFilter("yellow")}>
                <i className="test-review-traffic-dot is-yellow" aria-hidden="true" />{ui("개선 (")}{workflowKnown ? counts.yellow : "–"})
              </button>
              <button type="button" className={`test-review-chip${statusFilter === "green" ? " is-active" : ""}`} onClick={() => setStatusFilter("green")}>
                <i className="test-review-traffic-dot is-green" aria-hidden="true" />{ui("합격 (")}{workflowKnown ? counts.green : "–"})
              </button>
              <button type="button" className={`test-review-chip${statusFilter === "approved" ? " is-active" : ""}`} aria-pressed={statusFilter === "approved"} onClick={() => setStatusFilter("approved")}>
                <i className="test-review-traffic-dot is-approved" aria-hidden="true" />{ui("최종 확정 (")}{workflowKnown ? counts.approved : "–"})
              </button>
              <button type="button" className={`test-review-chip${statusFilter === "my_done" ? " is-active" : ""}`} onClick={() => setStatusFilter("my_done")}>{ui("내 완료 (")}{counts.my_done})
              </button>
            </div>
          )}
        </div>
        {!rows.length && <p>{ui("배정된 문항이 없습니다.")}</p>}
        {rows.length > 0 && !filteredRows.length && <p>{ui("선택한 조건에 맞는 문항이 없습니다.")}</p>}
        {[...byBatch].map(([batch, batchRows]) => {
          const byGrade = new Map<string, Map<string, ReviewRow[]>>();
          for (const row of batchRows) {
            const catMap = byGrade.get(row.grade) ?? new Map<string, ReviewRow[]>();
            const list = catMap.get(row.category) ?? [];
            list.push(row);
            catMap.set(row.category, list);
            byGrade.set(row.grade, catMap);
          }
          const sortedGrades = [...byGrade.entries()].sort(([a], [b]) => compareGradeKeys(a, b));
          const batchApprovedOrReviewed = batchRows.filter((row) => row.lightState !== "none").length;
          const batchBlue = batchRows.filter((row) => row.lightState === "blue").length;
          const firstPriorityGrade =
            sortedGrades.find(([, cats]) => [...cats.values()].some((list) => list.some((r) => r.lightState === "blue" && r.canOpen)))?.[0]
            ?? sortedGrades.find(([, cats]) => [...cats.values()].some((list) => list.some((r) => r.lightState === "none" && r.canOpen)))?.[0]
            ?? sortedGrades.find(([, cats]) => [...cats.values()].some((list) => list.some((r) => r.canOpen)))?.[0]
            ?? sortedGrades[0]?.[0];

          return (
            <section key={batch} className="test-review-card test-review-batch">
              <div className="test-review-batch-head">
                <h2>{ui(batch)}</h2>
                <div className="test-review-batch-pills">
                  {batchBlue > 0 && <span className="test-review-priority-pill is-blue">{ui("수정 확인 ")}{batchBlue}</span>}
                  <span className="test-review-progress-pill">{batchApprovedOrReviewed} / {batchRows.length}{ui(" 진행")}</span>
                </div>
              </div>
              <div className="test-review-tree">
                {sortedGrades.map(([gradeKey, catMap]) => {
                  const gradeRows = [...catMap.values()].flat();
                  const gradeBlue = gradeRows.filter((row) => row.lightState === "blue").length;
                  const gradeGray = gradeRows.filter((row) => row.lightState === "none").length;
                  const sortedCats = [...catMap.entries()].sort(([a], [b]) => a.localeCompare(b, "ko"));
                  const firstPriorityCat =
                    sortedCats.find(([, list]) => list.some((r) => r.lightState === "blue" && r.canOpen))?.[0]
                    ?? sortedCats.find(([, list]) => list.some((r) => r.lightState === "none" && r.canOpen))?.[0]
                    ?? sortedCats.find(([, list]) => list.some((r) => r.canOpen))?.[0]
                    ?? sortedCats[0]?.[0];
                  const openGradeByDefault = sortedGrades.length === 1 || gradeKey === firstPriorityGrade;

                  return (
                    <details key={gradeKey || "__none__"} className="test-review-grade-node" open={openGradeByDefault}>
                      <summary className="test-review-grade-summary">
                        <span className="test-review-node-title">{locale === "uk" ? ui(formatGradeLabel(gradeKey)).replace("학년", " клас") : formatGradeLabel(gradeKey)}</span>
                        <span className="test-review-node-meta">
                          {gradeBlue > 0 && <span className="test-review-mini-badge is-blue">{ui("수정확인 ")}{gradeBlue}</span>}
                          {gradeGray > 0 && <span className="test-review-mini-badge is-gray">{ui("미진행 ")}{gradeGray}</span>}
                          <span>{sortedCats.length}{ui("단원 · ")}{gradeRows.length - gradeGray}/{gradeRows.length}</span>
                        </span>
                      </summary>
                      <div className="test-review-cat-list">
                        {sortedCats.map(([catKey, rawCatRows]) => {
                          const catRows = [...rawCatRows].sort(compareReviewRows);
                          const catBlue = catRows.filter((row) => row.lightState === "blue").length;
                          const catGray = catRows.filter((row) => row.lightState === "none").length;
                          const openCatByDefault = sortedCats.length === 1 || (openGradeByDefault && catKey === firstPriorityCat);

                          return (
                            <details key={catKey || "__none__"} className="test-review-cat-node" open={openCatByDefault}>
                              <summary className="test-review-cat-summary">
                                <span className="test-review-node-title">{unitTitle(ui(formatCategoryLabel(catKey)), locale)}</span>
                                <span className="test-review-node-meta">
                                  {catBlue > 0 && <span className="test-review-mini-badge is-blue">{ui("수정확인 ")}{catBlue}</span>}
                                  {catGray > 0 && <span className="test-review-mini-badge is-gray">{ui("미진행 ")}{catGray}</span>}
                                  <span>{catRows.length - catGray}/{catRows.length}</span>
                                </span>
                              </summary>
                              <ul className="test-review-list">
                                {catRows.map((row) => {
                                  const { fail_count, improve_count, pass_count } = row.collab;
                                  const totalVotes = fail_count + improve_count + pass_count;
                                  const voteParts: string[] = [];
                                  if (fail_count > 0) voteParts.push(`${ui("불량")} ${fail_count}`);
                                  if (improve_count > 0) voteParts.push(`${ui("개선 필요")} ${improve_count}`);
                                  if (pass_count > 0) voteParts.push(`${ui("합격")} ${pass_count}`);
                                  const isOpening = openingKey === row.rowKey;

                                  return (
                                    <li key={row.rowKey} className={`test-review-item is-state-${row.lightState}`}>
                                      <div className="test-review-item-main">
                                        <span
                                          className={`test-review-traffic-dot is-${row.lightState}`}
                                          aria-label={ui(TRAFFIC_LABELS[row.lightState])}
                                          title={ui(TRAFFIC_LABELS[row.lightState])}
                                        />
                                        <div className="test-review-item-text">
                                          <span className="test-review-item-title">{row.title}</span>
                                          {row.language === "uk" && /[가-힣]/.test(row.title) &&
                                            <small>{locale === "ko" ? "제목 번역 확인 필요" : "Перевірте переклад назви"}</small>}
                                          <small>
                                            <code className="test-review-problem-key">{row.problem_key}</code> · {row.language.toUpperCase()} · {ui(TRAFFIC_LABELS[row.lightState])}
                                            {totalVotes > 0 ? ` (${voteParts.join(" · ")})` : ""}
                                            {row.myVerdict && ` · ${locale === "ko" ? "내 판정" : "Моя оцінка"} · ${ui(verdicts[row.myVerdict])}`}
                                            {row.assignment?.original_review_id && !row.assignment.verdict ? ui(" · 재검토 대기") : ""}
                                          </small>
                                        </div>
                                      </div>
                                      {row.canOpen ? (
                                        <button
                                          type="button"
                                          className={`student-btn${row.lightState === "blue" ? " primary" : ""}`}
                                          disabled={openingKey !== null}
                                          onClick={() => void openRow(row)}
                                          aria-label={`${row.title} ${ui("열기")}`}
                                        >
                                          {isOpening ? ui("여는 중…") : row.lightState === "blue" ? ui("수정 확인") : ui("열기")}
                                        </button>
                                      ) : row.lightState === "approved" ? (
                                        <span className="test-review-item-actions">
                                          <span className="test-review-status-pill is-approved">{ui("확정됨")}</span>
                                          <button
                                            type="button"
                                            className="student-btn"
                                            disabled={openingKey !== null}
                                            onClick={() => void openRow(row)}
                                            aria-label={`${row.title} 보기`}
                                          >{ui("보기")}</button>
                                        </span>
                                      ) : (
                                        <span className="test-review-item-actions">
                                          <span className="test-review-status-pill">{ui("완료")}</span>
                                          <button
                                            type="button"
                                            className="student-btn"
                                            disabled={openingKey !== null}
                                            onClick={() => void openRow(row)}
                                            aria-label={`${row.title} ${ui("수정")}`}
                                          >{ui("수정")}</button>
                                        </span>
                                      )}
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

interface LocalDraftBackup {
  draft_version: number;
  verdict: Verdict | null;
  note: string;
}

function localDraftKey(assignmentId: number): string {
  return `onswim-review-draft:${assignmentId}`;
}

function readLocalDraft(assignmentId: number, expectedVersion: number): LocalDraftBackup | null {
  try {
    const raw = window.localStorage.getItem(localDraftKey(assignmentId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalDraftBackup>;
    if (parsed.draft_version !== expectedVersion || typeof parsed.note !== "string") return null;
    const v = parsed.verdict;
    const validVerdict = v === null || v === "fail" || v === "improve" || v === "pass" ? v : null;
    return { draft_version: expectedVersion, verdict: validVerdict, note: parsed.note };
  } catch {
    return null;
  }
}

function writeLocalDraft(assignmentId: number, draft: LocalDraftBackup): void {
  try {
    window.localStorage.setItem(localDraftKey(assignmentId), JSON.stringify(draft));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

function clearLocalDraft(assignmentId: number): void {
  try {
    window.localStorage.removeItem(localDraftKey(assignmentId));
  } catch {
    // Ignore storage errors.
  }
}

function ReviewProblem({ client, userId, assignment, item, counterpart, collab, buildId, readOnly = false, onBack, onComplete }: {
  client: SupabaseClient; userId: string; assignment: Assignment; item?: BuildItem; counterpart?: BuildItem; collab?: CollaborativeStatus; buildId: string;
  readOnly?: boolean; onBack: () => void; onComplete: (verdict: Verdict) => void;
}) {
  const ui = useUi();
  const locale = language.useLocale();
  const initialVerdict = assignment.draft_verdict ?? assignment.verdict;
  const restoredDraft = useMemo(() => {
    if (readOnly || assignment.id <= 0) return null;
    const saved = readLocalDraft(assignment.id, assignment.draft_version);
    if (!saved) return null;
    if (saved.verdict === initialVerdict && saved.note === assignment.draft_note) return null;
    return saved;
  }, [assignment.id, assignment.draft_version, initialVerdict, assignment.draft_note, readOnly]);
  const [verdict, setVerdict] = useState<Verdict | null>(() => restoredDraft ? restoredDraft.verdict : initialVerdict);
  const [note, setNote] = useState(() => restoredDraft ? restoredDraft.note : assignment.draft_note);
  const [issueTags, setIssueTags] = useState<IssueTagId[]>(() => {
    const raw = assignment.draft_issue_tags?.length ? assignment.draft_issue_tags : (assignment.issue_tags ?? []);
    return raw.filter((tag): tag is IssueTagId => ISSUE_TAG_OPTIONS.some((opt) => opt.id === tag));
  });
  const [rubricScores, setRubricScores] = useState<RubricScores>(() => (
    assignment.draft_rubric_scores ?? assignment.rubric_scores ?? {}
  ));
  const [previousContext, setPreviousContext] = useState<PreviousReviewContext | null>(null);
  const humanScore = useMemo(() => computeHumanScore(rubricScores), [rubricScores]);
  const [problemState, setProblemState] = useState<"loading" | "loaded" | "error" | "mismatch" | "access">("loading");
  const [dirty, setDirty] = useState(() => Boolean(restoredDraft));
  const [submitting, setSubmitting] = useState(false);
  const [draftSaving, setDraftSaving] = useState(false);
  const [status, setStatus] = useState(() => restoredDraft ? ui("브라우저에 백업된 작성 내용을 불러왔습니다.") : "");
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [showAnswerGuide, setShowAnswerGuide] = useState(true);
  const [answerGuide, setAnswerGuide] = useState<ReviewAnswerGuide>({ entries: [], orderInsensitive: false });
  const [screenshots, setScreenshots] = useState<ReviewScreenshotRecord[]>([]);
  const [capturing, setCapturing] = useState(false);
  const [deletingScreenshotId, setDeletingScreenshotId] = useState<number | null>(null);
  const [screenshotError, setScreenshotError] = useState("");
  const [lightboxShot, setLightboxShot] = useState<ReviewScreenshotRecord | null>(null);
  const problemStageRef = useRef<HTMLDivElement | null>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const version = useRef(assignment.draft_version);
  const inFlightSave = useRef<Promise<boolean> | null>(null);
  const editSeq = useRef(0);
  const conflictRef = useRef(false);
  const verdictRef = useRef(verdict);
  const noteRef = useRef(note);
  const issueTagsRef = useRef(issueTags);
  const rubricScoresRef = useRef(rubricScores);
  const autoFilledPassRef = useRef(false);
  verdictRef.current = verdict;
  noteRef.current = note;
  issueTagsRef.current = issueTags;
  rubricScoresRef.current = rubricScores;
  const mounted = useRef(false);
  const loaded = useRef<StudentProblemContent | undefined>(undefined);
  const api = useMemo(() => new StaticStudentApiClient({ key: assignment.problem_key, language: assignment.language,
    version: assignment.version, buildId, onLoad: (state) => {
      setProblemState(state);
      if (state !== "loaded") setAnswerGuide({ entries: [], orderInsensitive: false });
    },
    getAccessToken: import.meta.env.VITE_REVIEW_PROTECTED_DETAILS === "true" ? async () => {
      const { data } = await client.auth.getSession();
      return data.session?.access_token ?? null;
    } : undefined,
    onAnswerLoaded: ({ answer, content }) => { loaded.current = content; setAnswerGuide(buildReviewAnswerGuide(answer, content)); } }),
    [assignment.problem_key, assignment.language, assignment.version, buildId, client]);
  const available = item?.version === assignment.version && problemState !== "mismatch";
  const isRevising = Boolean(assignment.verdict && !readOnly);
  const canSubmit = Boolean(!readOnly && available && verdict && (verdict === "pass" || note.trim())
    && (problemState === "loaded" || (problemState === "error" && verdict === "fail")));
  const isBlueFixCheck = collab?.workflow_status === "fixed_pending_deploy";
  const lightState = collab ? computeLightState(collab) : "none";

  useEffect(() => {
    let active = true;
    mounted.current = true;
    if (!readOnly && assignment.id > 0) {
      void client.rpc("review_open", { assignment_id: assignment.id });
    }
    if (assignment.id > 0) {
      void listAssignmentScreenshots(client, assignment.id).then((rows) => {
        for (const { previewUrl } of rows) {
          if (!previewUrl?.startsWith("blob:")) continue;
          if (active) objectUrlsRef.current.push(previewUrl);
          else URL.revokeObjectURL(previewUrl);
        }
        if (active) setScreenshots(rows);
      });
      if (assignment.original_review_id) {
        void Promise.resolve(client.rpc("review_previous_context", { assignment_id: assignment.id }))
          .then((res) => {
            if (!active || !res || res.error || !Array.isArray(res.data) || res.data.length === 0) return;
            setPreviousContext(res.data[0] as PreviousReviewContext);
          })
          .catch(() => { /* Optional when migration is not applied yet. */ });
      }
    }
    return () => {
      active = false;
      mounted.current = false;
      for (const url of objectUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      objectUrlsRef.current = [];
    };
  }, [client, assignment.id, readOnly]);

  const handleCaptureScreenshot = useCallback(async () => {
    if (readOnly || capturing || submitting || conflict) return;
    if (screenshots.length >= MAX_REVIEW_SCREENSHOTS) {
      setScreenshotError(`스크린샷은 문항당 최대 ${MAX_REVIEW_SCREENSHOTS}장까지 첨부할 수 있습니다.`);
      return;
    }
    const target = problemStageRef.current?.querySelector<HTMLElement>(".modu-student-problem-view");
    if (!target) {
      setScreenshotError(ui("문제 화면이 아직 준비되지 않았습니다. 잠시 후 다시 시도해 주세요."));
      return;
    }
    setCapturing(true);
    setScreenshotError("");
    try {
      const captured = await captureProblemViewScreenshot(target);
      const saved = await uploadReviewScreenshot(client, userId, assignment.id, captured);
      void captureAndSaveRenderSnapshot(client, assignment.id, target, "manual", {
        problem_key: assignment.problem_key,
        language: assignment.language,
        version: assignment.version,
      });
      if (saved.previewUrl?.startsWith("blob:")) {
        objectUrlsRef.current.push(saved.previewUrl);
      }
      if (mounted.current) {
        setScreenshots((prev) => [...prev, saved]);
        setStatus(`스크린샷 저장 완료 (${layoutTypeLabel(saved.layout_type)} · ${saved.container_width}px)`);
      }
    } catch (reason) {
      if (mounted.current) {
        setScreenshotError(reason instanceof Error ? reason.message : ui("스크린샷을 저장하지 못했습니다."));
      }
    } finally {
      if (mounted.current) setCapturing(false);
    }
  }, [assignment.id, assignment.language, assignment.problem_key, assignment.version, capturing, client, conflict, readOnly, screenshots.length, submitting, userId]);

  const handleDeleteScreenshot = useCallback(async (shot: ReviewScreenshotRecord) => {
    if (readOnly || deletingScreenshotId !== null || submitting || conflict) return;
    const shotId = shot.id;
    setDeletingScreenshotId(shotId);
    setScreenshotError("");
    try {
      await deleteReviewScreenshot(client, shot);
      if (mounted.current) {
        setScreenshots((prev) => prev.filter((item) => item.id !== shotId));
        setLightboxShot((current) => (current?.id === shotId ? null : current));
      }
    } catch (reason) {
      if (mounted.current) {
        setScreenshotError(reason instanceof Error ? reason.message : ui("스크린샷을 삭제하지 못했습니다."));
      }
    } finally {
      if (mounted.current) setDeletingScreenshotId(null);
    }
  }, [client, conflict, deletingScreenshotId, readOnly, submitting]);

  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);

  const [advancePending, setAdvancePending] = useState(false);
  useEffect(() => {
    if (!advancePending) return;
    const timer = window.setTimeout(() => {
      if (verdictRef.current) onComplete(verdictRef.current);
      setAdvancePending(false);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [advancePending, onComplete]);

  const runSave = useCallback(async (submit: boolean): Promise<boolean> => {
    if (readOnly || conflictRef.current) return false;
    if (submit && !canSubmit) return false;
    if (submit) {
      if (submitting) return false;
      setSubmitting(true);
      setError("");
      setStatus(ui("저장 중…"));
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
      setStatus(ui("임시저장 중…"));
    }

    const startSeq = editSeq.current;
    const currentVerdict = verdictRef.current;
    const currentNote = noteRef.current;
    const currentTags = issueTagsRef.current;
    const currentRubric = rubricScoresRef.current;
    const currentHumanScore = computeHumanScore(currentRubric);
    const hasStructuredScore = currentTags.length > 0 || currentHumanScore !== null;
    const task = (async () => {
      try {
        const payload: Record<string, unknown> = {
          assignment_id: assignment.id, expected_version: version.current, selected_verdict: currentVerdict,
          review_note: currentNote, submitted_build: submit ? buildId : null,
        };
        if (hasStructuredScore) {
          payload.p_issue_tags = currentTags;
          payload.p_rubric_scores = currentHumanScore !== null ? currentRubric : null;
          payload.p_human_score = currentHumanScore;
          payload.p_viewport_width = typeof window !== "undefined" ? Math.round(window.innerWidth) : null;
        }
        const { data, error } = await client.rpc("review_save", payload);
        if (!mounted.current) return false;
        if (error) {
          const changed = ["review_draft_changed", "review_already_submitted", "review_already_approved"].includes(error.message);
          conflictRef.current = changed;
          setConflict(changed);
          setError(
            error.message === "review_already_approved"
              ? ui("최종 확정된 문항이라 수정할 수 없습니다.")
              : changed
                ? ui("다른 기기에서 기록이 변경되었습니다. 현재 메모를 복사한 뒤 목록에서 다시 열어 주세요.")
                : error.message === "review_build_mismatch"
                  ? ui("테스트 배포 등록을 확인한 뒤 다시 시도해 주세요.")
                  : ui("저장을 확인하지 못했습니다. 다시 시도해 주세요."),
          );
          setStatus("");
          return false;
        }
        version.current = data;
        if (submit) {
          const stageTarget = problemStageRef.current?.querySelector<HTMLElement>(".modu-student-problem-view");
          if (stageTarget) {
            void captureAndSaveRenderSnapshot(
              client,
              assignment.id,
              stageTarget,
              isBlueFixCheck ? "after" : "before",
              {
                problem_key: assignment.problem_key,
                language: assignment.language,
                version: assignment.version,
              },
            );
          }
        }
        if (editSeq.current === startSeq) {
          setDirty(false);
          clearLocalDraft(assignment.id);
        }
        setStatus(submit ? (isBlueFixCheck && currentVerdict === "pass" ? ui("수정 확인 및 최종 확정 완료") : ui("검토 저장 완료")) : ui("임시저장 완료"));
        return true;
      } catch {
        if (mounted.current) { setError(ui("저장을 확인하지 못했습니다. 다시 시도해 주세요.")); setStatus(""); }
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
  }, [assignment.id, assignment.language, assignment.problem_key, assignment.version, buildId, canSubmit, client, isBlueFixCheck, readOnly, submitting]);

  const updateDraft = useCallback((nextVerdict: Verdict | null, nextNote: string) => {
    editSeq.current += 1;
    setVerdict(nextVerdict);
    setNote(nextNote);
    setDirty(true);
    setError("");
    setStatus("");
    writeLocalDraft(assignment.id, {
      draft_version: version.current,
      verdict: nextVerdict,
      note: nextNote,
    });
  }, [assignment.id]);

  async function back() {
    if (readOnly) {
      onBack();
      return;
    }
    if (inFlightSave.current) await inFlightSave.current;
    if (!dirty || conflictRef.current || await runSave(false)) onBack();
  }

  const [copiedKey, setCopiedKey] = useState(false);

  async function copyProblemKey() {
    try {
      await navigator.clipboard.writeText(assignment.problem_key);
      setCopiedKey(true);
      window.setTimeout(() => setCopiedKey(false), 1800);
    } catch {
      // Clipboard API may be unavailable in non-secure contexts.
    }
  }

  return <>
    <div className="test-review-heading">
      <div>
        <div className="test-review-title-row">
          <span
            className={`test-review-traffic-dot is-${lightState}`}
            aria-label={ui(TRAFFIC_LABELS[lightState])}
            title={ui(TRAFFIC_LABELS[lightState])}
          />
          <h1>{assignment.title}</h1>
        </div>
        <p className="test-review-submeta">
          <button
            type="button"
            className="test-review-key-chip"
            title={ui("클릭하여 문항 파일명 복사")}
            onClick={() => void copyProblemKey()}
          >
            <code>{assignment.problem_key}</code>
            <span>{copiedKey ? ui("복사됨") : ui("복사")}</span>
          </button>
          <span>{assignment.batch}{assignment.original_review_id ? ui(" · 재검토") : ""} · {ui(TRAFFIC_LABELS[lightState])}</span>
        </p>
      </div>
      <div className="test-review-actions">
        <button
          type="button"
          className="student-btn"
          aria-pressed={showAnswerGuide}
          onClick={() => setShowAnswerGuide((open) => !open)}
        >
          {showAnswerGuide ? ui("정답 숨기기") : ui("정답 보기")}
        </button>
        <button type="button" className="student-btn" disabled={submitting} onClick={() => void back()}>{ui("검토 목록")}</button>
      </div>
    </div>
    {readOnly && (
      <section className="test-review-card test-review-approved-banner" aria-label={ui("최종 확정 읽기 전용 안내")}>
        <strong>{ui("최종 확정 완료 (읽기 전용)")}</strong>
        <p>{ui("최종 확정된 문항입니다. 문제와 기존 검토 기록을 확인할 수 있으며 수정은 할 수 없습니다.")}</p>
      </section>
    )}
    {isBlueFixCheck && (
      <section className="test-review-card test-review-fix-banner" aria-label={ui("수정 완료 확인 안내")}>
        <strong>{ui("파란색 · 수정 완료 확인 대상")}</strong>
        <p>{ui("에디터에서 수정이 완료된 문항입니다. 문제를 확인한 뒤 ")}<strong>{ui("합격")}</strong>{ui("을 저장하면 문항이 ")}<strong>{ui("최종 확정")}</strong>{ui("됩니다. 추가 수정이 필요하면 불량 또는 개선 필요로 저장해 주세요.")}</p>
        {collab?.workflow_note && <small>{ui("수정 메모: ")}{collab.workflow_note}</small>}
      </section>
    )}
    {previousContext && (
      <details className="test-review-card test-review-previous-card" open>
        <summary className="test-review-previous-summary">
          <strong>{ui("이전 검토 기록 (수정 전)")}</strong>
          <span className="test-review-score-pill">
            {previousContext.verdict ? ui(verdicts[previousContext.verdict]) : ui("판정 없음")}
            {previousContext.human_score !== null ? ` · ${previousContext.human_score}점` : ""}
            {previousContext.human_score !== null && humanScore !== null
              ? ` → 현재 ${humanScore}점 (${humanScore - previousContext.human_score >= 0 ? "+" : ""}${humanScore - previousContext.human_score})`
              : ""}
          </span>
        </summary>
        <div className="test-review-previous-body">
          {previousContext.issue_tags && previousContext.issue_tags.length > 0 && (
            <div className="test-review-tag-chips" aria-label={ui("이전 결함 태그")}>
              {previousContext.issue_tags.map((tag) => {
                const opt = ISSUE_TAG_OPTIONS.find((item) => item.id === tag);
                return <span key={tag} className="test-review-tag-badge">{ui(opt ? opt.label : tag)}</span>;
              })}
            </div>
          )}
          {previousContext.note && <p className="test-review-previous-note">{previousContext.note}</p>}
        </div>
      </details>
    )}
    {counterpart && available && problemState === "loaded" && <LanguageComparison locale={locale}
      comparisonKey={`review.${userId}.${assignment.problem_key}`}
      load={async () => {
        const otherApi = new StaticStudentApiClient({
          key: counterpart.problem_key, language: counterpart.language, version: counterpart.version, buildId,
          onLoad: () => {},
          getAccessToken: import.meta.env.VITE_REVIEW_PROTECTED_DETAILS === "true"
            ? async () => (await client.auth.getSession()).data.session?.access_token ?? null : undefined,
        });
        const current = loaded.current;
        if (!current) throw new Error("Missing current item");
        const other = await otherApi.getStudentProblem(counterpart.static_id);
        return assignment.language === "ko" ? [{...current, revision: assignment.version}, other]
          : [{...other, revision: counterpart.version}, current];
      }} />}
    {!counterpart && <small>{locale === "ko" ? "비교 가능한 번역 쌍 없음" : "Немає доступної пари для порівняння"}</small>}
    {item && item.version === assignment.version && (
      <div ref={problemStageRef} className="test-review-problem-stage">
        <PracticeLearningScreen api={api} review
          locale={locale} problemLanguage={assignment.language === "uk" ? "uk" : "ko"} onBack={() => void back()}
          initialContext={{ problemId: item.static_id, list: [], index: 0, page: 1, totalCount: 1, scope: "public",
            classroomId: null, grade: null, category: null, goalDone: 0, goalTarget: 0 }} />
      </div>
    )}
    {!available && <p role="alert">{ui("배정과 테스트 화면의 버전이 다릅니다. 목록을 새로 불러오거나 관리자에게 문의해 주세요.")}</p>}
    {problemState === "access" && <p role="alert">{ui("이 문항의 검토 권한을 확인하지 못했습니다. 로그인 상태와 문항 배정을 확인해 주세요.")}</p>}
    {showAnswerGuide && answerGuide.entries.length > 0 && (
      <section className="test-review-card test-review-answer-guide" aria-label={ui("검토용 정답 가이드")}>
        <div className="test-review-batch-head">
          <h2>{ui("정답 가이드")}</h2>
          {answerGuide.orderInsensitive && <span className="test-review-progress-pill">{ui("순서 무관")}</span>}
        </div>
        <ul className="test-review-answer-list">
          {answerGuide.entries.map((entry, idx) => (
            <li key={`${entry.label}-${idx}`}>
              <span className="test-review-answer-label">{entry.label}</span>
              <strong className="test-review-answer-value">
                <InlineMathText text={entry.value} />
                {entry.unit ? (
                  <small>
                    {" "}
                    <InlineMathText text={entry.unit} />
                  </small>
                ) : null}
              </strong>
            </li>
          ))}
        </ul>
      </section>
    )}
    <RocketBackToTop label={ui("맨 위로")} />
    <section className="test-review-card test-review-assessment" aria-label={ui("문항 평가")}>
      <h2>{ui("문항 평가 ")}{verdict && `· ${ui(verdicts[verdict])}`}{readOnly ? ui(" (읽기 전용)") : isRevising ? ui(" · 수정 모드") : ""}</h2>
      <form className="ux u295" onSubmit={(event) => {
        event.preventDefault();
        if (!readOnly && !advancePending && verdictRef.current) {
          void runSave(true).then((ok) => {
            if (ok && verdictRef.current) setAdvancePending(true);
          });
        }
      }}>
        <fieldset>
          <legend>{ui("문항 판정")}</legend>
          <div className="test-review-verdicts">{Object.entries(verdicts).map(([value, label]) => <label key={value} data-verdict={value}>
            <input type="radio" name="verdict" checked={verdict === value} disabled={readOnly || submitting || conflict || advancePending} onChange={() => {
              const prev = verdictRef.current;
              const next = value as Verdict;
              if (next === "pass" && computeHumanScore(rubricScoresRef.current) === null) {
                const defaultPassRubric: RubricScores = {
                  content_accuracy: 5,
                  visual_layout: 5,
                  mobile_ux: 5,
                  answer_grading: 5,
                };
                autoFilledPassRef.current = true;
                rubricScoresRef.current = defaultPassRubric;
                setRubricScores(defaultPassRubric);
              } else if (
                next !== "pass"
                && (autoFilledPassRef.current || (prev === "pass" && computeHumanScore(rubricScoresRef.current) === 100))
              ) {
                autoFilledPassRef.current = false;
                rubricScoresRef.current = {};
                setRubricScores({});
              }
              updateDraft(next, noteRef.current);
            }} /><span className="test-review-dot" aria-hidden="true" />{ui(label)}
          </label>)}</div>
          <div className="test-review-structured-eval" aria-label={ui("결함 태그 및 간편 채점")}>
            <div className="test-review-eval-block">
              <div className="test-review-eval-head">
                <strong>{ui("결함 유형 태그")}</strong>
                <small>{ui("해당하는 항목을 모두 선택하세요 (선택)")}</small>
              </div>
              <div className="test-review-tag-chips">
                {ISSUE_TAG_OPTIONS.map((opt) => {
                  const selected = issueTags.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`test-review-tag-chip${selected ? " is-selected" : ""}`}
                      aria-pressed={selected}
                      disabled={readOnly || submitting || conflict || advancePending}
                      onClick={() => {
                        if (readOnly) return;
                        editSeq.current += 1;
                        setIssueTags((prev) => (
                          prev.includes(opt.id) ? prev.filter((id) => id !== opt.id) : [...prev, opt.id]
                        ));
                        setDirty(true);
                      }}
                    >
                      {ui(opt.label)}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="test-review-eval-block">
              <div className="test-review-eval-head">
                <strong>{ui("4항목 간편 채점")}</strong>
                <span className="test-review-score-pill" data-testid="review-human-score">
                  {humanScore !== null ? `${humanScore} / 100점` : ui("미채점")}
                </span>
              </div>
              <div className="test-review-rubric-grid">
                {RUBRIC_ITEMS.map((item) => {
                  const currentVal = rubricScores[item.key] ?? 0;
                  return (
                    <div key={item.key} className="test-review-rubric-row">
                      <span className="test-review-rubric-label">{ui(item.label)}</span>
                      <div className="test-review-rubric-buttons" role="group" aria-label={ui(item.label)}>
                        {[1, 2, 3, 4, 5].map((scoreVal) => (
                          <button
                            key={scoreVal}
                            type="button"
                            className={`test-review-rubric-btn${currentVal === scoreVal ? " is-selected" : ""}`}
                            aria-pressed={currentVal === scoreVal}
                            disabled={readOnly || submitting || conflict || advancePending}
                            onClick={() => {
                              if (readOnly) return;
                              editSeq.current += 1;
                              autoFilledPassRef.current = false;
                              setRubricScores((prev) => ({
                                ...prev,
                                [item.key]: prev[item.key] === scoreVal ? undefined : scoreVal,
                              }));
                              setDirty(true);
                            }}
                          >
                            {scoreVal}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="test-review-screenshots">
            <div className="test-review-screenshots-head">
              <div>
                <strong>{ui("화면 스크린샷 (")}{screenshots.length}/{MAX_REVIEW_SCREENSHOTS})</strong>
                <small>{readOnly ? ui("최종 확정된 문항의 스크린샷은 자동 정리됩니다.") : ui("문제지문·캔버스·답안 영역만 현재 기기 크기 정보와 함께 자동 저장됩니다.")}</small>
              </div>
              {!readOnly && (
                <button
                  type="button"
                  className="student-btn"
                  disabled={capturing || submitting || conflict || problemState !== "loaded" || screenshots.length >= MAX_REVIEW_SCREENSHOTS}
                  onClick={() => void handleCaptureScreenshot()}
                >
                  {capturing ? ui("캡처 중…") : ui("📷 현재 화면 캡처")}
                </button>
              )}
            </div>
            {screenshotError && <p role="alert" className="test-review-screenshot-error">{screenshotError}</p>}
            {screenshots.length > 0 && (
              <ul className="test-review-screenshot-grid">
                {screenshots.map((shot) => (
                  <li key={shot.id} className="test-review-screenshot-item">
                    <button
                      type="button"
                      className="test-review-screenshot-thumb"
                      onClick={() => setLightboxShot(shot)}
                      aria-label={`${layoutTypeLabel(shot.layout_type)} 스크린샷 크게 보기`}
                    >
                      {shot.previewUrl ? (
                        <img src={shot.previewUrl} alt={`${layoutTypeLabel(shot.layout_type)} 캡처`} />
                      ) : (
                        <span className="test-review-screenshot-placeholder">{ui("이미지 불러오는 중")}</span>
                      )}
                    </button>
                    <div className="test-review-screenshot-meta">
                      <span className={`test-review-layout-badge is-${shot.layout_type}`}>
                        {layoutTypeLabel(shot.layout_type)} · {shot.container_width}px
                      </span>
                      {!readOnly && (
                        <button
                          type="button"
                          className="test-review-screenshot-delete"
                          disabled={deletingScreenshotId === shot.id || submitting || conflict}
                          onClick={() => void handleDeleteScreenshot(shot)}
                        >
                          {deletingScreenshotId === shot.id ? ui("삭제 중") : ui("삭제")}
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <label className="test-review-note">{ui("검토 메모 ")}{!readOnly && verdict && verdict !== "pass" ? ui("(필수)") : ""}
            <textarea value={note} maxLength={4000} rows={4} readOnly={readOnly || submitting || conflict}
              placeholder={readOnly ? ui("작성된 내 검토 메모가 없습니다.") : ui("어디에서 어떤 조작을 했을 때 어떤 결과가 나왔는지 적어 주세요.")}
              onChange={(event) => { if (!readOnly) updateDraft(verdictRef.current, event.target.value); }} />
          </label>
          {!readOnly && <ReviewNoteSuggestions
            locale={locale}
            value={note}
            disabled={submitting || conflict || advancePending}
            onChange={(next) => updateDraft(verdictRef.current, next)}
          />}
        </fieldset>
        {status && <p role="status">{status}</p>}
        {error && <p role="alert">{error}</p>}
        {!readOnly && (
          <div className="test-review-actions">
            <ProgressButton type="button" className="student-btn" busy={draftSaving} done={status === "임시저장 완료"} busyLabel={ui("임시저장 중…")} doneLabel={ui("임시저장 완료")} disabled={!dirty || submitting || conflict || advancePending} onClick={() => void runSave(false)}>{ui("임시저장")}</ProgressButton>
            <ProgressButton className="student-btn primary" disabled={!canSubmit || submitting || conflict || advancePending}
            busy={submitting} done={advancePending} busyLabel={ui("저장 중…")} doneLabel={ui("검토 저장 완료")}>{isRevising ? ui("수정 저장") : isBlueFixCheck && verdict === "pass" ? ui("수정 확인 · 확정 저장") : ui("저장 후 다음")}</ProgressButton>
          </div>
        )}
      </form>
    </section>
    {lightboxShot?.previewUrl && (
      <div
        className="test-review-lightbox"
        role="dialog"
        aria-modal="true"
        aria-label={ui("스크린샷 크게 보기")}
        onClick={() => setLightboxShot(null)}
      >
        <div className="test-review-lightbox-dialog" onClick={(event) => event.stopPropagation()}>
          <div className="test-review-lightbox-head">
            <span className={`test-review-layout-badge is-${lightboxShot.layout_type}`}>
              {layoutTypeLabel(lightboxShot.layout_type)}{ui(" · 문제영역 ")}{lightboxShot.container_width}{ui("px · 화면 ")}{lightboxShot.viewport_width}×{lightboxShot.viewport_height}
            </span>
            <button type="button" className="student-btn" onClick={() => setLightboxShot(null)}>{ui("닫기")}</button>
          </div>
          <img src={lightboxShot.previewUrl} alt={ui("첨부된 문제 화면 스크린샷")} />
        </div>
      </div>
    )}
  </>;
}
