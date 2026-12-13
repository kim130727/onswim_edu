const detailPath = /^\/static-data\/problems\/([1-9]\d*)\.json$/;
const publicAsset = /^(?:\/index\.html|\/assets\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*|\/static-data\/(?:review-manifest\.json|release\.json|(?:catalog|problems)-[a-z][a-z0-9-]{0,15}\.json|assets\/[a-f0-9]{64}))$/;
const buildId = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/;
const revision = /^[a-f0-9]{64}$/;
const bearer = /^Bearer [a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+$/i;
const screenshotRoute = /^\/api\/review-screenshots\/(?:(assignments|images)\/([1-9]\d*)|storage\/([0-9a-f-]{36}\/[1-9]\d*\/r2-[0-9a-f-]{36}\.(?:webp|png)))$/;
const maxScreenshotSize = 1_572_864;

function privateResponse(status, body = null) {
  return new Response(body, { status, headers: {
    "Cache-Control": "private, no-store",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
  } });
}

async function checkAccess(env, authorization, params) {
  try {
    const response = await reviewRest(env, authorization, "rpc/review_can_read_detail", params);
    if (response.status === 401 || response.status === 403) return response.status;
    if (!response.ok) return 503;
    return await response.json() === true ? 200 : 403;
  } catch {
    return 503;
  }
}

async function reviewRest(env, authorization, path, body) {
  const origin = new URL(env.REVIEW_SUPABASE_URL);
  if (origin.protocol !== "https:" || !env.REVIEW_SUPABASE_PUBLISHABLE_KEY) throw new Error("Missing review configuration");
  return fetch(new URL(`/rest/v1/${path}`, origin), {
    method: body ? "POST" : "GET",
    headers: {
      apikey: env.REVIEW_SUPABASE_PUBLISHABLE_KEY,
      Authorization: authorization,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
}

async function canAccessScreenshotStorage(request, env) {
  const token = env.REVIEW_SCREENSHOT_R2_TOKEN;
  const authorization = request.headers.get("Authorization") ?? "";
  if (!token || !authorization.startsWith("Bearer ")) return false;
  const encoder = new TextEncoder();
  const [actual, expected] = await Promise.all([authorization.slice(7), token].map(async value =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))),
  ));
  return actual.reduce((difference, byte, index) => difference | (byte ^ expected[index]), 0) === 0;
}

async function screenshotBytes(request) {
  if (!request.body || Number(request.headers.get("Content-Length")) > maxScreenshotSize) return null;
  const reader = request.body.getReader();
  const chunks = [];
  let length = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maxScreenshotSize) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const type = request.headers.get("Content-Type");
  if (type === "image/webp" && length >= 12) {
    const view = new DataView(bytes.buffer);
    if (view.getUint32(0) === 0x52494646 && view.getUint32(8) === 0x57454250 && view.getUint32(4, true) === length - 8) {
      return { bytes, type, extension: "webp" };
    }
  }
  if (type === "image/png" && length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte)) {
    return { bytes, type, extension: "png" };
  }
  return null;
}

async function screenshotObject(bucket, key) {
  const object = await bucket.get(key);
  if (!object) return privateResponse(404);
  return new Response(object.body, { headers: {
    "Cache-Control": "private, no-store",
    "Content-Type": key.endsWith(".webp") ? "image/webp" : "image/png",
    "X-Content-Type-Options": "nosniff",
  } });
}

async function screenshotResponse(request, env, url, [, route, id, key]) {
  const bucket = env.REVIEW_SCREENSHOTS;
  const method = request.method;
  const authorization = request.headers.get("Authorization") ?? "";
  if (key) {
    if (!await canAccessScreenshotStorage(request, env)) return privateResponse(401);
    if (!bucket) return privateResponse(503);
    if (method === "GET") return screenshotObject(bucket, key);
    if (method === "DELETE") {
      await bucket.delete(key);
      return privateResponse(204);
    }
    if (method !== "PUT") return privateResponse(405);
    const image = await screenshotBytes(request);
    if (!image || !key.endsWith(`.${image.extension}`)) return privateResponse(400);
    const saved = await bucket.put(key, image.bytes, { onlyIf: { etagDoesNotMatch: "*" } });
    return privateResponse(saved ? 201 : 409);
  }

  if (!bearer.test(authorization)) return privateResponse(401);
  if (!bucket) return privateResponse(503);
  if (!Number.isSafeInteger(Number(id))) return privateResponse(400);
  if (route === "images") {
    if (method !== "GET" && method !== "DELETE") return privateResponse(405);
    const record = await reviewRest(env, authorization, `review_screenshots?id=eq.${id}&select=storage_path`);
    if (!record.ok) return privateResponse(record.status === 401 || record.status === 403 ? record.status : 503);
    const path = (await record.json())[0]?.storage_path;
    if (!path || !screenshotRoute.exec(`/api/review-screenshots/storage/${path}`)?.[3]) return privateResponse(404);
    if (method === "GET") return screenshotObject(bucket, path);
    const deleted = await reviewRest(env, authorization, "rpc/review_delete_screenshot", { screenshot_id: Number(id) });
    if (!deleted.ok) return privateResponse(deleted.status, await deleted.text());
    if (await deleted.json() !== path) return privateResponse(409);
    await bucket.delete(path);
    return privateResponse(204);
  }
  if (method !== "POST") return privateResponse(405);
  const dimensions = ["container_width", "viewport_width", "viewport_height"].map(name => Number(url.searchParams.get(name)));
  const dpr = Number(url.searchParams.get("device_pixel_ratio"));
  if (!dimensions.every(value => Number.isInteger(value) && value > 0 && value <= 10000) || !(dpr >= 0.5 && dpr <= 6)) {
    return privateResponse(400);
  }
  const assignment = await reviewRest(env, authorization, `review_assignments?id=eq.${id}&select=reviewer_id`);
  if (!assignment.ok) return privateResponse(assignment.status === 401 || assignment.status === 403 ? assignment.status : 503);
  const userId = (await assignment.json())[0]?.reviewer_id;
  if (!userId) return privateResponse(404);
  const image = await screenshotBytes(request);
  if (!image) return privateResponse(400);
  const path = `${userId}/${id}/r2-${crypto.randomUUID()}.${image.extension}`;
  await bucket.put(path, image.bytes);
  const [width, viewportWidth, viewportHeight] = dimensions;
  const saved = await reviewRest(env, authorization, "rpc/review_add_screenshot", {
    assignment_id: Number(id), p_storage_path: path, p_content_type: image.type,
    p_layout_type: width >= 960 ? "desktop" : width >= 640 ? "tablet" : "mobile",
    p_container_width: width, p_viewport_width: viewportWidth, p_viewport_height: viewportHeight,
    p_dpr: dpr, p_caption: "",
  });
  if (saved.ok) {
    const data = await saved.json();
    const record = Array.isArray(data) ? data[0] : data;
    if (!record?.id || record.storage_path !== path) return privateResponse(503);
    return privateResponse(201, JSON.stringify(record));
  }
  // A gateway error can leave the commit outcome unknown.
  if (saved.status < 500) await bucket.delete(path);
  return privateResponse(saved.status, await saved.text());
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const screenshot = screenshotRoute.exec(url.pathname);
    if (screenshot) {
      try {
        return await screenshotResponse(request, env, url, screenshot);
      } catch {
        return privateResponse(503);
      }
    }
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
