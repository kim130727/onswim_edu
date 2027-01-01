import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  AdminQualityDashboard,
  type QualityBatchSummary,
} from "../screens/admin/AdminQualityDashboard";

const sampleSummary: QualityBatchSummary = {
  problem_count: 2,
  captured_count: 2,
  effective_ms_per_capture: 81.8,
  records: [
    {
      problem_id: "S3_elem_3_008540",
      viewport: "mobile",
      status: "captured",
      elapsed_ms: 90,
      snapshot_hash: "aaaa1111",
      overlap_count: 0,
      clipped_count: 0,
      overflow_count: 0,
      verified_revision: "rev_1",
      current_revision: "rev_1",
    },
    {
      problem_id: "S3_초등_6_002783",
      viewport: "mobile",
      status: "captured",
      elapsed_ms: 110,
      snapshot_hash: "bbbb2222",
      overlap_count: 0,
      clipped_count: 2,
      overflow_count: 0,
      repair_strategy: "manual_review",
      verified_revision: "rev_1",
      current_revision: "rev_2",
    },
  ],
};

describe("AdminQualityDashboard", () => {
  it("renders summary KPIs, filters by fail status, and blocks approval on failed or version-mismatched records", () => {
    const onApprove = vi.fn();
    const onExit = vi.fn();
    render(
      <AdminQualityDashboard
        role="admin"
        locale="ko"
        initialSummary={sampleSummary}
        onApprove={onApprove}
        onExit={onExit}
      />,
    );

    expect(screen.getByText("81.8")).toBeTruthy();

    // Passing matching-version problem can be approved by admin
    const approveBtn = screen.getByRole("button", { name: "최종 승인" });
    expect((approveBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(approveBtn);
    expect(onApprove).toHaveBeenCalledTimes(1);

    // Filter to FAIL only -> shows version mismatch warning & disables approve button
    fireEvent.change(screen.getByLabelText("상태 필터"), { target: { value: "fail" } });
    expect(screen.getByText(/승인 대상 버전과 실제 검증 버전이 다릅니다/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "최종 승인" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("hides approval button for non-admin roles", () => {
    render(
      <AdminQualityDashboard
        role="reviewer"
        locale="ko"
        initialSummary={sampleSummary}
        onApprove={vi.fn()}
        onExit={vi.fn()}
      />,
    );
    expect(screen.queryByRole("button", { name: "최종 승인" })).toBeNull();
  });
});
