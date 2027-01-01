import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ApiError } from "../services/api";
import {
  SupabaseStudentApiClient,
  kstTodayDateKey,
  usernameToAuthEmail,
} from "../services/supabaseStudentApi";

function createMockSupabase(overrides?: {
  session?: { access_token: string; user: { id: string; email?: string; user_metadata?: Record<string, unknown> } } | null;
  profile?: { user_id: string; username: string; email: string | null; role: string } | null;
  publishedRows?: Array<Record<string, unknown>>;
  attemptRows?: Array<{ problem_numeric_id: number }>;
}) {
  const session = overrides?.session ?? null;
  const profile = overrides?.profile ?? null;
  const publishedRows = overrides?.publishedRows ?? [];
  const attemptRows = overrides?.attemptRows ?? [];

  const from = vi.fn((table: string) => {
    const chain: Record<string, unknown> = {
      select: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      is: vi.fn(() => chain),
      order: vi.fn(() => chain),
      range: vi.fn(async () => ({ data: publishedRows, count: publishedRows.length, error: null })),
      upsert: vi.fn(async () => ({ data: null, error: null })),
      maybeSingle: vi.fn(async () => {
        if (table === "student_profiles") return { data: profile, error: null };
        if (table === "published_problems") return { data: publishedRows[0] ?? null, error: null };
        return { data: null, error: null };
      }),
      then: (resolve: (val: unknown) => void) => {
        if (table === "published_problems") return resolve({ data: publishedRows, error: null });
        if (table === "student_practice_attempts") return resolve({ data: attemptRows, error: null });
        return resolve({ data: [], error: null });
      },
    };
    return chain;
  });

  const auth = {
    getSession: vi.fn(async () => ({ data: { session }, error: null })),
    signInWithPassword: vi.fn(async ({ email }: { email: string }) => ({
      data: { user: { id: "user-uuid-1", email } },
      error: null,
    })),
    signUp: vi.fn(async ({ email }: { email: string }) => ({
      data: { user: { id: "user-uuid-2", email } },
      error: null,
    })),
    signOut: vi.fn(async () => ({ error: null })),
  };

  return { auth, from } as unknown as SupabaseClient;
}

