import { useUi } from "../editorLanguage";
import { useState, type ReactNode } from "react";
import { ToolbarIcon, type ToolName, type ShapePreset } from "./KonvaToolbar";
import { aidDefaults, aidNames, type InteractiveWidgetKind, type VisualAid } from "@modu/student-renderer";
import "./insert-panel.css";

const aidCards: Record<VisualAid["kind"], readonly [string, string, ReactNode]> = {
  decimal: ["수와 연산", "소수 막대 소수판 10칸 100칸", <path d="M2 6h20v12H2zM7 6v12m5-12v12m5-12v12M4 8v8m5-8v8"/>],
  fraction: ["수와 연산", "분수 대분수 가분수 막대 원", <path d="M3 6h18v12H3zM9 6v12m6-12v12M5 8v8m6-8v8"/>],
  numberLine: ["수와 연산", "수직선 정수 유리수 눈금", <path d="M2 12h18m0 0-3-3m3 3-3 3M6 9v6m6-6v6m5-6v6"/>],
  ruler: ["측정", "길이 눈금 cm 센티미터", <path d="M1 6h22v12H1zM5 6v6m3-6v3m4-3v6m4-6v3m3-3v6"/>],
  clock: ["측정", "시간 시각 아날로그", <><circle cx="12" cy="12" r="10"/><path d="M12 5v7l5 3"/></>],
  bars: ["자료와 가능성", "통계 막대 차트", <path d="M2 2v20h20M6 20v-8h3v8m3 0V5h3v15m3 0v-9h3v9"/>],
  band: ["자료와 가능성", "통계 띠그래프 백분율 비율", <path d="M2 8h20v8H2zM9 8v8m6-8v8"/>],
  pie: ["자료와 가능성", "통계 원그래프 백분율 비율", <><circle cx="12" cy="12" r="9"/><path d="M12 12V3m0 9 7.8 4.5M12 12l-6.4 6.4"/></>],
};

interface InsertPanelProps {
  hidden: boolean;
  onPick: () => void;
  onAid: (aid: VisualAid) => void;
  onDraw: (preset: ShapePreset) => void;
  onInsertShape: (preset: ShapePreset) => void;
  onOpenAvatarMaker: () => void;
  onOpenIconPicker: () => void;
  onAddMath: () => void;
  onAddVerticalArithmetic: () => void;
  onAddMultiplication: () => void;
  onAddDivision: () => void;
  onAddNumberCards: () => void;
  onAddProperFraction: () => void;
  onAddMixedFraction: () => void;
  onAddText: () => void;
  onAddImage: () => void;
  onAddTable: () => void;
  onAddGraphPaper: () => void;
  onAddNumberLine: () => void;
  onAddFractionBar: () => void;
  onAddBaseTenThousand: () => void;
  onAddBaseTenHundred: () => void;
  onAddBaseTenTen: () => void;
  onAddBaseTenOne: () => void;
  onAddInteractiveWidget: (kind: InteractiveWidgetKind) => void;
}

interface ShapePaletteSection {
  title: string;
  items: Array<{ preset: ShapePreset; label: string }>;
}

