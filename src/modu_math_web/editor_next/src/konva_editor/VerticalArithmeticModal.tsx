import { useMemo, useState } from "react";
import {
  computeVerticalArithmeticMeta,
  type VerticalArithmeticConfig,
  type VerticalArithmeticOperator,
  type VerticalCarryMode,
} from "./verticalArithmetic";

interface VerticalArithmeticModalProps {
  open: boolean;
  onClose: () => void;
  onInsert: (config: VerticalArithmeticConfig, syncAnswers: boolean) => void;
}

export function VerticalArithmeticModal({ open, onClose, onInsert }: VerticalArithmeticModalProps) {
  const [operator, setOperator] = useState<VerticalArithmeticOperator>("+");
  const [topNumber, setTopNumber] = useState("664");
  const [bottomNumber, setBottomNumber] = useState("257");
  const [carryMode, setCarryMode] = useState<VerticalCarryMode>("auto");
  const [includeAnswerBlanks, setIncludeAnswerBlanks] = useState(true);
  const [syncAnswers, setSyncAnswers] = useState(true);
  const [labelPrefix, setLabelPrefix] = useState("");

  const config: VerticalArithmeticConfig = useMemo(
    () => ({
      operator,
      topNumber,
      bottomNumber,
      carryMode,
      includeAnswerBlanks,
      labelPrefix,
    }),
    [operator, topNumber, bottomNumber, carryMode, includeAnswerBlanks, labelPrefix],
  );

  const meta = useMemo(() => computeVerticalArithmeticMeta(config), [config]);

  if (!open) return null;

  const carryCount =
    carryMode === "none"
      ? 0
      : carryMode === "all"
        ? Math.max(0, Math.max(meta.topDigits.length, meta.bottomDigits.length) - 1)
        : meta.carryByPlaceFromRight.size;
  const answerCount = includeAnswerBlanks ? meta.resultDigits.length : 0;

  return (
    <div
      className="vertical-arith-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vertical-arith-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        className="vertical-arith-dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (!meta.valid) return;
          onInsert(config, syncAnswers);
        }}
      >
        <div className="vertical-arith-head">
          <strong id="vertical-arith-title">세로셈 교구 추가</strong>
          <button type="button" className="vertical-arith-close" onClick={onClose} aria-label="닫기">
            ×
          </button>
        </div>
        <p className="vertical-arith-desc">
          자리값 열 간격과 받아올림·정답 빈칸 크기를 고정 격자로 맞춰 흔들림 없이 배치합니다.
        </p>

        <div className="vertical-arith-grid">
          <label className="vertical-arith-field">
            <span>연산</span>
            <div className="vertical-arith-seg" role="group" aria-label="연산 기호">
              <button
                type="button"
                aria-pressed={operator === "+"}
                onClick={() => setOperator("+")}
              >
                + 덧셈
              </button>
              <button
                type="button"
                aria-pressed={operator === "-"}
                onClick={() => setOperator("-")}
              >
                − 뺄셈
              </button>
            </div>
          </label>

          <label className="vertical-arith-field">
            <span>번호 표시 (선택)</span>
            <input
              type="text"
              value={labelPrefix}
              onChange={(e) => setLabelPrefix(e.target.value)}
              placeholder="예: (1)"
              maxLength={8}
            />
          </label>

          <label className="vertical-arith-field">
            <span>윗수</span>
            <input
              type="text"
              inputMode="numeric"
              value={topNumber}
              onChange={(e) => setTopNumber(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
              placeholder="예: 664"
              autoFocus
            />
          </label>

          <label className="vertical-arith-field">
            <span>아랫수</span>
            <input
              type="text"
              inputMode="numeric"
              value={bottomNumber}
              onChange={(e) => setBottomNumber(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
              placeholder="예: 257"
            />
          </label>
        </div>

        <label className="vertical-arith-field">
          <span>{operator === "+" ? "받아올림 빈칸" : "받아내림 빈칸"}</span>
          <div className="vertical-arith-seg" role="group" aria-label="받아올림 빈칸 모드">
            <button type="button" aria-pressed={carryMode === "auto"} onClick={() => setCarryMode("auto")}>
              자동 계산
            </button>
            <button type="button" aria-pressed={carryMode === "all"} onClick={() => setCarryMode("all")}>
              윗자리 전체
            </button>
            <button type="button" aria-pressed={carryMode === "none"} onClick={() => setCarryMode("none")}>
              없음
            </button>
          </div>
        </label>

        <div className="vertical-arith-checks">
          <label>
            <input
              type="checkbox"
              checked={includeAnswerBlanks}
              onChange={(e) => setIncludeAnswerBlanks(e.target.checked)}
            />
            <span>결과 자리별 정답 빈칸 생성</span>
          </label>
          <label>
            <input
              type="checkbox"
              checked={syncAnswers}
              onChange={(e) => setSyncAnswers(e.target.checked)}
              disabled={carryCount + answerCount === 0}
            />
            <span>생성된 빈칸에 정답 자동 연결</span>
          </label>
        </div>

        {meta.valid ? (
          <div className="vertical-arith-summary">
            <strong>
              {meta.topDigits.join("")} {operator === "-" ? "−" : "+"} {meta.bottomDigits.join("")} = {meta.resultNumber}
            </strong>
            <span>
              받아올림 {carryCount}칸 · 정답 {answerCount}칸 (총 {carryCount + answerCount}칸)
            </span>
          </div>
        ) : (
          <div className="vertical-arith-error" role="alert">
            {meta.error}
          </div>
        )}

        <div className="vertical-arith-actions">
          <button type="button" onClick={onClose}>
            취소
          </button>
          <button type="submit" className="primary" disabled={!meta.valid}>
            세로셈 삽입
          </button>
        </div>
      </form>
    </div>
  );
}
