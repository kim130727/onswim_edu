import { useEffect, useState, type RefObject } from "react";
import {
  captureProblemViewScreenshot,
  MAX_REVIEW_SCREENSHOT_BYTES,
  MAX_REVIEW_SCREENSHOTS,
} from "@modu/student-renderer";
import { attachReviewScreenshot, loadReviewHistory, verdictLabels, type ReviewHistory } from "../api/reviewApi";
import { useUi } from "../editorLanguage";

export function ReviewScreenshotCapture({
  problemId,
  frame,
  problemBody,
  disabled,
  approved,
  reviewHistoryVersion,
  onAttached,
}: {
  problemId: string;
  frame: RefObject<HTMLFormElement | null>;
  problemBody: RefObject<HTMLDivElement | null>;
  disabled: boolean;
  approved: boolean;
  reviewHistoryVersion: number;
  onAttached?: () => void;
}) {
  const ui = useUi();
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<ReviewHistory>();
  const [historyError, setHistoryError] = useState("");
  const [reload, setReload] = useState(0);
  const [selectedId, setSelectedId] = useState("");
  const [phase, setPhase] = useState<"capture" | "upload">();
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setHistory(undefined);
    setHistoryError("");
    void loadReviewHistory(problemId, { force: true, signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setHistory(data); })
      .catch((reason) => {
        if (!controller.signal.aborted) setHistoryError(String(reason.message ?? reason));
      });
    return () => controller.abort();
  }, [open, problemId, reload, reviewHistoryVersion]);

  const records = history?.records?.filter((record) => (
    record.submitted_at && record.version === history.published?.version
  )) ?? [];
  const selected = records.find((record) => String(record.id) === selectedId)
    ?? (records.length === 1 ? records[0] : undefined);
  const count = selected?.screenshots?.length ?? 0;
  const readOnly = history?.read_only || history?.workflow_status === "approved" || approved;

  async function capture() {
    if (!selected || phase || disabled || readOnly || count >= MAX_REVIEW_SCREENSHOTS) return;
    setPhase("capture");
    setError("");
    setStatus("");
    try {
      const { toCanvas } = await import("html-to-image");
      await document.fonts.ready;
      const target = problemBody.current;
      const surface = frame.current;
      if (!target || !surface) throw new Error(ui("문제 화면이 아직 준비되지 않았습니다."));
      const shot = await captureProblemViewScreenshot(target, toCanvas, {
        width: surface.clientWidth,
        height: surface.clientHeight,
        backgroundColor: getComputedStyle(surface).backgroundColor,
      });
      if (shot.blob.size > MAX_REVIEW_SCREENSHOT_BYTES) {
        throw new Error(ui("스크린샷이 1.5MiB를 초과했습니다."));
      }
      setPhase("upload");
      const data = new FormData();
      data.set("image", shot.blob, `preview.${shot.extension}`);
      data.set("review_id", String(selected.id));
      data.set("container_width", String(shot.containerWidth));
      data.set("viewport_width", String(shot.viewportWidth));
      data.set("viewport_height", String(shot.viewportHeight));
      data.set("device_pixel_ratio", String(Math.min(6, Math.max(0.5, shot.devicePixelRatio))));
      await attachReviewScreenshot(problemId, data);
      setStatus(ui("검토 기록에 스크린샷을 첨부했습니다."));
      setReload((value) => value + 1);
      onAttached?.();
    } catch (reason) {
      setError((reason instanceof Error ? reason.message : String(reason)).replace(/^HTTP \d+: /, ""));
    } finally {
      setPhase(undefined);
    }
  }

  if (!open) {
    return (
      <div className="student-preview-capture">
        <button type="button" disabled={disabled || approved} onClick={() => setOpen(true)}>
          {ui("스크린샷 첨부")}
        </button>
      </div>
    );
  }

  return (
    <div className="student-preview-capture">
      {historyError ? (
        <>
          <p role="alert">{historyError}</p>
          <button type="button" onClick={() => setReload((value) => value + 1)}>{ui("다시 시도")}</button>
        </>
      ) : !history ? (
        <p role="status">{ui("검토 기록을 불러오는 중…")}</p>
      ) : readOnly ? (
        <p>{ui("이 문항은 스크린샷을 첨부할 수 없습니다.")}</p>
      ) : records.length === 0 ? (
        <p>{ui("최신 배포 버전의 검토를 먼저 저장해 주세요.")}</p>
      ) : (
        <>
          <label>
            {ui("첨부할 검토 기록")}
            <select
              value={selected?.id ?? ""}
              disabled={Boolean(phase)}
              onChange={(event) => { setSelectedId(event.target.value); setStatus(""); setError(""); }}
            >
              <option value="" disabled>{ui("검토 기록 선택")}</option>
              {records.map((record) => (
                <option key={record.id} value={record.id}>
                  {record.display_name} · {record.verdict && ui(verdictLabels[record.verdict])} · #{record.id}
                </option>
              ))}
            </select>
          </label>
          <button type="button" disabled={disabled || Boolean(phase) || !selected || count >= MAX_REVIEW_SCREENSHOTS} onClick={() => void capture()}>
            {phase === "capture" ? ui("화면 캡처 중…") : phase === "upload" ? ui("첨부 중…") : ui("현재 미리보기 캡처")}
            {selected && ` (${count}/${MAX_REVIEW_SCREENSHOTS})`}
          </button>
        </>
      )}
      {status && <p className="student-preview-review-status" role="status">{status}</p>}
      {error && <p className="student-preview-review-error" role="alert">{error}</p>}
    </div>
  );
}