const SHAPE_SECTIONS: ShapePaletteSection[] = [
  {
    title: "선",
    items: [
      { preset: "line", label: "선분" },
      { preset: "arrow", label: "화살표" },
      { preset: "doubleArrow", label: "선 화살표: 양방향" },
      { preset: "elbow", label: "연결선: 꺾임" },
      { preset: "elbowArrow", label: "연결선: 꺾인 화살표" },
      { preset: "elbowDoubleArrow", label: "연결선: 꺾인 양쪽 화살표" },
      { preset: "curvedConnector", label: "연결선: 구부러짐" },
      { preset: "curvedArrow", label: "연결선: 구부러진 화살표" },
      { preset: "curvedDoubleArrow", label: "연결선: 구부러진 양쪽 화살표" },
      { preset: "curve", label: "곡선" },
      { preset: "freeformShape", label: "자유형: 도형" },
      { preset: "freeformScribble", label: "자유형: 자유 곡선" },
    ],
  },
  {
    title: "사각형",
    items: [
      { preset: "rect", label: "사각형" },
      { preset: "roundRect", label: "둥근 사각형" },
    ],
  },
  {
    title: "기본 도형",
    items: [
      { preset: "point", label: "점" },
      { preset: "circle", label: "원" },
      { preset: "triangle", label: "삼각형" },
      { preset: "rightTriangle", label: "직각 삼각형" },
      { preset: "diamond", label: "마름모" },
      { preset: "pentagon", label: "오각형" },
      { preset: "hexagon", label: "육각형" },
      { preset: "plus", label: "십자" },
    ],
  },
  {
    title: "블록 화살표",
    items: [
      { preset: "rightArrow", label: "오른쪽 화살표" },
      { preset: "leftArrow", label: "왼쪽 화살표" },
      { preset: "upArrow", label: "위쪽 화살표" },
      { preset: "downArrow", label: "아래쪽 화살표" },
      { preset: "leftRightArrow", label: "좌우 화살표" },
    ],
  },
  {
    title: "수식 도형",
    items: [
      { preset: "mathPlus", label: "더하기" },
      { preset: "mathMinus", label: "빼기" },
      { preset: "mathMultiply", label: "곱하기" },
      { preset: "mathDivide", label: "나누기" },
    ],
  },
  {
    title: "순서도",
    items: [
      { preset: "flowProcess", label: "프로세스" },
      { preset: "flowDecision", label: "판단" },
      { preset: "flowDocument", label: "문서" },
      { preset: "flowDatabase", label: "데이터" },
    ],
  },
  {
    title: "별 및 현수막",
    items: [
      { preset: "star", label: "별" },
      { preset: "burst", label: "폭발형" },
      { preset: "ribbon", label: "리본" },
    ],
  },
  {
    title: "설명선",
    items: [
      { preset: "calloutRect", label: "사각 설명선" },
      { preset: "calloutRound", label: "둥근 설명선" },
      { preset: "calloutOval", label: "타원 설명선" },
      { preset: "calloutCloud", label: "구름 설명선" },
    ],
  },
];

