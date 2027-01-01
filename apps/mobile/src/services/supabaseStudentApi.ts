import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { StudentLocale, StudentProblemContent } from "@modu/student-renderer";
import {
  ApiError,
  StudentApiClient,
  type AuthUser,
  type CatalogGrade,
  type PaginatedProblemsResponse,
  type ProblemCatalogResponse,
  type ProblemListItem,
  type StudentAssignment,
  type StudentClassroom,
} from "./api";
import { resolveSupabaseStudentConfig } from "./config";

const PAGE_SIZE = 50;
const VIRTUAL_EMAIL_DOMAIN = "student.onswim.local";

interface PublishedProblemRow {
  numeric_id: number;
  problem_id: string;
  language: string;
  title: string;
  grade: string | null;
  category: string | null;
  unit_category: string | null;
  problem_type: string | null;
  topic: string | null;
  sub_unit: string | null;
  revision: string;
  content_path: string | null;
  content_sha256: string;
  public_content?: Record<string, unknown> | null;
}

interface StudentProfileRow {
  user_id: string;
  username: string;
  email: string | null;
  role: string;
}

export function normalizeStudentUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function usernameToAuthEmail(username: string): string {
  const normalized = normalizeStudentUsername(username);
  if (normalized.includes("@")) return normalized;
  return `${normalized}@${VIRTUAL_EMAIL_DOMAIN}`;
}

