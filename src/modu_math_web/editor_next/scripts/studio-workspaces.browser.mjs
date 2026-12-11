import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { chromium } from "playwright";

const base = process.env.MODU_EDITOR_TEST_URL ?? "http://127.0.0.1:5174/static/editor_next/konva_assets/";
const chrome = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = await chromium.launch(existsSync(chrome) ? { executablePath: chrome } : {});
const editorId = "ko/P3_1_01_00040_15621.dsl.py";
const fixture = new URL("../../../../tests/fixtures/problems/ko/P3_1_01_00040_15621", import.meta.url);
const artifacts = Object.fromEntries([
  ["semantic", "semantic"], ["solvable", "solvable.v1.2"], ["layout", "layout"], ["renderer", "renderer"],
].map(([key, suffix]) => [key, JSON.parse(readFileSync(new URL(`${fixture.href}.${suffix}.json`), "utf8"))]));
const submissions = [{ editor_id: editorId, revision: 2, reason: "글자 위치 조정" }];

async function open({ width, admin, workflow = false }) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  let draft = null;
  let status = null;
  let scopeGrant = null;
  let problemGroup = null;
  let groupMember = null;
  let lease = null;
  await page.route(url => url.pathname.startsWith("/api/"), route => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (path.endsWith("/reviews/summary/")) return route.fulfill({ json: { admin, items: {} } });
    if (path.endsWith("/reviews/admin/")) return route.fulfill({ json: { reviewers: [], items: [] } });
    if (path.endsWith("/studio/capabilities/")) {
      return route.fulfill({ json: { can_review: admin, can_decide: admin, assets_enabled: false } });
    }
    if (path.endsWith("/studio/admin/releases/")) {
      return route.fulfill({ json: { items: [{
        build_id: "rollback-check", manifest_version: "f".repeat(64), restores_build_id: "prior-check",
        problem_count: 2, review_problem_count: 1, prepared_at: "2026-12-11T05:00:00Z",
        web_prepared_at: null, student_applied_at: "2026-12-11T05:03:00Z", review_registered_at: null,
        student_web_verified_at: null, student_web_url: "",
      }], next_offset: null } });
    }
    if (path.endsWith("/assignment-users/")) {
      return route.fulfill({ json: { items: [{ id: 31, username: "test-teacher" }] } });
    }
    if (path.endsWith("/unit-options/")) {
      return route.fulfill({ json: { items: [{ unit: "unit:1:01:덧셈", label: "덧셈" }] } });
    }
    if (path.endsWith("/problem-groups/")) {
      if (method === "POST") {
        assert.deepEqual(route.request().postDataJSON(), { name: "보충 문항" });
        problemGroup = { id: 12, name: "보충 문항", active: true };
        return route.fulfill({ status: 201, json: problemGroup });
      }
      return route.fulfill({ json: { items: problemGroup ? [problemGroup] : [], next_offset: null } });
    }
    if (path.endsWith("/problem-groups/12/members/")) {
      if (method === "POST") {
        assert.deepEqual(route.request().postDataJSON(), { editor_id: editorId });
        groupMember = { id: 15, title: "연습 자료", source_path: editorId };
        return route.fulfill({ status: 204 });
      }
      return route.fulfill({ json: { items: groupMember ? [groupMember] : [], next_offset: null } });
    }
    if (path.endsWith("/problem-groups/12/members/15/") && method === "DELETE") {
      groupMember = null;
      return route.fulfill({ status: 204 });
    }
    if (path.endsWith("/studio/catalog/")) {
      return route.fulfill({ json: { items: [{ editor_id: editorId, title: "연습 자료" }], next_offset: null } });
    }
    if (path.endsWith("/scope-assignments/")) {
      if (method === "POST") {
        const scope = route.request().postDataJSON();
        assert.deepEqual(scope, { user_id: 31, role: "reviewer", subject: "math", grade: 3, language: "ko", unit: "unit:1:01:덧셈", group_id: 12 });
        scopeGrant = { id: 2, user__username: "test-teacher", group__name: "보충 문항", group__active: true, ...scope };
        return route.fulfill({ json: scopeGrant });
      }
      return route.fulfill({ json: { items: scopeGrant ? [scopeGrant] : [], next_offset: null } });
    }
    if (path.endsWith("/scope-assignments/2/") && method === "DELETE") {
      scopeGrant = null;
      return route.fulfill({ status: 204 });
    }
    if (path.startsWith("/api/editor/reviews/problems/")) {
      return route.fulfill({ json: { records: [], published: null, ready: false } });
    }
    if (workflow && path.endsWith(`/problems/${editorId}/`)) {
      return route.fulfill({ json: { problem_id: editorId, ...artifacts } });
    }
    if (workflow && path.endsWith("/draft/")) {
      if (method === "PATCH") {
        const change = route.request().postDataJSON();
        assert.equal(change.expected_version, null);
        assert.ok(change.patches.length > 0);
        draft = { version: "test-draft", parent_revision: 1, artifacts };
        return route.fulfill({ json: draft });
      }
      return route.fulfill({ json: { approved_revision: 1, approved: artifacts, draft } });
    }
    if (workflow && path.endsWith("/draft-preview/")) {
      return route.fulfill({ json: { problem_id: "draft", revision: "test-draft", prompt: "저장된 Studio 초안 문제" } });
    }
    if (workflow && path.endsWith("/edit-lease/")) {
      if (method === "PUT") lease = { username: "editor", expires_at: new Date(Date.now() + 60_000).toISOString(), mine: true };
      if (method === "DELETE") {
        lease = null;
        return route.fulfill({ status: 204 });
      }
      return route.fulfill({ json: { lease } });
    }
    if (workflow && path.endsWith("/revisions/")) {
      if (method === "POST") {
        assert.equal(route.request().postDataJSON().expected_version, "test-draft");
        status = "committed";
        return route.fulfill({ status: 201, json: { revision: 2 } });
      }
      return route.fulfill({ json: { items: status ? [{ revision: 2, status, reason: "글자 위치 조정" }] : [] } });
    }
    if (workflow && path.endsWith("/submit/")) {
      status = "submitted";
      return route.fulfill({ json: { revision: 2, status } });
    }
    if (workflow && path.endsWith("/review-queue/")) return route.fulfill({ json: { items: submissions } });
    if (workflow && path.endsWith("/comparison/")) return route.fulfill({
      json: { status: "submitted", approved_base: 1, current_approved: 1, can_decide: admin, approved: artifacts, candidate: artifacts },
    });
    if (workflow && path.endsWith("/preview/")) {
      return route.fulfill({ json: {
        approved: { problem_id: "approved", prompt: "승인된 학생 문제" },
        candidate: { problem_id: "candidate", prompt: "변경된 학생 문제" },
      } });
    }
    if (workflow && path.endsWith("/decision/")) {
      assert.deepEqual(route.request().postDataJSON(), { decision: "approve", reason: "검증 완료", expected_approved: 1 });
      return route.fulfill({ json: { status: "approved" } });
    }
    return route.fulfill({ json: { problems: [] } });
  });
  return page;
}

