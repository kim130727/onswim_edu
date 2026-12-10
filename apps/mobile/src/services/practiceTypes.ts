import type { StudentLocale } from "@modu/student-renderer";
import type { ProblemListItem } from "./api";

const rules = [
  ["models", "수 모형과 자리값", "Моделі чисел і розряди", /base_ten|place_value|expanded_vertical|place value|수 모형|자리값/],
  ["vertical", "세로셈", "Обчислення стовпчиком", /vertical|세로셈/],
  ["comparison", "크기 비교와 순서", "Порівняння та порядок", /compar|ordering|order_by|largest|smallest|minimum|크기 비교|순서 고르기|선택형 비교/],
  ["blanks", "빈칸 채우기", "Заповнення пропусків", /fill_blank|missing_digit|completion|빈칸/],
  ["word", "문장제", "Текстові задачі", /word_problem|route_distance|문장제/],
  ["estimation", "어림하기", "Оцінювання", /estimat|approx|어림/],
  ["calculation", "계산", "Обчислення", /addition|subtraction|multiplication|division|덧셈 계산|뺄셈 계산/],
  ["geometry", "도형과 성질", "Фігури та їхні властивості", /geometry|도형|각의 성질/],
  ["measuring", "측정과 단위", "Вимірювання й одиниці", /measurement|unit_|time_|length_|measure|길이|시각|단위/],
] as const;
const stageOrder: readonly string[] = [
  "models", "vertical", "calculation", "blanks", "comparison", "word", "geometry", "measuring", "estimation",
];

export interface PracticeStage {
  id: string;
  title: string;
  count: number;
}

export interface PracticeTypeGroup extends PracticeStage {
  problems: ProblemListItem[];
}

export function groupPracticeTypes(problems: ProblemListItem[], locale: StudentLocale): PracticeTypeGroup[] {
  const groups = new Map<string, PracticeTypeGroup>();
  for (const problem of problems) {
    const type = problem.problem_type?.trim().toLowerCase() ?? "";
    const rule = rules.find(([, , , pattern]) => pattern.test(type));
    const topic = [problem.sub_unit, problem.topic]
      .map((value) => value?.trim())
      .find((value) => value && !["기본 학습", "미분류", problem.category, ""].includes(value));
    const id = rule?.[0] ?? (topic ? `topic:${topic}` : "other");
    const title = rule ? rule[locale === "ko" ? 1 : 2] : topic ?? (locale === "ko" ? "개념 적용" : "Застосування понять");
    const group = groups.get(id) ?? { id, title, count: 0, problems: [] };
    group.problems.push(problem);
    group.count += 1;
    groups.set(id, group);
  }
  const order = (id: string) => {
    const index = stageOrder.indexOf(id);
    return index < 0 ? stageOrder.length : index;
  };
  return [...groups.values()].sort((a, b) => order(a.id) - order(b.id));
}