describe("SupabaseStudentApiClient", () => {
  it("maps plain usernames to virtual student emails while preserving explicit emails", () => {
    expect(usernameToAuthEmail("  MinSu01 ")).toBe("minsu01@student.onswim.local");
    expect(usernameToAuthEmail("student@example.com")).toBe("student@example.com");
  });

  it("formats KST date keys deterministically", () => {
    // 2026-12-30T15:30:00Z -> 2026-12-31 00:30:00 KST
    expect(kstTodayDateKey(new Date("2026-12-30T15:30:00Z"))).toBe("2026-12-31");
  });

  it("logs in with username mapping and hides assignments in phase 1", async () => {
    const supabase = createMockSupabase({
      profile: { user_id: "user-uuid-1", username: "minsu", email: null, role: "student" },
    });
    const client = new SupabaseStudentApiClient({
      supabaseClient: supabase,
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
      contentBaseUrl: "https://cdn.example.com/static-data",
    });

    expect(client.supportsAssignments).toBe(false);
    const user = await client.login("MinSu", "password123");
    expect(user.username).toBe("minsu");
    expect(user.role).toBe("student");
    expect(await client.getAssignments()).toEqual([]);
  });

  it("builds catalog and syncs today's completed_ids from student_practice_attempts", async () => {
    const supabase = createMockSupabase({
      session: { access_token: "jwt-1", user: { id: "user-uuid-1", email: "minsu@student.onswim.local" } },
      profile: { user_id: "user-uuid-1", username: "minsu", email: null, role: "student" },
      publishedRows: [
        {
          numeric_id: 101,
          problem_id: "S3_초등_5_002860",
          language: "ko",
          title: "투호 점수",
          grade: "5",
          category: "short_answer",
          unit_category: null,
          problem_type: "short_answer",
          topic: null,
          sub_unit: null,
          revision: "offline:abc123",
          content_path: "problems/101.json",
          content_sha256: "a".repeat(64),
        },
      ],
      attemptRows: [{ problem_numeric_id: 101 }, { problem_numeric_id: 101 }],
    });

    const client = new SupabaseStudentApiClient({
      supabaseClient: supabase,
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
      contentBaseUrl: "https://cdn.example.com/static-data",
    });

    await client.restoreSession();
    const catalog = await client.getProblemCatalog({ scope: "public", language: "ko" });
    expect(catalog.grades).toHaveLength(1);
    expect(catalog.grades[0].grade).toBe("5");
    expect(catalog.goal.completed_ids).toEqual([101]);
  });

  it("rejects public problem payload if _answer leaks or revision mismatches", async () => {
    const publishedRows = [
      {
        numeric_id: 101,
        problem_id: "S3_초등_5_002860",
        language: "ko",
        title: "투호 점수",
        grade: "5",
        category: "short_answer",
        unit_category: null,
        problem_type: "short_answer",
        topic: null,
        sub_unit: null,
        revision: "offline:expectedrev",
        content_path: "problems/101.json",
        content_sha256: "a".repeat(64),
      },
    ];

    const leakedFetch = vi.fn(async () =>
      new Response(JSON.stringify({ id: 101, revision: "offline:expectedrev", _answer: { value: "5" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    const client1 = new SupabaseStudentApiClient({
      supabaseClient: createMockSupabase({ publishedRows }),
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
      contentBaseUrl: "https://cdn.example.com/static-data",
      fetchImpl: leakedFetch,
    });
    await expect(client1.getStudentProblem(101)).rejects.toMatchObject({ status: 409 });

    const mismatchFetch = vi.fn(async () =>
      new Response(JSON.stringify({ id: 101, revision: "offline:oldrev" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    const client2 = new SupabaseStudentApiClient({
      supabaseClient: createMockSupabase({ publishedRows }),
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
      contentBaseUrl: "https://cdn.example.com/static-data",
      fetchImpl: mismatchFetch,
    });
    await expect(client2.getStudentProblem(101)).rejects.toMatchObject({ status: 409 });
  });

  it("submits practice attempts to grade-practice Edge Function and handles 401/409", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ is_correct: true, attempt_id: 99, kst_date: "2026-12-30" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    const client = new SupabaseStudentApiClient({
      supabaseClient: createMockSupabase({
        session: { access_token: "jwt-token-xyz", user: { id: "user-uuid-1" } },
      }),
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
      fetchImpl: fetchMock,
    });

    const result = await client.submitPracticeAttempt({
      problem: 101,
      submitted_answer: "시우, 예지",
      content_revision: "offline:expectedrev",
    });
    expect(result).toEqual({ is_correct: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://example.supabase.co/functions/v1/grade-practice",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer jwt-token-xyz",
          apikey: "anon-key",
        }),
      }),
    );

    const onUnauth = vi.fn();
    const unauthClient = new SupabaseStudentApiClient({
      supabaseClient: createMockSupabase({ session: null }),
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
      fetchImpl: fetchMock,
    });
    unauthClient.setUnauthorizedHandler(onUnauth);
    await expect(
      unauthClient.submitPracticeAttempt({ problem: 101, submitted_answer: "5" }),
    ).rejects.toBeInstanceOf(ApiError);
    expect(onUnauth).toHaveBeenCalledTimes(1);
  });

  it("matches derived unit:* categories in getProblems when DB unit_category is null", async () => {
    const publishedRows = [
      {
        numeric_id: 11,
        problem_id: "P3_1_04_00001",
        language: "ko",
        title: "곱셈 1",
        grade: "3",
        category: "곱셈",
        unit_category: null,
        problem_type: "calculation",
        topic: null,
        sub_unit: null,
        revision: "r1",
        content_path: "problems/11.json",
        content_sha256: "a".repeat(64),
      },
      {
        numeric_id: 12,
        problem_id: "P3_1_01_00002",
        language: "ko",
        title: "덧셈 1",
        grade: "3",
        category: "덧셈과 뺄셈",
        unit_category: null,
        problem_type: "calculation",
        topic: null,
        sub_unit: null,
        revision: "r1",
        content_path: "problems/12.json",
        content_sha256: "b".repeat(64),
      },
    ];

    const client = new SupabaseStudentApiClient({
      supabaseClient: createMockSupabase({ publishedRows }),
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
    });

    const res = await client.getProblems({
      scope: "public",
      language: "ko",
      grade: "3",
      category: "unit:1:04:곱셈",
    });
    expect(res.count).toBe(1);
    expect(res.results.map((r) => r.id)).toEqual([11]);
  });

  it("reads public_content directly from PostgreSQL without fetching JSON files when available", async () => {
    const publishedRows = [
      {
        numeric_id: 201,
        problem_id: "P3_1_01_00201",
        language: "ko",
        title: "DB 본문 테스트",
        grade: "3",
        category: "덧셈",
        unit_category: null,
        problem_type: "calculation",
        topic: null,
        sub_unit: null,
        revision: "db:v1",
        content_path: null,
        content_sha256: "c".repeat(64),
        public_content: {
          id: 201,
          title: "DB 본문 테스트",
          prompt: "1 + 2는?",
          revision: "db:v1",
          presentation: { mode: "panel_input" },
          input_schema: { fields: [{ id: "answer", type: "number" }] },
        },
      },
    ];

    const fetchSpy = vi.fn();
    const client = new SupabaseStudentApiClient({
      supabaseClient: createMockSupabase({ publishedRows }),
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
      fetchImpl: fetchSpy as unknown as typeof fetch,
    });

    const problem = await client.getStudentProblem(201);
    expect(problem.prompt).toBe("1 + 2는?");
    expect(problem.revision).toBe("db:v1");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
