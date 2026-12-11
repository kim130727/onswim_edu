const detailPath = /^\/static-data\/problems\/([1-9]\d*)\.json$/;
const publicAsset = /^(?:\/index\.html|\/assets\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*|\/static-data\/(?:review-manifest\.json|release\.json|(?:catalog|problems)-[a-z][a-z0-9-]{0,15}\.json|assets\/[a-f0-9]{64}))$/;
const buildId = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/;
const revision = /^[a-f0-9]{64}$/;
const bearer = /^Bearer [a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+$/i;

function privateResponse(status, body = null) {
  return new Response(body, { status, headers: {
    "Cache-Control": "private, no-store",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  } });
}

async function checkAccess(env, authorization, params) {
  try {
    const origin = new URL(env.REVIEW_SUPABASE_URL);
    if (origin.protocol !== "https:" || !env.REVIEW_SUPABASE_PUBLISHABLE_KEY) return 503;
    const response = await fetch(new URL("/rest/v1/rpc/review_can_read_detail", origin), {
      method: "POST",
      headers: {
        apikey: env.REVIEW_SUPABASE_PUBLISHABLE_KEY,
        Authorization: authorization,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(params),
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 401 || response.status === 403) return response.status;
    if (!response.ok) return 503;
    return await response.json() === true ? 200 : 403;
  } catch {
    return 503;
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") return privateResponse(405);
    const path = url.pathname;
    if (publicAsset.test(path)) return env.ASSETS.fetch(request);
    const match = detailPath.exec(path);
    if (!match) {
      // Only forward known public paths. Send other navigation to the app shell
      // without forwarding an alternate URL for a protected asset.
      if (path === "/" || (!path.includes("%") && !path.startsWith("/static-data/") && request.headers.get("Accept")?.includes("text/html"))) {
        return env.ASSETS.fetch(new Request(new URL("/index.html", url), { method: request.method }));
      }
      return privateResponse(404);
    }

    const authorization = request.headers.get("Authorization") ?? "";
    if (!bearer.test(authorization)) return privateResponse(401);
    const build = url.searchParams.get("build") ?? "";
    const version = url.searchParams.get("version") ?? "";
    const id = Number(match[1]);
    if (!buildId.test(build) || !revision.test(version) || !Number.isSafeInteger(id)) return privateResponse(400);

    const status = await checkAccess(env, authorization, {
      target_build_id: build, target_static_id: id, target_version: version,
    });
    if (status !== 200) return privateResponse(status);

    const asset = await env.ASSETS.fetch(new Request(new URL(path, url)));
    if (!asset.ok || !asset.headers.get("Content-Type")?.includes("application/json")) return privateResponse(404);
    const raw = await asset.text();
    try {
      const problem = JSON.parse(raw);
      if (problem.id !== id || problem._review_build_id !== build || problem._review_version !== version) {
        return privateResponse(409);
      }
    } catch {
      return privateResponse(404);
    }
    return privateResponse(200, request.method === "HEAD" ? null : raw);
  },
};
