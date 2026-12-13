import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "./review-worker.mjs";

const version = "a".repeat(64);
const cloud = "https://review.example.test";
const params = `?build=approved-build&version=${version}`;
const detail = "/static-data/problems/12.json";
const token = { Authorization: "Bearer fixture.header.signature" };

function setup(t, rpc, data = { id: 12, _review_build_id: "approved-build", _review_version: version, _answer: { value: 7 } }) {
  const auth = t.mock.method(globalThis, "fetch", rpc);
  const assets = t.mock.fn(async () => Response.json(data));
  const env = {
    ASSETS: { fetch: assets },
    REVIEW_SUPABASE_URL: "https://db.example.test",
    REVIEW_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture",
  };
  return {
    request: (path, headers, method = "GET", body) => worker.fetch(new Request(cloud + path, { headers, method, body }), env),
    auth, assets, env,
  };
}

test("requires reviewer authorization before reading the detail asset", async t => {
  const { request, auth, assets } = setup(t, async () => Response.json(false));
  assert.equal((await request(detail + params)).status, 401);
  assert.equal((await request(detail + params, { Authorization: "Bearer sb_publishable_fixture" })).status, 401);
  assert.equal((await request(detail, token)).status, 400);
  assert.equal(auth.mock.callCount(), 0);
  assert.equal((await request(detail + params, token)).status, 403);
  assert.equal(assets.mock.callCount(), 0);
});

test("checks the exact registered version and serves the answer with private cache headers", async t => {
  const { request, auth, assets } = setup(t, async () => Response.json(true));
  const response = await request(detail + params, token);
  assert.deepEqual((await response.json())._answer, { value: 7 });
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  const [url, options] = auth.mock.calls[0].arguments;
  assert.equal(url.href, "https://db.example.test/rest/v1/rpc/review_can_read_detail");
  assert.equal(options.headers.Authorization, token.Authorization);
  assert.equal(options.redirect, "error");
  assert.deepEqual(JSON.parse(options.body), {
    target_build_id: "approved-build", target_static_id: 12, target_version: version,
  });
  const [assetRequest] = assets.mock.calls[0].arguments;
  assert.equal(assetRequest.url, cloud + detail);
  assert.equal(assetRequest.headers.get("Authorization"), null);
});

test("does not expose the underlying asset when permission checking fails or the build differs", async t => {
  let outage = true;
  const { request, assets } = setup(t, async () => outage ? new Response(null, { status: 503 }) : Response.json(true),
    { id: 12, _review_build_id: "other-build", _review_version: version, _answer: { value: "private" } });
  assert.equal((await request(detail + params, token)).status, 503);
  assert.equal(assets.mock.callCount(), 0);
  outage = false;
  const response = await request(detail + params, token);
  assert.equal(response.status, 409);
  assert.equal(await response.text(), "");
});

test("keeps the manifest public and declines paths outside the review asset contract", async t => {
  const { request, auth, assets } = setup(t, async () => Response.json(false), { build_id: "approved-build", items: [] });
  assert.equal((await request("/static-data/review-manifest.json")).status, 200);
  assert.equal((await request("/student-changes/12.json")).status, 404);
  assert.equal((await request("/static-data/problems/12")).status, 404);
  assert.equal((await request("/static-data/problems/%31%32.json")).status, 404);
  assert.equal((await request(detail + params, token, "POST")).status, 405);
  assert.equal(auth.mock.callCount(), 0);
  assert.equal(assets.mock.callCount(), 1);
});

const reviewerId = "f00276ca-8b14-44c3-bdc6-598da3693671";
const png = Buffer.from(
  "89504e470d0a1a0a0000000d4948445200000001000000010804000000b51c0c020000000b4944415478da6364f80f00010501012718e3660000000049454e44ae426082",
  "hex",
);
const imageHeaders = { ...token, "Content-Type": "image/png" };
const attachment = "/api/review-screenshots/assignments/42?container_width=390&viewport_width=390&viewport_height=844&device_pixel_ratio=2";

function r2Bucket() {
  const objects = new Map();
  return {
    objects,
    get: async (key) => objects.has(key) ? { body: objects.get(key) } : null,
    put: async (key, bytes, options) => {
      if (options?.onlyIf?.etagDoesNotMatch === "*" && objects.has(key)) return null;
      objects.set(key, bytes);
      return {};
    },
    delete: async (key) => objects.delete(key),
  };
}

