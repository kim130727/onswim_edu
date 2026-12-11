import { useEffect, useState } from "react";
import { loadStudioProblemGroups, type StudioProblemGroup } from "../api/studioApi";

export function StudioProblemGroupSelect({ id, onChange }: { id: number | null; onChange: (id: number | null) => void }) {
  const [groups, setGroups] = useState<StudioProblemGroup[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function load(offset = 0) {
    setBusy(true);
    setError(false);
    try {
      const page = await loadStudioProblemGroups(true, offset);
      setGroups(previous => offset ? [...previous, ...page.items] : page.items);
      setNext(page.next_offset);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void load(); }, []);

  return <>
    <label>문항 그룹<select aria-label="문항 그룹" value={id ?? ""} disabled={busy}
      onChange={event => onChange(event.target.value ? Number(event.target.value) : null)}>
      <option value="">그룹 미지정</option>
      {id && !groups.some(group => group.id === id) && <option value={id}>이전에 선택한 그룹</option>}
      {groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
    </select></label>
    {error && <p role="alert">문항 그룹을 불러오지 못했습니다.</p>}
    <button type="button" disabled={busy} onClick={() => void load()}>그룹 목록 새로고침</button>
    {next !== null && <button type="button" disabled={busy} onClick={() => void load(next)}>다음 그룹 보기</button>}
  </>;
}