function ShapePresetIcon({ preset }: { preset: ShapePreset }) {
  const d = shapePreviewPath(preset);
  if (preset === "line") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <path d="M4 18 28 6" />
      </svg>
    );
  }
  if (preset === "arrow") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <path d="M4 18 24 6M24 6h-7M24 6l-2 7" />
      </svg>
    );
  }
  if (preset === "doubleArrow") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <path d="M6 18 26 6M6 18h7M6 18l2-7M26 6h-7M26 6l-2 7" />
      </svg>
    );
  }
  if (preset === "elbow") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <path d="M6 6v10h20" />
      </svg>
    );
  }
  if (preset === "elbowArrow" || preset === "elbowDoubleArrow") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <path d={preset === "elbowArrow" ? "M6 6v10h20M26 16l-6-4M26 16l-6 4" : "M6 6v10h20M6 6l4 6M6 6l-4 6M26 16l-6-4M26 16l-6 4"} />
      </svg>
    );
  }
  if (preset === "curvedConnector" || preset === "curvedArrow" || preset === "curvedDoubleArrow" || preset === "curve") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <path d="M5 18 C10 4, 22 4, 27 18" />
        {preset === "curvedArrow" || preset === "curvedDoubleArrow" ? <path d="M27 18l-7-1M27 18l-3-6" /> : null}
        {preset === "curvedDoubleArrow" ? <path d="M5 18l7 1M5 18l3-6" /> : null}
      </svg>
    );
  }
  if (preset === "freeformShape" || preset === "freeformScribble") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <path d={preset === "freeformShape" ? "M6 18 L12 7 L20 9 L26 18 Z" : "M5 16 C9 5, 13 20, 18 9 S25 13, 27 7"} />
      </svg>
    );
  }
  if (preset === "arc" || preset === "semicircle" || preset === "quarterArc") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <path d={preset === "quarterArc" ? "M9 18 A10 10 0 0 1 21 6" : "M5 17 A12 10 0 0 1 27 17"} />
      </svg>
    );
  }
  if (preset === "rect") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <rect x="5" y="6" width="22" height="12" />
      </svg>
    );
  }
  if (preset === "roundRect") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <rect x="5" y="6" width="22" height="12" rx="4" />
      </svg>
    );
  }
  if (preset === "point") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <circle cx="16" cy="12" r="4" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (preset === "circle" || preset === "calloutOval") {
    return (
      <svg viewBox="0 0 32 24" aria-hidden="true">
        <ellipse cx="16" cy="12" rx="10" ry={preset === "circle" ? 10 : 7} />
        {preset === "calloutOval" ? <path d="M13 18 9 22l1-6" /> : null}
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 100 80" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

function shapePreviewPath(preset: ShapePreset): string {
  switch (preset) {
    case "triangle":
      return "M50 12 L88 68 L12 68 Z";
    case "rightTriangle":
      return "M16 14 L84 68 L16 68 Z";
    case "diamond":
    case "flowDecision":
      return "M50 8 L92 40 L50 72 L8 40 Z";
    case "pentagon":
      return "M50 8 L90 34 L74 72 L26 72 L10 34 Z";
    case "hexagon":
      return "M28 10 L72 10 L94 40 L72 70 L28 70 L6 40 Z";
    case "plus":
    case "mathPlus":
      return "M38 10 L62 10 L62 30 L84 30 L84 52 L62 52 L62 72 L38 72 L38 52 L16 52 L16 30 L38 30 Z";
    case "rightArrow":
      return "M8 28 L58 28 L58 12 L92 40 L58 68 L58 52 L8 52 Z";
    case "leftArrow":
      return "M92 28 L42 28 L42 12 L8 40 L42 68 L42 52 L92 52 Z";
    case "upArrow":
      return "M38 72 L38 30 L22 30 L50 8 L78 30 L62 30 L62 72 Z";
    case "downArrow":
      return "M38 8 L62 8 L62 50 L78 50 L50 72 L22 50 L38 50 Z";
    case "leftRightArrow":
      return "M8 40 L28 18 L28 30 L72 30 L72 18 L92 40 L72 62 L72 50 L28 50 L28 62 Z";
    case "mathMinus":
      return "M18 34 L82 34 L82 50 L18 50 Z";
    case "mathMultiply":
      return "M30 14 L50 34 L70 14 L86 30 L66 50 L86 70 L70 76 L50 56 L30 76 L14 60 L34 40 L14 30 Z";
    case "mathDivide":
      return "M18 34 L82 34 L82 48 L18 48 Z M44 12 A6 6 0 1 0 56 12 A6 6 0 1 0 44 12 M44 68 A6 6 0 1 0 56 68 A6 6 0 1 0 44 68";
    case "flowProcess":
      return "M10 16 L90 16 L90 64 L10 64 Z";
    case "flowDocument":
      return "M10 12 L90 12 L90 58 C70 72 30 48 10 64 Z";
    case "flowDatabase":
      return "M16 22 C16 8 84 8 84 22 L84 58 C84 72 16 72 16 58 Z M16 22 C16 36 84 36 84 22";
    case "star":
      return "M50 8 L60 30 L84 30 L65 46 L72 70 L50 56 L28 70 L35 46 L16 30 L40 30 Z";
    case "burst":
      return "M50 8 L58 26 L76 14 L72 34 L94 36 L76 48 L88 66 L66 62 L58 76 L50 58 L38 76 L34 58 L12 66 L24 48 L6 36 L28 34 L24 14 L42 26 Z";
    case "ribbon":
      return "M12 18 L88 18 L78 40 L88 62 L12 62 L22 40 Z";
    case "calloutRect":
      return "M8 12 L92 12 L92 56 L62 56 L48 72 L52 56 L8 56 Z";
    case "calloutRound":
      return "M18 12 L82 12 Q92 12 92 22 L92 50 Q92 60 82 60 L62 60 L48 72 L52 60 L18 60 Q8 60 8 50 L8 22 Q8 12 18 12 Z";
    case "calloutCloud":
      return "M28 58 C10 58 8 42 22 36 C18 20 40 14 50 26 C62 12 84 20 80 38 C94 42 88 60 70 58 L54 58 L42 72 L44 58 Z";
    default:
      return "M10 16 L90 16 L90 64 L10 64 Z";
  }
}

interface Item {
  id: string;
  label: string;
  group: string;
  preview: ReactNode;
  run: () => void;
  keywords?: string;
  preset?: ShapePreset;
}

const recentKey = "onswim.editor.recentTools";
const common = ["line", "arrow", "rect", "circle", "triangle", "point"];
const groups = ["기본 도형", "글자·자료", "수와 연산", "도형과 작도", "측정", "규칙·함수", "자료와 가능성"];
const normalize = (value: string) => value.toLowerCase().replace(/[\s·:]/g, "");

function recentTools(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(recentKey) ?? "[]");
    return Array.isArray(saved) ? saved.filter(id => typeof id === "string").slice(0, 3) : [];
  } catch {
    return [];
  }
}

