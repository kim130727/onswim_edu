/* Lucian UX/UI Prompt #151 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#151 */
import { useEffect, useRef, type CSSProperties } from "react";

const dayMilliseconds = 86_400_000;
const dateLabel = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "short", timeZone: "UTC" });
export const monthNames = Array.from({ length: 12 }, (_, index) => `${index + 1}월`);

export function koreaToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Seoul",
  }).formatToParts(new Date());
  return ["year", "month", "day"].map((type) => parts.find((part) => part.type === type)?.value).join("-");
}

export function ReviewerHeatmap({ year, days, selected, onSelect }: {
  year: number;
  days: ReadonlyMap<string, number>;
  selected: string;
  onSelect: (day: string) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const highlighted = useRef<HTMLElement>(null);
  const start = Date.UTC(year, 0, 1);
  const length = (Date.UTC(year + 1, 0, 1) - start) / dayMilliseconds;
  const padding = (new Date(start).getUTCDay() + 6) % 7;
  const weeks = Math.ceil((padding + length) / 7);
  const today = koreaToday();
  const lastDay = today.startsWith(String(year)) ? today : `${year}-12-31`;
  const activeDay = selected || lastDay;
  const activeIndex = (Date.parse(activeDay) - start) / dayMilliseconds;
  const maxIndex = (Date.parse(lastDay) - start) / dayMilliseconds;

  useEffect(() => {
    const area = scroller.current;
    const cell = highlighted.current;
    if (!area || !cell) return;
    function revealDay() {
      if (!area || !cell) return;
      const frame = area.getBoundingClientRect();
      const bounds = cell.getBoundingClientRect();
      if (bounds.left < frame.left) area.scrollLeft += bounds.left - frame.left - 5;
      if (bounds.right > frame.right) area.scrollLeft += bounds.right - frame.right + 5;
    }
    revealDay();
    const observer = new ResizeObserver(revealDay);
    observer.observe(area);
    return () => observer.disconnect();
  }, [activeDay]);

  return <div className="ux u151">
    <div className="reviewer-heat-scroll" ref={scroller}>
      <div className="reviewer-heat-calendar" style={{ "--weeks": weeks } as CSSProperties}>
        <div className="month" aria-hidden="true">
          {monthNames.map((name, index) => <span key={name} style={{
            gridColumn: Math.floor(((Date.UTC(year, index, 1) - start) / dayMilliseconds + padding) / 7) + 1,
          }}>{name}</span>)}
        </div>
        <div className="reviewer-heat-weekdays" aria-hidden="true">
          <span style={{ gridRow: 1 }}>월</span><span style={{ gridRow: 3 }}>수</span>
          <span style={{ gridRow: 5 }}>금</span><span style={{ gridRow: 7 }}>일</span>
        </div>
        <div className="heat" aria-hidden="true">
          {Array.from({ length: padding }, (_, index) => <span key={index} />)}
          {Array.from({ length }, (_, index) => {
            const date = new Date(start + index * dayMilliseconds);
            const day = date.toISOString().slice(0, 10);
            const count = days.get(day) ?? 0;
            const level = count === 0 ? 0 : count < 3 ? 1 : count < 6 ? 2 : count < 10 ? 3 : 4;
            return <i key={day} ref={day === activeDay ? highlighted : undefined}
              className={day === activeDay ? "chosen" : undefined} data-future={day > lastDay || undefined}
              style={{ "--v": level } as CSSProperties} title={`${dateLabel.format(date)} · ${count}건`}
              onClick={day <= lastDay ? () => onSelect(day) : undefined} />;
          })}
        </div>
      </div>
    </div>
    <input className="range" type="range" min={0} max={maxIndex} step={1} value={activeIndex}
      aria-label="활동 날짜 선택" aria-valuetext={`${dateLabel.format(Date.parse(activeDay))}, ${days.get(activeDay) ?? 0}건`}
      onChange={(event) => onSelect(new Date(start + Number(event.target.value) * dayMilliseconds).toISOString().slice(0, 10))} />
    <div className="inline">
      <div><time className="date" dateTime={activeDay}>{dateLabel.format(Date.parse(activeDay))}</time>{" "}
        <output className="count" aria-live="polite">{days.get(activeDay) ?? 0}건</output></div>
      <div className="reviewer-heat-legend" aria-label="하루 제출 건수 범례">
        {["0", "1–2", "3–5", "6–9", "10+"].map((text, level) =>
          <span key={text}><i style={{ "--v": level } as CSSProperties} />{text}</span>)}
      </div>
    </div>
  </div>;
}
