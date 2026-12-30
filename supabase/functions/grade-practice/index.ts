import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";
import { gradeAnswerSpec } from "../_shared/grading.ts";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function kstDateString(now: Date = new Date()): string {
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${kst.getUTCFullYear()}-${pad(kst.getUTCMonth() + 1)}-${pad(kst.getUTCDate())}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "method_not_allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return jsonResponse({ error: "server_misconfigured" }, 500);
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    return jsonResponse({ error: "unauthorized" }, 401);
  }

  const authClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await authClient.auth.getUser(token);
  if (userError || !userData?.user) {
    return jsonResponse({ error: "unauthorized" }, 401);
  }
  const userId = userData.user.id;

  let payload: {
    problem_id?: unknown;
    submitted_answer?: unknown;
    content_revision?: unknown;
  };
  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ error: "invalid_json" }, 400);
  }

  const problemNumericId = Number(payload.problem_id);
  if (!Number.isSafeInteger(problemNumericId) || problemNumericId <= 0) {
    return jsonResponse({ error: "invalid_problem_id" }, 400);
  }
  if (!("submitted_answer" in payload)) {
    return jsonResponse({ error: "missing_submitted_answer" }, 400);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: problemRow, error: problemErr } = await adminClient
    .from("published_problems")
    .select("numeric_id, revision, is_active")
    .eq("numeric_id", problemNumericId)
    .maybeSingle();

  if (problemErr) {
    return jsonResponse({ error: "problem_lookup_failed" }, 500);
  }
  if (!problemRow || !problemRow.is_active) {
    return jsonResponse({ error: "problem_not_found" }, 404);
  }

  const { data: keyRow, error: keyErr } = await adminClient
    .from("problem_answer_keys")
    .select("revision, answer_spec")
    .eq("problem_numeric_id", problemNumericId)
    .maybeSingle();

  if (keyErr) {
    return jsonResponse({ error: "answer_lookup_failed" }, 500);
  }
  if (!keyRow || !keyRow.answer_spec) {
    return jsonResponse({ error: "answer_not_found" }, 404);
  }

  const requestedRevision =
    typeof payload.content_revision === "string" && payload.content_revision.trim()
      ? payload.content_revision.trim()
      : null;
  if (requestedRevision && requestedRevision !== keyRow.revision) {
    return jsonResponse(
      {
        error: "revision_mismatch",
        expected_revision: keyRow.revision,
      },
      409,
    );
  }

  const isCorrect = gradeAnswerSpec(
    keyRow.answer_spec as Record<string, unknown>,
    payload.submitted_answer,
  );
  const kstDate = kstDateString();

  const { data: attemptRow, error: insertErr } = await adminClient
    .from("student_practice_attempts")
    .insert({
      user_id: userId,
      problem_numeric_id: problemNumericId,
      content_revision: keyRow.revision,
      submitted_answer: payload.submitted_answer ?? null,
      is_correct: isCorrect,
      kst_date: kstDate,
    })
    .select("id")
    .single();

  if (insertErr) {
    return jsonResponse({ error: "attempt_save_failed" }, 500);
  }

  return jsonResponse({
    is_correct: isCorrect,
    attempt_id: attemptRow.id,
    kst_date: kstDate,
  });
});
