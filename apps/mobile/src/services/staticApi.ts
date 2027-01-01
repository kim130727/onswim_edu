import type { StudentLocale, StudentProblemContent } from "@modu/student-renderer";
import {
  ApiError,
  StudentApiClient,
  type AuthUser,
  type PaginatedProblemsResponse,
  type ProblemCatalogResponse,
  type ProblemListItem,
  type StudentAssignment,
  type StudentClassroom,
} from "./api";
import { resolveSupabaseStudentConfig } from "./config";

const PAGE_SIZE = 50;
const GOAL_STORAGE_PREFIX = "modu_static_goal_v1_";

export const STATIC_GUEST_USER: AuthUser = {
  id: 0,
  username: "guest",
  email: "",
  is_staff: false,
  role: "student",
};

interface StaticCatalogFile {
  revision: string;
  grades: ProblemCatalogResponse["grades"];
}

type StaticProblemFile = StudentProblemContent & {
  _answer?: Record<string, unknown>;
  _review_version?: string;
  _review_build_id?: string;
};

function kstDateKey(): string {
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${kst.getUTCFullYear()}-${pad(kst.getUTCMonth() + 1)}-${pad(kst.getUTCDate())}`;
}

function readCompletedIds(): number[] {
  try {
    const raw = window.localStorage.getItem(`${GOAL_STORAGE_PREFIX}${kstDateKey()}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is number => typeof v === "number") : [];
  } catch {
    return [];
  }
}

function recordCompletedId(problemId: number): number[] {
  const existing = new Set(readCompletedIds());
  existing.add(problemId);
  const list = Array.from(existing);
  try {
    window.localStorage.setItem(`${GOAL_STORAGE_PREFIX}${kstDateKey()}`, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors.
  }
  return list;
}

function normalizeText(value: unknown): string {
  if (typeof value === "string") {
    return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value).toLowerCase();
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    for (const key of ["value", "answer", "choice_id", "id"]) {
      if (key in obj && Object.keys(obj).length === 1) {
        return normalizeText(obj[key]);
      }
    }
    return JSON.stringify(obj);
  }
  return "";
}

function normalizeMathSymbols(text: string): string {
  return text
    .replace(/[−–—]/g, "-")
    .replace(/[×·]/g, "*")
    .replace(/÷/g, "/")
    .replace(/⁄/g, "/")
    .replace(/>=/g, "≥")
    .replace(/<=/g, "≤")
    .replace(/!=/g, "≠");
}

