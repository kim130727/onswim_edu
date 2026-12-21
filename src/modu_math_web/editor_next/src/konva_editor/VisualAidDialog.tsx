import { useEffect, useRef, useState } from "react";
import { aidError, aidNames, visualAidImage, type VisualAid } from "@modu/student-renderer";
import "./visual-aids.css";

export function VisualAidDialog({ initial, editing, onApply, onClose }: {
  initial: VisualAid;
  editing: boolean;
  onApply: (aid: VisualAid) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [aid, setAid] = useState(initial);
  const error = aidError(aid);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const numberField = (label: string, value: number, change: (v: number) => void, step = 1) =>
    <label>{label}<input type="number" step={step} required value={Number.isFinite(value) ? value : ""}
      onChange={e => change(e.currentTarget.valueAsNumber)} /></label>;
  const toggle = (label: string, checked: boolean, change: (v: boolean) => void) =>
    <label className="aid-toggle"><input type="checkbox" checked={checked} onChange={e => change(e.target.checked)} />{label}</label>;
  const title = aidNames[aid.kind] + (editing ? " 수정" : " 추가");
  return <dialog className="aid-dialog" ref={ref} aria-label={title} onCancel={onClose}
    onKeyDown={e => e.stopPropagation()}>
    <form onSubmit={e => { e.preventDefault(); if (!error) onApply(aid); }}>
      <h2>{title}</h2>
      <div className="aid-workspace">
        <div className="aid-preview">
          {error ? <p role="alert">{error}</p> : <img alt={aidNames[aid.kind] + " 미리보기"} src={visualAidImage(aid).src} />}
        </div>
        <div className="aid-controls">
          {aid.kind === "decimal" && <>
            <label>나누기<select value={aid.places} onChange={e => setAid({ ...aid, places: e.target.value === "1" ? 1 : 2 })}>
              <option value="1">10칸 · 소수 첫째 자리</option><option value="2">100칸 · 소수 둘째 자리</option>
            </select></label>
            {numberField("소수 (0~1)", aid.value, value => setAid({ ...aid, value }), aid.places === 1 ? 0.1 : 0.01)}
            {toggle("아래에 소수 표시", aid.showValue, showValue => setAid({ ...aid, showValue }))}
          </>}
          {aid.kind === "ruler" && <>
            {numberField("자 길이 (cm)", aid.length, length => setAid({ ...aid, length }))}
            {toggle("1 mm 눈금 표시", aid.millimeters, millimeters => setAid({ ...aid, millimeters }))}
            {toggle("위에 선분 표시", aid.segment !== null, show => setAid({ ...aid, segment: show ? aid.length : null }))}
            {aid.segment !== null && numberField("선분 길이 (cm)", aid.segment, segment => setAid({ ...aid, segment }), aid.millimeters ? 0.1 : 1)}
            <small>눈금 읽기용입니다. 화면에서 보이는 길이는 확대 배율에 따라 달라집니다.</small>
          </>}
          {aid.kind === "clock" && <>
            {numberField("시 (1~12)", aid.hour, hour => setAid({ ...aid, hour }))}
            {numberField("분 (0~59)", aid.minute, minute => setAid({ ...aid, minute }))}
            {toggle("시각 숫자 표시", aid.numbers, numbers => setAid({ ...aid, numbers }))}
          </>}
          {aid.kind === "bars" && <>
            <label>단위<input value={aid.unit} maxLength={6} onChange={e => setAid({ ...aid, unit: e.target.value })}/></label>
            {toggle("막대 위에 값 표시", aid.showValue, showValue => setAid({ ...aid, showValue }))}
            {aid.entries.map((row, i) => {
              const update = (next: typeof row) => setAid({ ...aid, axisMax: undefined, entries: aid.entries.map((v, j) => i === j ? next : v) });
              return <div className="aid-row" key={i}>
                <label>항목 {i + 1}<input required maxLength={6} value={row.label} onChange={e => update({ ...row, label: e.target.value })}/></label>
                {numberField(`값 ${i + 1}`, row.value, value => update({ ...row, value }))}
                <button type="button" aria-label={`항목 ${i + 1} 삭제`} disabled={aid.entries.length <= 2}
                  onClick={() => setAid({ ...aid, axisMax: undefined, entries: aid.entries.filter((_, j) => j !== i) })}>−</button>
              </div>;
            })}
            <button type="button" disabled={aid.entries.length >= 8}
              onClick={() => setAid({ ...aid, axisMax: undefined, entries: [...aid.entries, { label: "", value: 0 }] })}>항목 추가</button>
          </>}
          {aid.kind === "fraction" && <>
            <label>모양<select value={aid.layout} onChange={e => setAid({ ...aid, layout: e.target.value === "circle" ? "circle" : "bar" })}>
              <option value="bar">막대형</option><option value="circle">원형</option>
            </select></label>
            {numberField("분자", aid.numerator, numerator => setAid({ ...aid, numerator }))}
            {numberField("분모 (2~12)", aid.denominator, denominator => setAid({ ...aid, denominator }))}
            {toggle("아래에 분수 표시", aid.showLabel, showLabel => setAid({ ...aid, showLabel }))}
          </>}
          {aid.kind === "numberLine" && <>
            {numberField("최솟값", aid.min, min => setAid({ ...aid, min }))}
            {numberField("최댓값", aid.max, max => setAid({ ...aid, max }))}
            {numberField("큰 눈금 간격", aid.step, step => setAid({ ...aid, step }))}
            {numberField("작은 눈금 분할 (1~5)", aid.subdivisions, subdivisions => setAid({ ...aid, subdivisions }))}
            {toggle("눈금 숫자 표시", aid.showLabels, showLabels => setAid({ ...aid, showLabels }))}
            {toggle("점 표시", aid.marker !== null, show => setAid({ ...aid, marker: show ? aid.min : null }))}
            {aid.marker !== null && numberField("점 위치", aid.marker, marker => setAid({ ...aid, marker }), aid.step / Math.max(1, aid.subdivisions))}
          </>}
          {(aid.kind === "band" || aid.kind === "pie") && <>
            {toggle("백분율(%) 표시", aid.showPercent, showPercent => setAid({ ...aid, showPercent }))}
            {aid.entries.map((row, i) => {
              const update = (next: typeof row) => setAid({ ...aid, entries: aid.entries.map((v, j) => i === j ? next : v) });
              return <div className="aid-row" key={i}>
                <label>항목 {i + 1}<input required maxLength={6} value={row.label} onChange={e => update({ ...row, label: e.target.value })}/></label>
                {numberField(`비율(%) ${i + 1}`, row.value, value => update({ ...row, value }))}
                <button type="button" aria-label={`항목 ${i + 1} 삭제`} disabled={aid.entries.length <= 2}
                  onClick={() => setAid({ ...aid, entries: aid.entries.filter((_, j) => j !== i) })}>−</button>
              </div>;
            })}
            <button type="button" disabled={aid.entries.length >= 6}
              onClick={() => setAid({ ...aid, entries: [...aid.entries, { label: "", value: 10 }] })}>항목 추가</button>
            <small>모든 항목 비율의 합계가 100%가 되도록 입력하세요.</small>
          </>}
        </div>
      </div>
      <footer><button type="button" onClick={onClose}>취소</button>
        <button type="submit" disabled={!!error}>{editing ? "수정 적용" : "캔버스에 추가"}</button></footer>
    </form>
  </dialog>;
}