export function kstTodayDateKey(now: Date = new Date()): string {
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${kst.getUTCFullYear()}-${pad(kst.getUTCMonth() + 1)}-${pad(kst.getUTCDate())}`;
}

function stableNumericUserId(uuid: string): number {
  let hash = 0;
  for (let i = 0; i < uuid.length; i++) {
    hash = (hash * 31 + uuid.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) || 1;
}

function deriveUnitCategory(row: PublishedProblemRow): string {
  if (row.unit_category) return row.unit_category;
  const course = /^P\d+_([12])_(\d{2})_/.exec(row.problem_id ?? "");
  return course && row.category
    ? `unit:${course[1]}:${course[2]}:${row.category}`
    : `unit:other:${row.category ?? ""}`;
}

function toProblemListItem(row: PublishedProblemRow): ProblemListItem {
  return {
    id: row.numeric_id,
    problem_id: row.problem_id,
    title: row.title,
    grade: row.grade,
    category: row.category ?? undefined,
    unit_category: row.unit_category ?? undefined,
    problem_type: row.problem_type ?? undefined,
    topic: row.topic ?? undefined,
    sub_unit: row.sub_unit ?? undefined,
  };
}

function buildCatalogGrades(rows: PublishedProblemRow[]): CatalogGrade[] {
  const byGrade = new Map<
    string,
    {
      grade: string | null;
      count: number;
      categories: Map<string, number>;
      units: Map<string, number>;
    }
  >();

  for (const row of rows) {
    const gradeKey = row.grade ?? "__null__";
    let bucket = byGrade.get(gradeKey);
    if (!bucket) {
      bucket = {
        grade: row.grade,
        count: 0,
        categories: new Map<string, number>(),
        units: new Map<string, number>(),
      };
      byGrade.set(gradeKey, bucket);
    }
    bucket.count += 1;
    const cat = row.category ?? "";
    bucket.categories.set(cat, (bucket.categories.get(cat) ?? 0) + 1);
    const unit = deriveUnitCategory(row);
    bucket.units.set(unit, (bucket.units.get(unit) ?? 0) + 1);
  }

  return Array.from(byGrade.values())
    .sort((a, b) => String(a.grade ?? "999").localeCompare(String(b.grade ?? "999"), undefined, { numeric: true }))
    .map((bucket) => {
      const hasRealUnits = Array.from(bucket.units.keys()).some((k) => !k.startsWith("unit:other:"));
      return {
        grade: bucket.grade,
        count: bucket.count,
        categories: Array.from(bucket.categories.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, count]) => ({ key, count })),
        ...(hasRealUnits
          ? {
              units: Array.from(bucket.units.entries())
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([key, count]) => ({ key, count })),
            }
          : {}),
      };
    });
}

export interface SupabaseStudentApiOptions {
  supabaseClient?: SupabaseClient;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  contentBaseUrl?: string;
  fetchImpl?: typeof fetch;
}

export class SupabaseStudentApiClient extends StudentApiClient {
  private readonly supabase: SupabaseClient;
  private readonly supabaseUrl: string;
  private readonly supabaseAnonKey: string;
  private readonly contentBaseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly problemMetaCache = new Map<number, PublishedProblemRow>();
  private cachedUser: AuthUser | null = null;
  private cachedAuthUserId: string | null = null;
  private unauthorizedCb: (() => void) | null = null;

  constructor(options: SupabaseStudentApiOptions = {}) {
    super("");
    const envCfg = resolveSupabaseStudentConfig();
    this.supabaseUrl = (options.supabaseUrl ?? envCfg.url).replace(/\/+$/, "");
    this.supabaseAnonKey = options.supabaseAnonKey ?? envCfg.anonKey;
    this.contentBaseUrl = (options.contentBaseUrl ?? envCfg.contentBaseUrl).replace(/\/+$/, "");
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));

    if (options.supabaseClient) {
      this.supabase = options.supabaseClient;
    } else {
      if (!this.supabaseUrl || !this.supabaseAnonKey) {
        throw new Error("VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are required for Supabase student mode.");
      }
      this.supabase = createClient(this.supabaseUrl, this.supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
        },
      });
    }
  }

  override get supportsAssignments(): boolean {
    return false;
  }

  override get currentUser(): AuthUser | null {
    return this.cachedUser;
  }

  override setUnauthorizedHandler(handler: (() => void) | null) {
    this.unauthorizedCb = handler;
  }

  private toAuthUser(userId: string, profile: StudentProfileRow | null, fallbackUsername: string, fallbackEmail = ""): AuthUser {
    return {
      id: stableNumericUserId(userId),
      username: profile?.username || fallbackUsername,
      email: profile?.email ?? fallbackEmail,
      is_staff: profile?.role === "admin" || profile?.role === "teacher",
      role: profile?.role || "student",
    };
  }

  private async loadProfile(userId: string, fallbackUsername: string, fallbackEmail = ""): Promise<AuthUser> {
    const { data } = await this.supabase
      .from("student_profiles")
      .select("user_id, username, email, role")
      .eq("user_id", userId)
      .maybeSingle();

    const user = this.toAuthUser(userId, (data as StudentProfileRow | null) ?? null, fallbackUsername, fallbackEmail);
    this.cachedUser = user;
    this.cachedAuthUserId = userId;
    return user;
  }

  override async restoreSession(): Promise<AuthUser | null> {
    const { data, error } = await this.supabase.auth.getSession();
    if (error || !data.session?.user) {
      this.cachedUser = null;
      this.cachedAuthUserId = null;
      return null;
    }
    const authUser = data.session.user;
    const metaUsername =
      typeof authUser.user_metadata?.username === "string" && authUser.user_metadata.username.trim()
        ? authUser.user_metadata.username.trim()
        : (authUser.email ?? "student").split("@")[0];
    return this.loadProfile(authUser.id, metaUsername, authUser.email ?? "");
  }

  override async login(username: string, password: string): Promise<AuthUser> {
    const normalizedUsername = normalizeStudentUsername(username);
    const authEmail = usernameToAuthEmail(normalizedUsername);
    const { data, error } = await this.supabase.auth.signInWithPassword({
      email: authEmail,
      password,
    });
    if (error || !data.user) {
      throw new ApiError(401, error?.message || "로그인에 실패했습니다.");
    }
    return this.loadProfile(data.user.id, normalizedUsername, data.user.email ?? "");
  }

  override async register(params: {
    username: string;
    email?: string;
    password: string;
    invite_code?: string;
  }): Promise<AuthUser> {
    const normalizedUsername = normalizeStudentUsername(params.username);
    const authEmail = usernameToAuthEmail(normalizedUsername);
    const contactEmail = params.email?.trim() || null;

    const { data, error } = await this.supabase.auth.signUp({
      email: authEmail,
      password: params.password,
      options: {
        data: {
          username: normalizedUsername,
          contact_email: contactEmail,
        },
      },
    });

    if (error || !data.user) {
      throw new ApiError(400, error?.message || "회원가입에 실패했습니다.");
    }

    const { error: profileErr } = await this.supabase.from("student_profiles").upsert(
      {
        user_id: data.user.id,
        username: normalizedUsername,
        email: contactEmail,
        role: "student",
      },
      { onConflict: "user_id" },
    );

    if (profileErr) {
      throw new ApiError(400, profileErr.message || "프로필 저장에 실패했습니다.");
    }

    return this.loadProfile(data.user.id, normalizedUsername, contactEmail ?? "");
  }

  override async fetchMe(): Promise<AuthUser> {
    const restored = await this.restoreSession();
    if (!restored) {
      this.unauthorizedCb?.();
      throw new ApiError(401, "loginExpired");
    }
    return restored;
  }

  override async logout(): Promise<void> {
    await this.supabase.auth.signOut();
    this.cachedUser = null;
    this.cachedAuthUserId = null;
  }

  override async getStudentClasses(): Promise<StudentClassroom[]> {
    return [];
  }

  override async getAssignments(): Promise<StudentAssignment[]> {
    return [];
  }

  override async getProblemCatalog(params: {
    scope: "public" | "class";
    language: StudentLocale;
    classroom?: number | null;
  }): Promise<ProblemCatalogResponse> {
    const lang = params.language || "ko";
    const { data: rows, error } = await this.supabase
      .from("published_problems")
      .select(
        "numeric_id, problem_id, language, title, grade, category, unit_category, problem_type, topic, sub_unit, revision, content_path, content_sha256",
      )
      .eq("language", lang)
      .eq("is_active", true);

    if (error) {
      throw new ApiError(500, error.message || "문항 목록을 불러오지 못했습니다.");
    }

    const list = (rows as PublishedProblemRow[] | null) ?? [];
    for (const row of list) {
      this.problemMetaCache.set(row.numeric_id, row);
    }

    const grades = buildCatalogGrades(list);
    const total = grades.reduce((sum, g) => sum + g.count, 0);

    let completedIds: number[] = [];
    if (this.cachedAuthUserId) {
      const today = kstTodayDateKey();
      const { data: attemptRows } = await this.supabase
        .from("student_practice_attempts")
        .select("problem_numeric_id")
        .eq("user_id", this.cachedAuthUserId)
        .eq("kst_date", today)
        .eq("is_correct", true);

      if (Array.isArray(attemptRows)) {
        const unique = new Set<number>();
        for (const r of attemptRows as Array<{ problem_numeric_id?: number }>) {
          if (typeof r.problem_numeric_id === "number") {
            unique.add(r.problem_numeric_id);
          }
        }
        completedIds = Array.from(unique);
      }
    }

    return {
      revision: list[0]?.revision ?? "supabase",
      grades,
      goal: {
        target: Math.min(5, total),
        completed_ids: completedIds,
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
    const page = Math.max(1, params.page ?? 1);
    const from = (page - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    let query = this.supabase
      .from("published_problems")
      .select(
        "numeric_id, problem_id, language, title, grade, category, unit_category, problem_type, topic, sub_unit, revision, content_path, content_sha256",
        { count: "exact" },
      )
      .eq("language", lang)
      .eq("is_active", true)
      .order("numeric_id", { ascending: true });

    if (params.grade !== undefined && params.grade !== null && params.grade !== "") {
      if (params.grade === "null") {
        query = query.is("grade", null);
      } else {
        query = query.eq("grade", String(params.grade));
      }
    }
    const filterDerivedUnit =
      params.category !== undefined &&
      params.category !== null &&
      params.category !== "" &&
      params.category.startsWith("unit:");

    if (params.category !== undefined && params.category !== null && params.category !== "" && !filterDerivedUnit) {
      query = query.eq("category", params.category);
    }

    const { data, count, error } = filterDerivedUnit ? await query : await query.range(from, to);
    if (error) {
      throw new ApiError(500, error.message || "문항 목록을 불러오지 못했습니다.");
    }

    const fetchedRows = (data as PublishedProblemRow[] | null) ?? [];
    for (const row of fetchedRows) {
      this.problemMetaCache.set(row.numeric_id, row);
    }

    if (filterDerivedUnit) {
      const matched = fetchedRows.filter((row) => deriveUnitCategory(row) === params.category);
      const paged = matched.slice(from, to + 1);
      return {
        count: matched.length,
        previous: page > 1 ? String(page - 1) : null,
        next: from + paged.length < matched.length ? String(page + 1) : null,
        results: paged.map(toProblemListItem),
      };
    }

    const totalCount = typeof count === "number" ? count : fetchedRows.length;
    return {
      count: totalCount,
      previous: page > 1 ? String(page - 1) : null,
      next: from + fetchedRows.length < totalCount ? String(page + 1) : null,
      results: fetchedRows.map(toProblemListItem),
    };
  }

  private async getProblemMeta(problemId: number): Promise<PublishedProblemRow> {
    const cached = this.problemMetaCache.get(problemId);
    if (cached) return cached;

    const { data, error } = await this.supabase
      .from("published_problems")
      .select(
        "numeric_id, problem_id, language, title, grade, category, unit_category, problem_type, topic, sub_unit, revision, content_path, content_sha256",
      )
      .eq("numeric_id", problemId)
      .eq("is_active", true)
      .maybeSingle();

    if (error || !data) {
      throw new ApiError(404, "문항을 찾을 수 없습니다.");
    }
    const row = data as PublishedProblemRow;
    this.problemMetaCache.set(problemId, row);
    return row;
  }

  private async fetchProblemRowWithContent(problemId: number): Promise<PublishedProblemRow> {
    const cached = this.problemMetaCache.get(problemId);
    if (cached && cached.public_content && typeof cached.public_content === "object") {
      return cached;
    }

    const { data, error } = await this.supabase
      .from("published_problems")
      .select(
        "numeric_id, problem_id, language, title, grade, category, unit_category, problem_type, topic, sub_unit, revision, content_path, content_sha256, public_content",
      )
      .eq("numeric_id", problemId)
      .eq("is_active", true)
      .maybeSingle();

    if (!error && data) {
      const row = data as PublishedProblemRow;
      this.problemMetaCache.set(problemId, row);
      return row;
    }
    return this.getProblemMeta(problemId);
  }

  override async getStudentProblem(problemId: number): Promise<StudentProblemContent> {
    const meta = await this.fetchProblemRowWithContent(problemId);
    let raw: Record<string, unknown>;

    if (meta.public_content && typeof meta.public_content === "object") {
      raw = meta.public_content;
    } else {
      if (!meta.content_path) {
        throw new ApiError(404, "문항 본문을 찾을 수 없습니다.");
      }
      const relPath = meta.content_path.replace(/^\/+/, "");
      const url = `${this.contentBaseUrl}/${relPath}`;
      const res = await this.fetchImpl(url, {
        headers: { Accept: "application/json" },
        cache: "no-cache",
      });
      if (!res.ok) {
        throw new ApiError(res.status, `공개 문항 데이터를 불러오지 못했습니다. (${res.status})`);
      }
      raw = (await res.json()) as Record<string, unknown>;
    }

    if ("_answer" in raw || "answer" in raw) {
      throw new ApiError(409, "공개 문항에 비공개 정답 필드가 포함되어 있습니다.");
    }
    const content = raw as unknown as StudentProblemContent;
    if (content.revision && meta.revision && content.revision !== meta.revision) {
      throw new ApiError(409, "Published revision changed");
    }
    return {
      ...content,
      id: problemId,
      revision: content.revision || meta.revision,
    };
  }

  override async getProblemVersion(problemId: number): Promise<{ revision: string }> {
    this.problemMetaCache.delete(problemId);
    const meta = await this.getProblemMeta(problemId);
    return { revision: meta.revision };
  }

  override async submitPracticeAttempt(params: {
    problem: number;
    submitted_answer: unknown;
    content_revision?: string;
  }): Promise<{ is_correct: boolean }> {
    const { data: sessionData } = await this.supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (!accessToken) {
      this.unauthorizedCb?.();
      throw new ApiError(401, "loginExpired");
    }

    const res = await this.fetchImpl(`${this.supabaseUrl}/functions/v1/grade-practice`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${accessToken}`,
        apikey: this.supabaseAnonKey,
      },
      body: JSON.stringify({
        problem_id: params.problem,
        submitted_answer: params.submitted_answer,
        content_revision: params.content_revision,
      }),
    });

    if (res.status === 401) {
      this.unauthorizedCb?.();
      throw new ApiError(401, "loginExpired");
    }

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      throw new ApiError(res.status, String(data.error ?? `HTTP ${res.status}`), data);
    }

    return { is_correct: Boolean(data.is_correct) };
  }
}