function parseNumericToken(raw: unknown): number | null {
  const s = normalizeMathSymbols(normalizeText(raw)).replace(/,/g, "");
  if (!s) return null;
  if (/^[+-]?\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  const mixed = s.match(/^([+-]?\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (mixed) {
    const whole = Number(mixed[1]);
    const num = Number(mixed[2]);
    const den = Number(mixed[3]);
    if (den !== 0) {
      const sign = whole < 0 ? -1 : 1;
      const val = sign * (Math.abs(whole) + num / den);
      if (Number.isFinite(val)) return val;
    }
  }
  const frac = s.match(/^([+-]?\d+)\s*\/\s*([+-]?\d+)$/);
  if (frac) {
    const num = Number(frac[1]);
    const den = Number(frac[2]);
    if (den !== 0 && Number.isFinite(num / den)) return num / den;
  }
  return null;
}

function valuesMatch(expected: unknown, submitted: unknown): boolean {
  const normExp = normalizeText(expected);
  const normSub = normalizeText(submitted);
  if (normExp === normSub) return true;
  if (typeof expected === "boolean") {
    const subBool = normSub === "true" || normSub === "o" ? true : normSub === "false" || normSub === "x" ? false : null;
    if (subBool !== null) return subBool === expected;
  }
  const symExp = normalizeMathSymbols(normExp).replace(/\s*([+*/<>=≤≥≠!%()-])\s*/g, "$1");
  const symSub = normalizeMathSymbols(normSub).replace(/\s*([+*/<>=≤≥≠!%()-])\s*/g, "$1");
  if (symExp && symExp === symSub) return true;
  const a = parseNumericToken(expected);
  const b = parseNumericToken(submitted);
  if (a !== null && b !== null && Math.abs(a - b) < 1e-9) return true;
  return false;
}

function unwrapSubmittedChoice(value: unknown): unknown {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    return obj.choice_id ?? obj.id ?? obj.value ?? value;
  }
  return value;
}

function resolveChoiceId(
  value: unknown,
  choicesById: Map<string, Record<string, unknown>>,
  orderedIds: string[],
): string | null {
  const unwrapped = unwrapSubmittedChoice(value);
  if (typeof unwrapped === "string" && choicesById.has(unwrapped)) {
    return unwrapped;
  }
  if (typeof unwrapped === "number" && Number.isInteger(unwrapped) && unwrapped > 0 && unwrapped <= orderedIds.length) {
    return orderedIds[unwrapped - 1];
  }
  const norm = normalizeText(unwrapped);
  const matches: string[] = [];
  for (const [cid, choice] of choicesById.entries()) {
    if (["text", "value", "label"].some((k) => k in choice && normalizeText(choice[k]) === norm)) {
      matches.push(cid);
    }
  }
  if (matches.length === 1) return matches[0];
  if (typeof unwrapped === "string") {
    const m = unwrapped.trim().match(/^(?:choice\.|slot\.(?:choice|opt|option)\.)?(\d+)$/);
    if (m) {
      const pos = Number(m[1]);
      if (pos > 0 && pos <= orderedIds.length) return orderedIds[pos - 1];
    }
  }
  return null;
}

export function gradeStaticAnswer(answer: Record<string, unknown> | undefined, submitted: unknown): boolean {
  if (!answer || typeof answer !== "object") return false;

  const answerKey = Array.isArray(answer.answer_key) ? answer.answer_key : [];
  const presentation = (answer.presentation as Record<string, unknown> | undefined) ?? {};
  const review = (presentation.review as Record<string, unknown> | undefined) ?? {};
  const rawChoices = Array.isArray(answer.choices)
    ? answer.choices.filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
    : [];

  const choicesById = new Map<string, Record<string, unknown>>();
  const orderedIds: string[] = [];
  for (const choice of rawChoices) {
    if (typeof choice.id === "string") {
      choicesById.set(choice.id, choice);
      orderedIds.push(choice.id);
    }
  }

  const targetType =
    answer.target && typeof answer.target === "object"
      ? (answer.target as Record<string, unknown>).type
      : undefined;
  const isMultiChoice =
    review.mode !== "grouped_choice" &&
    (targetType === "multiple_choice_set" ||
      (choicesById.size > 0 && answerKey.length > 1 && answerKey.every((k) => {
        if (!k || typeof k !== "object") return false;
        const rec = k as Record<string, unknown>;
        return (typeof rec.id === "string" && choicesById.has(rec.id)) ||
          (typeof rec.slot_id === "string" && choicesById.has(rec.slot_id));
      })));

  // 1. Keyed choice matching (single choice, multi choice, canvas_select)
  if (answerKey.length > 0 && (answerKey.length === 1 || isMultiChoice || review.mode === "canvas_select")) {
    const expectedIds = answerKey.map((k) => {
      if (!k || typeof k !== "object") return null;
      const rec = k as Record<string, unknown>;
      if (typeof rec.id === "string" && choicesById.has(rec.id)) return rec.id;
      if (typeof rec.slot_id === "string" && choicesById.has(rec.slot_id)) return rec.slot_id;
      if (typeof rec.slot_id === "string") {
        const found = Array.from(choicesById.entries()).filter(([, c]) => c.slot_id === rec.slot_id);
        if (found.length === 1) return found[0][0];
      }
      return null;
    });
    if (expectedIds.every((id): id is string => id !== null)) {
      let values: unknown[];
      if (expectedIds.length > 1 && typeof submitted === "string" && submitted.includes(",")) {
        values = submitted.split(",");
      } else {
        values = Array.isArray(submitted) ? submitted : [submitted];
      }
      if (values.length !== expectedIds.length) return false;
      const submittedSet = new Set(values.map((v) => resolveChoiceId(v, choicesById, orderedIds)));
      if (submittedSet.has(null) || submittedSet.size !== expectedIds.length) return false;
      return expectedIds.every((id) => submittedSet.has(id));
    }
  }

  if (review.mode === "canvas_select" && answerKey.length === 0) return false;

  // 2. Multi-field / multi-slot answers
  if (answerKey.length > 1 || (answerKey.length > 0 && isMultiChoice)) {
    const expected = answerKey.map((item) =>
      item && typeof item === "object"
        ? (item as Record<string, unknown>).value ?? (item as Record<string, unknown>).id
        : item,
    );
    let subArr: unknown[] | null = null;
    if (Array.isArray(submitted)) {
      subArr = submitted;
    } else if (typeof submitted === "string" && submitted.includes(",")) {
      subArr = submitted.split(",");
    } else if (submitted && typeof submitted === "object") {
      const rec = submitted as Record<string, unknown>;
      const slotIds = answerKey.map((item) =>
        item && typeof item === "object"
          ? ((item as Record<string, unknown>).slot_id ?? (item as Record<string, unknown>).id)
          : null,
      );
      if (slotIds.every((s): s is string => typeof s === "string" && s in rec)) {
        subArr = slotIds.map((s) => rec[s]);
      }
    }
    if (!subArr || subArr.length !== expected.length) return false;

    if (review.mode === "canvas_slots" && review.accept_any_order === true) {
      const remaining = [...subArr];
      for (const target of expected) {
        const idx = remaining.findIndex((actual) => valuesMatch(target, actual));
        if (idx === -1) return false;
        remaining.splice(idx, 1);
      }
      return remaining.length === 0;
    }
    return expected.every((target, i) => valuesMatch(target, subArr![i]));
  }

  // 3. Single value / candidate matching
  const candidates: unknown[] = [];
  if ("value" in answer) candidates.push(answer.value);
  for (const item of answerKey) {
    if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      candidates.push(rec.value ?? rec.id);
    } else {
      candidates.push(item);
    }
  }
  if (candidates.some((c) => valuesMatch(c, submitted))) return true;

  // 4. Fallback: choice id submitted against integer position or choice text/value
  const expectedVal = answer.value;
  const subChoice = unwrapSubmittedChoice(submitted);
  if (typeof subChoice === "string" && choicesById.has(subChoice)) {
    if (typeof expectedVal === "number" && Number.isInteger(expectedVal)) {
      const idx = orderedIds.indexOf(subChoice);
      if (idx + 1 === expectedVal) return true;
    }
    const chosen = choicesById.get(subChoice)!;
    for (const key of ["value", "text", "label"]) {
      if (key in chosen && valuesMatch(expectedVal, chosen[key])) return true;
    }
  }

  return false;
}

function unitCategory(problem: ProblemListItem): string {
  const course = /^P\d+_([12])_(\d{2})_/.exec(problem.problem_id ?? "");
  return problem.unit_category ?? (course && problem.category
    ? `unit:${course[1]}:${course[2]}:${problem.category}`
    : `unit:other:${problem.category ?? ""}`);
}

export class StaticStudentApiClient extends StudentApiClient {
  private readonly catalogCache = new Map<string, StaticCatalogFile>();
  private readonly listCache = new Map<string, ProblemListItem[]>();
  private readonly answerCache = new Map<number, Record<string, unknown>>();
  private readonly revisionCache = new Map<number, string>();

  constructor(private readonly review?: { key: string; language: string; version: string; buildId: string;
    getAccessToken?: () => Promise<string | null>;
    onLoad: (state: "loaded" | "error" | "mismatch" | "access") => void;
    onAnswerLoaded?: (payload: { answer?: Record<string, unknown>; content: StudentProblemContent }) => void }) {
    super();
  }

  private dataUrl(relPath: string): string {
    const cleanRel = relPath.replace(/^\/+/, "");
    if (this.review?.buildId === "supabase-live") {
      const { contentBaseUrl } = resolveSupabaseStudentConfig();
      if (contentBaseUrl) {
        return `${contentBaseUrl.replace(/\/+$/, "")}/${cleanRel}`;
      }
    }
    const base = (import.meta.env.BASE_URL ?? "/").replace(/\/+$/, "");
    return `${base}/static-data/${cleanRel}`;
  }

  private async fetchJson<T>(relPath: string, token?: string): Promise<T> {
    const headers = { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
    const res = await fetch(this.dataUrl(relPath), {
      headers, cache: this.review ? "no-store" : "no-cache", redirect: token ? "error" : "follow",
    });
    if (!res.ok) {
      throw new ApiError(res.status, `정적 문제 데이터를 불러오지 못했습니다. (${res.status})`);
    }
    return (await res.json()) as T;
  }

  override async restoreSession(): Promise<AuthUser | null> {
    return STATIC_GUEST_USER;
  }

  override async logout(): Promise<void> {
    // No-op in static mode.
  }

  override async getStudentClasses(): Promise<StudentClassroom[]> {
    return [];
  }

  private async problemList(lang: StudentLocale): Promise<ProblemListItem[]> {
    let all = this.listCache.get(lang);
    if (!all) {
      try {
        all = await this.fetchJson<ProblemListItem[]>(`problems-${lang}.json`);
      } catch {
        all = [];
      }
      this.listCache.set(lang, all);
    }
    return all;
  }

  override async getProblemCatalog(params: {
    scope: "public" | "class";
    language: StudentLocale;
    classroom?: number | null;
  }): Promise<ProblemCatalogResponse> {
    const lang = params.language || "ko";
    let cached = this.catalogCache.get(lang);
    if (!cached) {
      try {
        cached = await this.fetchJson<StaticCatalogFile>(`catalog-${lang}.json`);
      } catch {
        cached = { revision: "static", grades: [] };
      }
      this.catalogCache.set(lang, cached);
    }
    const all = cached.grades.some((g) => !g.units) ? await this.problemList(lang) : [];
    const grades = cached.grades.map((grade) => {
      if (grade.units) return grade;
      const units = new Map<string, number>();
      for (const problem of all) {
        if (String(problem.grade ?? "") !== String(grade.grade ?? "")) continue;
        const key = unitCategory(problem);
        units.set(key, (units.get(key) ?? 0) + 1);
      }
      return [...units.keys()].some((key) => !key.startsWith("unit:other:")) ? {
        ...grade,
        units: [...units].sort(([a], [b]) => a.localeCompare(b))
          .map(([key, count]) => ({ key, count })),
      } : grade;
    });
    const total = grades.reduce((sum, g) => sum + g.count, 0);
    return {
      revision: cached.revision || "static",
      grades,
      goal: {
        target: Math.min(5, total),
        completed_ids: readCompletedIds(),
      },
    };
  }

  override async getProblems(params: {
    scope: "public" | "class";
    language: StudentLocale;
    page?: number;
    classroom?: number | null;
    grade?: number | string | null;
    category?: string | null;
  }): Promise<PaginatedProblemsResponse> {
    const lang = params.language || "ko";
    const all = await this.problemList(lang);

    let filtered = all;
    if (params.grade !== undefined && params.grade !== null && params.grade !== "") {
      if (params.grade === "null") {
        filtered = filtered.filter((p) => p.grade === null || p.grade === undefined || p.grade === "");
      } else {
        filtered = filtered.filter((p) => String(p.grade) === String(params.grade));
      }
    }
    if (params.category !== undefined && params.category !== null) {
      filtered = filtered.filter((p) => (params.category?.startsWith("unit:") ? unitCategory(p) : p.category ?? "") === params.category);
    }

    const page = Math.max(1, params.page ?? 1);
    const start = (page - 1) * PAGE_SIZE;
    const slice = filtered.slice(start, start + PAGE_SIZE);
    return {
      count: filtered.length,
      previous: page > 1 ? String(page - 1) : null,
      next: start + PAGE_SIZE < filtered.length ? String(page + 1) : null,
      results: slice,
    };
  }

  override async getStudentProblem(problemId: number): Promise<StudentProblemContent> {
    let data: StaticProblemFile;
    try {
      const path = `problems/${problemId}.json`;
      const review = this.review;
      if (review?.getAccessToken) {
        const token = await review.getAccessToken();
        if (!token) throw new ApiError(401, "검토자 로그인 상태를 확인해 주세요.");
        const query = new URLSearchParams({ build: review.buildId, version: review.version });
        data = await this.fetchJson<StaticProblemFile>(`${path}?${query}`, token);
      } else {
        data = await this.fetchJson<StaticProblemFile>(path);
      }
    } catch (error) {
      const status = error instanceof ApiError ? error.status : null;
      this.review?.onLoad(status === 409 ? "mismatch"
        : this.review.getAccessToken && (status === 401 || status === 403 || status === 503) ? "access"
          : "error");
      throw error;
    }
    if (this.review) {
      const mismatch = data._review_version !== this.review.version || data.problem_id !== this.review.key
        || data.language !== this.review.language || data._review_build_id !== this.review.buildId;
      this.review.onLoad(mismatch ? "mismatch" : "loaded");
      if (mismatch) throw new Error("검토 대상과 다른 문항 버전입니다.");
    }
    if (data._answer) {
      this.answerCache.set(problemId, data._answer);
    }
    this.revisionCache.set(problemId, String(data.revision ?? "static"));
    const { _answer: _unused, _review_version: _version, _review_build_id: _build, ...clean } = data;
    this.review?.onAnswerLoaded?.({ answer: data._answer, content: clean });
    return clean;
  }

  override async getProblemVersion(problemId: number): Promise<{ revision: string }> {
    return { revision: this.revisionCache.get(problemId) ?? "static" };
  }

  override async submitPracticeAttempt(params: {
    problem: number;
    submitted_answer: unknown;
    content_revision?: string;
  }): Promise<{ is_correct: boolean }> {
    let answer = this.answerCache.get(params.problem);
    if (!answer) {
      await this.getStudentProblem(params.problem);
      answer = this.answerCache.get(params.problem);
    }
    const is_correct = gradeStaticAnswer(answer, params.submitted_answer);
    if (is_correct && !this.review) {
      recordCompletedId(params.problem);
    }
    return { is_correct };
  }

  override async getAssignments(): Promise<StudentAssignment[]> {
    return [];
  }
}
