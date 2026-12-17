import type { SupabaseClient } from "@supabase/supabase-js";
import {
  captureProblemRenderSnapshot,
  computeRenderSnapshotHash,
  type ProblemRenderSnapshot,
  type RenderSnapshotProblemMeta,
} from "@modu/student-renderer";

export type ReviewRenderSnapshotStage = "before" | "after" | "manual";

export interface ReviewRenderSnapshotRecord {
  id: number;
  review_id: number;
  stage: ReviewRenderSnapshotStage;
  layout_type: ProblemRenderSnapshot["viewport"]["layout_type"];
  container_width: number;
  snapshot_hash: string;
  created_at: string;
}

/**
 * Captures the live rendered layout geometry from `.modu-student-problem-view`
 * and stores it in `public.review_render_snapshots` via RPC.
 * Fails softly (returns null) when the migration is not yet applied so existing
 * review submission and screenshot workflows remain unaffected.
 */
export async function captureAndSaveRenderSnapshot(
  client: SupabaseClient,
  assignmentId: number,
  targetElement: HTMLElement,
  stage: ReviewRenderSnapshotStage,
  problemMeta?: RenderSnapshotProblemMeta,
): Promise<ReviewRenderSnapshotRecord | null> {
  try {
    if (typeof client?.rpc !== "function") return null;
    const snapshot = captureProblemRenderSnapshot(targetElement, { problemMeta });
    const snapshotHash = computeRenderSnapshotHash(snapshot);
    const { data, error } = await client.rpc("review_save_render_snapshot", {
      assignment_id: assignmentId,
      p_stage: stage,
      p_layout_type: snapshot.viewport.layout_type,
      p_container_width: snapshot.viewport.container_width,
      p_snapshot_hash: snapshotHash,
      p_snapshot: snapshot,
      p_metrics: snapshot.metrics,
    });
    if (error || !data) return null;
    return data as ReviewRenderSnapshotRecord;
  } catch {
    return null;
  }
}
