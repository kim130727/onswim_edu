import { describe, expect, it, vi } from "vitest";
import {
  fetchStudioRenderDiffPairs,
  fetchStudioReviewQueue,
  submitStudioDecision,
} from "../services/adminQualityApi";

describe("adminQualityApi", () => {
  it("fetches pending Studio review queue items with pagination", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [{ editor_id: "ko/S3_elem_3_008540.dsl.py", revision: 5, approved_revision: 4 }],
      }),
    });

    const items = await fetchStudioReviewQueue({
      limit: 25,
      offset: 0,
      baseUrl: "http://127.0.0.1:8000",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(items).toHaveLength(1);
    expect(items[0].revision).toBe(5);
    expect(mockFetch).toHaveBeenCalledWith(
      "http://127.0.0.1:8000/api/editor/studio/review-queue/?limit=25&offset=0",
      expect.objectContaining({ method: "GET", credentials: "include" }),
    );
  });

  it("enforces expected_approved and reason before calling Studio decision API", async () => {
    await expect(
      submitStudioDecision({
        editorId: "ko/prob.dsl.py",
        revision: 3,
        decision: "approve",
        reason: "   ",
      }),
    ).rejects.toThrow(/사유/);

    await expect(
      submitStudioDecision({
        editorId: "ko/prob.dsl.py",
        revision: 3,
        decision: "approve",
        reason: "ok",
      }),
    ).rejects.toThrow(/expected_approved/);

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ revision: 3, status: "approved" }),
    });

    const res = await submitStudioDecision(
      {
        editorId: "ko/S3_초등_3/prob.dsl.py",
        revision: 3,
        decision: "approve",
        expectedApproved: 2,
        reason: "품질 검증 통과",
      },
      { baseUrl: "http://127.0.0.1:8000", fetchImpl: mockFetch as unknown as typeof fetch },
    );

    expect(res).toEqual({ revision: 3, status: "approved" });
    expect(mockFetch).toHaveBeenCalledWith(
      "http://127.0.0.1:8000/api/editor/studio/problems/ko/S3_%EC%B4%88%EB%93%B1_3/prob.dsl.py/revisions/3/decision/",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ decision: "approve", reason: "품질 검증 통과", expected_approved: 2 }),
      }),
    );
  });

  it("fetches Studio render-diff-pairs with optional filters", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        available: true,
        items: [{ problem_key: "S3_elem_3_008540", language: "ko", before_layout_type: "mobile" }],
      }),
    });

    const res = await fetchStudioRenderDiffPairs({
      language: "ko",
      layoutType: "mobile",
      limit: 10,
      baseUrl: "http://127.0.0.1:8000",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(res.available).toBe(true);
    expect(res.items).toHaveLength(1);
    expect(mockFetch).toHaveBeenCalledWith(
      "http://127.0.0.1:8000/api/editor/studio/render-diff-pairs/?limit=10&offset=0&language=ko&layout_type=mobile",
      expect.objectContaining({ method: "GET", credentials: "include" }),
    );
  });
});
