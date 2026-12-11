import { useState } from "react";
import {
  addStudioProblemGroupMember, createStudioProblemGroup, loadStudioProblemGroupMembers, loadStudioProblemGroups,
  removeStudioProblemGroupMember, searchStudioCatalog, setStudioProblemGroupActive,
  type StudioCatalogItem, type StudioProblemGroup, type StudioProblemGroupMember,
} from "../api/studioApi";

export function StudioProblemGroupsPanel() {
  const [groups, setGroups] = useState<StudioProblemGroup[] | null>(null);
  const [nextGroup, setNextGroup] = useState<number | null>(null);
  const [active, setActive] = useState(true);
  const [group, setGroup] = useState<StudioProblemGroup>();
  const [members, setMembers] = useState<StudioProblemGroupMember[]>([]);
  const [nextMember, setNextMember] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [keyword, setKeyword] = useState("");
  const [matches, setMatches] = useState<StudioCatalogItem[] | null>(null);
  const [searchPage, setSearchPage] = useState<{ query: string; next: number | null }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function listGroups(isActive = active, offset = 0) {
    const page = await loadStudioProblemGroups(isActive, offset);
    setGroups(previous => offset ? [...(previous ?? []), ...page.items] : page.items);
    setNextGroup(page.next_offset);
    setActive(isActive);
  }

  async function listMembers(selected: StudioProblemGroup, offset = 0) {
    const page = await loadStudioProblemGroupMembers(selected.id, offset);
    setMembers(previous => offset ? [...previous, ...page.items] : page.items);
    setNextMember(page.next_offset);
    setGroup(selected);
  }

  async function searchMembers(query: string, offset = 0) {
    const page = await searchStudioCatalog(new URLSearchParams({ q: query, offset: String(offset), limit: "15" }));
    setMatches(previous => offset ? [...(previous ?? []), ...page.items] : page.items);
    setSearchPage({ query, next: page.next_offset });
  }

  return <section className="editor-review-panel" aria-label="Studio 문항 그룹">
    <details onToggle={event => {
      if (event.currentTarget.open && !groups && !busy) void run(() => listGroups());
    }}>
      <summary>Studio 문항 그룹</summary>
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">문항 그룹을 처리 중입니다.</p>}
      <form onSubmit={event => {
        event.preventDefault();
        void run(async () => {
          const created = await createStudioProblemGroup(name.trim());
          setName("");
          setMatches(null);
          setSearchPage(undefined);
          await listGroups(created.active);
          await listMembers(created);
        });
      }}>
        <label>그룹 이름<input value={name} onChange={event => setName(event.target.value)} maxLength={120} /></label>
        <button disabled={busy || !name.trim()}>그룹 만들기</button>
      </form>
      <label>그룹 상태<select value={active ? "active" : "archived"} disabled={busy} onChange={event => {
        const isActive = event.target.value === "active";
        void run(async () => {
          await listGroups(isActive);
          setGroup(undefined);
        });
      }}>
        <option value="active">사용 중</option>
        <option value="archived">보관</option>
      </select></label>
      {!groups && !busy && <button type="button" onClick={() => void run(() => listGroups())}>그룹 목록 다시 확인</button>}
      {groups?.map(item => <button key={item.id} type="button" aria-pressed={group?.id === item.id} disabled={busy}
        onClick={() => void run(async () => {
          await listMembers(item);
          setMatches(null);
          setSearchPage(undefined);
        })}>{item.name}</button>)}
      {nextGroup !== null && <button type="button" disabled={busy} onClick={() => void run(() => listGroups(active, nextGroup))}>
        다음 그룹 보기
      </button>}
      {group && <>
        <h3>{group.name}</h3>
        {!group.active && <p>이 그룹을 복원하면 기존 그룹 배정도 다시 적용됩니다.</p>}
        <button type="button" disabled={busy} onClick={() => void run(async () => {
          const updated = await setStudioProblemGroupActive(group.id, !group.active);
          await listGroups(updated.active);
          setGroup(updated);
        })}>{group.active ? "그룹 보관" : "그룹 복원"}</button>
        {members.length === 0 && <p>이 그룹에 등록된 문항이 없습니다.</p>}
        {members.map(member => <article className="editor-review-record" key={member.id}>
          <span>{member.title}</span>
          <button aria-label={`${member.title} 그룹에서 제외`} type="button" disabled={busy} onClick={() => void run(async () => {
            await removeStudioProblemGroupMember(group.id, member.id);
            await listMembers(group);
          })}>그룹에서 제외</button>
        </article>)}
        {nextMember !== null && <button type="button" disabled={busy} onClick={() => void run(() => listMembers(group, nextMember))}>
          다음 문항 보기
        </button>}
        <form onSubmit={event => {
          event.preventDefault();
          void run(() => searchMembers(keyword.trim()));
        }}>
          <label>추가할 문항 검색<input type="search" value={keyword} onChange={event => setKeyword(event.target.value)} maxLength={150} /></label>
          <button disabled={busy || !keyword.trim()}>문항 검색</button>
        </form>
        {matches?.length === 0 && <p>검색 조건에 맞는 문항이 없습니다.</p>}
        {matches?.map(item => <article className="editor-review-record" key={item.editor_id}>
          <span>{item.title}</span>
          <button aria-label={`${item.title} 그룹에 추가`} type="button" disabled={busy} onClick={() => void run(async () => {
            await addStudioProblemGroupMember(group.id, item.editor_id);
            await listMembers(group);
          })}>그룹에 추가</button>
        </article>)}
        {searchPage && searchPage.next !== null && <button type="button" disabled={busy}
          onClick={() => void run(() => searchMembers(searchPage.query, searchPage.next ?? 0))}>다음 검색 결과 보기</button>}
      </>}
    </details>
  </section>;
}
