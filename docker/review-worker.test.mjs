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
    request: (path, headers, method = "GET") => worker.fetch(new Request(cloud + path, { headers, method }), env),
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