test("stores reviewer uploads in R2, enforces screenshot RLS, and deletes by record", async t => {
  let allow = false;
  let row;
  const { request, env, auth } = setup(t, async (url, options) => {
    assert.equal(options.headers.Authorization, token.Authorization);
    if (url.pathname.endsWith("/review_assignments")) return Response.json(allow ? [{ reviewer_id: reviewerId }] : []);
    if (url.pathname.endsWith("/review_screenshots")) return Response.json(allow && row ? [row] : []);
    if (url.pathname.endsWith("/review_add_screenshot")) {
      const params = JSON.parse(options.body);
      assert.equal(params.assignment_id, 42);
      assert.equal(params.p_layout_type, "mobile");
      assert.equal(params.p_dpr, 2);
      assert.match(params.p_storage_path, new RegExp(`^${reviewerId}/42/r2-.*\\.png$`));
      row = { id: 60, storage_path: params.p_storage_path };
      return Response.json(row);
    }
    assert.ok(url.pathname.endsWith("/review_delete_screenshot"));
    assert.deepEqual(JSON.parse(options.body), { screenshot_id: 60 });
    const path = row.storage_path;
    row = undefined;
    return Response.json(path);
  });
  env.REVIEW_SCREENSHOTS = r2Bucket();
  assert.equal((await request(attachment, {}, "POST", png)).status, 401);
  assert.equal(auth.mock.callCount(), 0);
  assert.equal((await request(attachment, imageHeaders, "POST", png)).status, 404);
  assert.equal(env.REVIEW_SCREENSHOTS.objects.size, 0);
  allow = true;
  assert.equal((await request(attachment, imageHeaders, "POST", Buffer.from("<html>"))).status, 400);
  assert.equal((await request(attachment, imageHeaders, "POST", Buffer.alloc(1_572_865))).status, 400);
  const uploaded = await request(attachment, imageHeaders, "POST", png);
  assert.equal(uploaded.status, 201);
  assert.deepEqual(await uploaded.json(), row);
  const imagePath = "/api/review-screenshots/images/60";
  allow = false;
  assert.equal((await request(imagePath, token)).status, 404);
  assert.equal((await request(imagePath, token, "DELETE")).status, 404);
  allow = true;
  const response = await request(imagePath, token);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), png);
  assert.equal((await request(imagePath, token, "DELETE")).status, 204);
  assert.equal(env.REVIEW_SCREENSHOTS.objects.size, 0);
});

test("removes an R2 upload when Supabase rejects the attachment", async t => {
  const { request, env } = setup(t, async (url) => url.pathname.endsWith("/review_assignments")
    ? Response.json([{ reviewer_id: reviewerId }])
    : Response.json({ message: "review_screenshot_limit" }, { status: 400 }));
  env.REVIEW_SCREENSHOTS = r2Bucket();
  const response = await request(attachment, imageHeaders, "POST", png);
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { message: "review_screenshot_limit" });
  assert.equal(env.REVIEW_SCREENSHOTS.objects.size, 0);
});

test("exposes the editor storage route only to the shared server secret", async t => {
  const { request, env, auth } = setup(t, async () => assert.fail("Storage calls do not use the reviewer API"));
  env.REVIEW_SCREENSHOTS = r2Bucket();
  env.REVIEW_SCREENSHOT_R2_TOKEN = "server-fixture-secret";
  const path = `/api/review-screenshots/storage/${reviewerId}/42/r2-2a83e816-e51d-4c45-8ec3-cc32d3f9f092.png`;
  const credentials = { Authorization: "Bearer server-fixture-secret", "Content-Type": "image/png" };
  assert.equal((await request(path, token)).status, 401);
  assert.equal((await request(path, imageHeaders, "PUT", png)).status, 401);
  assert.equal((await request(path, credentials, "PUT", png)).status, 201);
  assert.equal((await request(path, credentials, "PUT", png)).status, 409);
  assert.equal((await request(path, credentials)).status, 200);
  assert.equal((await request(path, credentials, "DELETE")).status, 204);
  assert.equal((await request(path, credentials)).status, 404);
  assert.equal(auth.mock.callCount(), 0);
});