export function InsertPanel(props: InsertPanelProps) {
  const ui = useUi();
  const [recent, setRecent] = useState(recentTools);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(["기본 도형"]);
  const [moreShapes, setMoreShapes] = useState(false);
  const [direct, setDirect] = useState(false);
  const search = normalize(query);
  const tools: Item[] = SHAPE_SECTIONS.flatMap(section => section.items.map(({ preset, label }) => ({
    id: preset, preset, label: ui(label), group: "기본 도형", keywords: section.title,
    preview: <ShapePresetIcon preset={preset} />,
    run: () => preset === "point" || (!direct && ["circle", "rect", "triangle"].includes(preset))
      ? props.onDraw(preset) : props.onInsertShape(preset),
  })));
  const add = (group: string, label: string, icon: ToolName, run: () => void, keywords = "") =>
    tools.push({ group, label, id: icon, run, keywords, preview: <ToolbarIcon name={icon} /> });
  add("글자·자료", ui("글자"), "text", props.onAddText, ui("텍스트"));
  add("글자·자료", ui("수식"), "math", props.onAddMath, ui("계산식"));
  add("글자·자료", ui("이미지"), "image", props.onAddImage, ui("사진 그림"));
  add("글자·자료", ui("캐릭터"), "avatar", props.onOpenAvatarMaker, ui("아바타"));
  add("글자·자료", ui("아이콘"), "mathIcon", props.onOpenIconPicker);
  add("수와 연산", ui("덧셈·뺄셈"), "verticalArithmetic", props.onAddVerticalArithmetic, ui("세로셈 더하기 빼기"));
  add("수와 연산", ui("곱셈"), "multiplication", props.onAddMultiplication, ui("세로셈 곱하기"));
  add("수와 연산", ui("나눗셈"), "division", props.onAddDivision, ui("세로셈 나누기"));
  add("수와 연산", ui("수 카드"), "numberCards", props.onAddNumberCards, ui("숫자 카드"));
  add("수와 연산", ui("진분수"), "properFraction", props.onAddProperFraction);
  add("수와 연산", ui("대분수"), "mixedFraction", props.onAddMixedFraction);
  add("수와 연산", ui("수직선"), "numberLine", props.onAddNumberLine);
  add("수와 연산", ui("분수 막대"), "fractionBar", props.onAddFractionBar);
  add("수와 연산", ui("천 모형"), "baseTen1000", props.onAddBaseTenThousand, ui("수 모형 1000"));
  add("수와 연산", ui("백 모형"), "baseTen100", props.onAddBaseTenHundred, ui("수 모형 100"));
  add("수와 연산", ui("십 모형"), "baseTen10", props.onAddBaseTenTen, ui("수 모형 10"));
  add("수와 연산", ui("일 모형"), "baseTen1", props.onAddBaseTenOne, ui("수 모형 1"));
  add("도형과 작도", ui("모눈종이"), "graphPaper", props.onAddGraphPaper, ui("격자"));
  tools.push({
    id: "widgetGeometry",
    group: "도형과 작도",
    label: ui("동적 도형"),
    keywords: ui("삼각형 각도 원 대칭 동적 기하"),
    preview: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <polygon points="12,4 20,19 4,19" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <circle cx="12" cy="4" r="2" fill="currentColor" />
        <circle cx="20" cy="19" r="2" fill="currentColor" />
        <circle cx="4" cy="19" r="2" fill="currentColor" />
      </svg>
    ),
    run: () => props.onAddInteractiveWidget("geometry_2d"),
  });
  add("도형과 작도", ui("쌓기나무"), "widgetVoxel", () => props.onAddInteractiveWidget("voxel_3d"));
  add("도형과 작도", ui("입체도형"), "widgetSolid", () => props.onAddInteractiveWidget("solid_3d"));
  add("측정", ui("각도기"), "widgetProtractor", () => props.onAddInteractiveWidget("protractor_2d"));
  add("규칙·함수", ui("그래프"), "widgetGraph", () => props.onAddInteractiveWidget("graph_2d"), ui("좌표"));
  add("자료와 가능성", ui("표"), "table", props.onAddTable, ui("자료 표 표 만들기"));

  for (const aid of aidDefaults) {
    const [group, keywords, icon] = aidCards[aid.kind];
    tools.push({ id: `aid_${aid.kind}`, label: ui(aidNames[aid.kind]), group, keywords,
      preview: <svg viewBox="0 0 24 24" aria-hidden="true">{icon}</svg>, run: () => props.onAid(aid) });
  }

  function pick(item: Item) {
    const next = [item.id, ...recent.filter(id => id !== item.id)].slice(0, 3);
    setRecent(next);
    try { localStorage.setItem(recentKey, JSON.stringify(next)); } catch { /* Session only */ }
    props.onPick();
    item.run();
  }

  const grid = (items: Item[]) => (
    <div className="insert-grid">
      {items.map(item => <button type="button" key={item.id} title={item.label}
        data-preset={item.preset} onClick={() => pick(item)}>
        {item.preview}<span>{item.label}</span>
      </button>)}
    </div>
  );
  const matches = tools.filter(item => [ui(item.group), item.label, item.keywords ?? ""].some(value => normalize(value).includes(search)));
  const shortcuts = recent.flatMap(id => tools.filter(item => item.id === id));
  return (
    <section hidden={props.hidden} className="insert-library" aria-label={ui("요소 추가")}>
      <div className="insert-search">
        <input type="search" aria-label={ui("도형 및 교구 검색")} placeholder={ui("도형 및 교구 검색")} value={query}
          onChange={event => setQuery(event.target.value)} />
      </div>
      {!search && shortcuts.length > 0 && <section aria-label={ui("최근 사용")}>
        <h3>{ui("최근 사용")}</h3>{grid(shortcuts)}
      </section>}
      {search && !matches.length && <p role="status">{ui("일치하는 도구가 없습니다.")}</p>}
      {groups.map(group => {
        const items = matches.filter(item => item.group === group);
        if (!items.length) return null;
        const open = !!search || expanded.includes(group);
        const shapes = group === "기본 도형";
        return <section key={group} aria-label={ui(group)}>
          {search ? <h3>{ui(group)}</h3> :
            <button type="button" className="insert-heading" aria-expanded={open}
              onClick={() => setExpanded(open ? expanded.filter(name => name !== group) : [...expanded, group])}>
              {ui(group)}<span aria-hidden="true">{open ? "−" : "+"}</span>
            </button>}
          {open && <>
            {shapes && <label className="insert-mode">
              <input type="checkbox" checked={direct} onChange={event => setDirect(event.target.checked)} />{ui("사각형·원·삼각형 바로 삽입")}</label>}
            {shapes && !search ? <>
              {grid(common.flatMap(id => items.filter(item => item.id === id)))}
              <button type="button" className="insert-more" aria-expanded={moreShapes}
                onClick={() => setMoreShapes(!moreShapes)}>{moreShapes ? ui("기타 도형 접기") : ui("도형 더보기")}</button>
              {moreShapes && grid(items.filter(item => !common.includes(item.id)))}
            </> : grid(items)}
          </>}
        </section>;
      })}
    </section>
  );
}