try {
  const desktop = await open({ width: 1440, admin: true });
  await desktop.goto(base);
  await desktop.getByText("문제 스튜디오", { exact: true }).waitFor();
  const workspaces = desktop.getByRole("navigation", { name: "온쉼에듀 Studio 작업공간" });
  assert.equal(await workspaces.count(), 0);
  await desktop.goto(new URL("?studio=1", base).href);
  const edit = workspaces.getByRole("button", { name: "편집", exact: true });
  const review = workspaces.getByRole("button", { name: "검토", exact: true });
  const admin = workspaces.getByRole("button", { name: "관리", exact: true });
  await admin.waitFor();
  assert.equal(await edit.getAttribute("aria-pressed"), "true");

  const textTool = desktop.getByRole("button", { name: "글자", exact: true });
  if (!await textTool.isVisible()) await desktop.getByRole("button", { name: "기본 요소", exact: true }).click();
  await textTool.click();
  const jsonTab = desktop.getByRole("tab", { name: "JSON", exact: true });
  await jsonTab.click();
  await desktop.getByRole("button", { name: "JSON 편집", exact: true }).click();
  const textarea = desktop.locator(".konva-json-panel textarea");
  const before = await textarea.inputValue();

  await review.click();
  assert.equal(await review.getAttribute("aria-pressed"), "true");
  await desktop.getByRole("tab", { name: "검토 기록" }).waitFor();
  await admin.click();
  await desktop.getByRole("heading", { name: "검토 관리", exact: true }).waitFor();
  const releases = desktop.getByRole("region", { name: "Studio 릴리스 기록" });
  await releases.getByText("Studio 릴리스 기록", { exact: true }).click();
  await releases.getByText("rollback-check", { exact: true }).waitFor();
  await releases.getByText("복원 기준 prior-check", { exact: true }).waitFor();
  assert.equal(await releases.getByText("확인 전", { exact: true }).count(), 3);
  const groups = desktop.getByRole("region", { name: "Studio 문항 그룹" });
  await groups.getByText("Studio 문항 그룹", { exact: true }).click();
  await groups.getByLabel("그룹 이름").fill("보충 문항");
  await groups.getByRole("button", { name: "그룹 만들기" }).click();
  await groups.getByRole("heading", { name: "보충 문항" }).waitFor();
  await groups.getByLabel("추가할 문항 검색").fill("연습 자료");
  await groups.getByRole("button", { name: "문항 검색", exact: true }).click();
  await groups.getByRole("button", { name: "연습 자료 그룹에 추가" }).click();
  await groups.getByRole("button", { name: "연습 자료 그룹에서 제외" }).waitFor();
  const scopes = desktop.getByRole("region", { name: "Studio 범위별 배정" });
  await scopes.getByText("Studio 범위별 배정", { exact: true }).click();
  await scopes.getByLabel("교사 계정 검색").fill("teacher");
  await scopes.getByRole("button", { name: "검색", exact: true }).click();
  const grant = scopes.getByRole("button", { name: "test-teacher 범위별 배정" });
  await grant.waitFor();
  assert.equal(await grant.isDisabled(), true);
  await scopes.getByLabel("배정 역할").selectOption("reviewer");
  await scopes.getByLabel("과목", { exact: true }).selectOption("math");
  await scopes.getByLabel("학년", { exact: true }).selectOption("3");
  await scopes.getByLabel("언어", { exact: true }).selectOption("ko");
  await scopes.getByLabel("단원", { exact: true }).selectOption("unit:1:01:덧셈");
  await scopes.getByLabel("문항 그룹", { exact: true }).selectOption("12");
  await grant.click();
  await scopes.getByText("수학 · 3학년 · 한국어 · 1학기 1단원 · 덧셈 · 보충 문항", { exact: true }).waitFor();
  await scopes.getByRole("button", { name: "test-teacher 배정 해제" }).click();
  await scopes.getByText("직접 배정된 사용자가 없습니다.").waitFor();
  await groups.getByRole("button", { name: "연습 자료 그룹에서 제외" }).click();
  await groups.getByText("이 그룹에 등록된 문항이 없습니다.").waitFor();
  await edit.click();
  await jsonTab.click();
  const editJson = desktop.getByRole("button", { name: "JSON 편집", exact: true });
  if (await editJson.isVisible()) await editJson.click();
  assert.equal(await textarea.inputValue(), before, "Workspace switching preserves the unsaved canvas");
  await desktop.close();

  const mobile = await open({ width: 390, admin: false });
  await mobile.goto(new URL("?studio=1", base).href);
  await mobile.getByRole("button", { name: "더보기", exact: true }).click();
  const mobileWorkspaces = mobile.getByRole("navigation", { name: "온쉼에듀 Studio 작업공간" });
  const mobileReview = mobileWorkspaces.getByRole("button", { name: "검토", exact: true });
  const bounds = await mobileReview.boundingBox();
  assert.ok(bounds.width >= 48 && bounds.height >= 48 && bounds.x + bounds.width <= 390);
  assert.equal(await mobileWorkspaces.getByRole("button", { name: "관리", exact: true }).count(), 0);
  await mobileReview.focus();
  await mobileReview.press("Enter");
  await mobile.getByRole("button", { name: "더보기", exact: true }).click();
  assert.equal(await mobileReview.getAttribute("aria-pressed"), "true");
  await mobile.close();

  const author = await open({ width: 1440, admin: false, workflow: true });
  await author.goto(new URL(`?studio=1&problem=${encodeURIComponent(editorId)}`, base).href);
  await author.locator(".editor-document-name").getByText("P3_1_01_00040_15621", { exact: true }).waitFor();
  const authorTextTool = author.getByRole("button", { name: "글자", exact: true });
  if (!await authorTextTool.isVisible()) await author.getByRole("button", { name: "기본 요소", exact: true }).click();
  await authorTextTool.click();
  await author.getByRole("navigation", { name: "온쉼에듀 Studio 작업공간" }).getByRole("button", { name: "검토", exact: true }).click();
  const changes = author.getByRole("region", { name: "Studio 변경 내역" });
  await changes.getByRole("button", { name: "현재 편집을 Studio 초안에 저장" }).click();
  author.on("dialog", dialog => dialog.accept());
  await changes.getByRole("button", { name: "저장된 초안 이어서 편집" }).click();
  await author.getByRole("button", { name: "Studio 초안 닫기", exact: true }).waitFor();
  await author.locator(".editor-desktop-save").click();
  await author.locator(".studio-draft-notice").filter({
    hasText: "Studio 초안 편집 중입니다. 검토 패널에서 Studio 초안에 저장해 주세요.",
  }).waitFor();
  await author.getByRole("button", { name: /풀어보기$/ }).first().click();
  await author.getByText("저장된 Studio 초안 문제", { exact: true }).waitFor();
  await author.getByRole("button", { name: "편집으로 돌아가기", exact: true }).click();
  await changes.getByLabel("변경 사유").fill("글자 위치 조정");
  await changes.getByRole("button", { name: "초안 확정" }).click();
  await changes.getByRole("button", { name: "검토 요청" }).click();
  await changes.getByText("리비전 2 · 검토 대기", { exact: true }).waitFor();
  await author.close();

  const approver = await open({ width: 1440, admin: true, workflow: true });
  await approver.goto(new URL("?studio=1", base).href);
  await approver.getByRole("navigation", { name: "온쉼에듀 Studio 작업공간" }).getByRole("button", { name: "관리", exact: true }).click();
  const queue = approver.getByRole("region", { name: "Studio 승인 대기열" });
  await queue.getByRole("button", { name: "변경 비교", exact: true }).click();
  await queue.getByRole("button", { name: "학생용 미리보기 비교", exact: true }).click();
  await queue.getByText("승인된 학생 문제", { exact: true }).waitFor();
  await queue.getByText("변경된 학생 문제", { exact: true }).waitFor();
  await queue.getByLabel("검토 사유").fill("검증 완료");
  await queue.getByRole("button", { name: "승인", exact: true }).click();
  await queue.getByText("승인했습니다. 학생용 배포는 별도 단계입니다.").waitFor();
  console.log("Studio workspaces preserve the editor at desktop and mobile widths.");
} finally {
  await browser.close();
}
