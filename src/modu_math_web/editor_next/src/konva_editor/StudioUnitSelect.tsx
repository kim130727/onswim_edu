import { useEffect, useState } from "react";
import { loadStudioUnits, type StudioScope, type StudioUnit } from "../api/studioApi";

export function studioUnitLabel(unit: string) {
  const numbered = /^unit:([12]):([0-9]+):(.+)$/.exec(unit);
  if (numbered) return `${numbered[1]}학기 ${Number(numbered[2])}단원 · ${numbered[3]}`;
  const term = /^unit:term:([12]):(.+)$/.exec(unit);
  return term ? `${term[1]}학기 · ${term[2]}` : unit.replace(/^unit:other:/, "");
}

export function StudioUnitSelect({ scope, onChange }: { scope: StudioScope; onChange: (unit: string) => void }) {
  const { subject, grade, language, unit } = scope;
  const key = JSON.stringify([subject, grade, language]);
  const [result, setResult] = useState<{ key: string; items: StudioUnit[]; error?: boolean }>();
  const current = result?.key === key ? result : undefined;

  useEffect(() => {
    if (!subject || !grade) return;
    const request = new AbortController();
    void loadStudioUnits(subject, grade, language, request.signal)
      .then(({ items }) => {
        if (!request.signal.aborted) setResult({ key, items });
      })
      .catch(() => {
        if (!request.signal.aborted) setResult({ key, items: [], error: true });
      });
    return () => request.abort();
  }, [subject, grade, language, key]);

  return <>
    <label>단원<select name="unit" aria-label="단원" value={unit} disabled={!current?.items.length}
      onChange={event => onChange(event.target.value)}>
      <option value="">{!subject || !grade ? "과목과 학년을 선택하세요" : current ? "전체 단원" : "단원 불러오는 중"}</option>
      {current?.items.map(({ unit: value, label }) =>
        <option value={value} key={value}>{studioUnitLabel(value) || label}</option>)}
    </select></label>
    {current?.error && <p role="alert">단원을 불러오지 못했습니다.</p>}
  </>;
}
