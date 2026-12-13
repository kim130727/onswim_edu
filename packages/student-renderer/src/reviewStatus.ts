export type ReviewWorkflowStatus = "open" | "fixed_pending_deploy" | "approved";
export type ReviewLightState = "approved" | "blue" | "red" | "yellow" | "green" | "none";

export function getReviewLightState({ fail, improve, pass, workflow_status }: {
  fail: number;
  improve: number;
  pass: number;
  workflow_status?: ReviewWorkflowStatus;
}): ReviewLightState {
  if (workflow_status === "approved") return "approved";
  if (workflow_status === "fixed_pending_deploy") return "blue";
  if (fail > 0) return "red";
  if (improve > 0) return "yellow";
  if (pass > 0) return "green";
  return "none";
}
