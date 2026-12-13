import type { StudentLocale } from "./types";
import "./ReviewNoteSuggestions.css";

const suggestions = [
  {
    key: "choices",
    ko: ["객관식 전환", "답을 직접 입력하는 대신 객관식 선택지나 문항 속 대상을 선택하도록 바꿔 주세요."],
    uk: ["Вибір відповіді", "Додайте варіанти відповіді або вибір об’єкта в завданні замість введення з клавіатури."],
  },
  {
    key: "layout",
    ko: ["캔버스·배치", "학생 화면에서 지문, 그림, 답 입력 영역이 잘 보이도록 캔버스의 크기와 배치를 조정해 주세요."],
    uk: ["Розміщення на полотні", "Скоригуйте розмір і розташування елементів, щоб умову, рисунок і поля відповіді було добре видно."],
  },
  {
    key: "input",
    ko: ["답 입력·정렬", "지정된 빈칸에 답을 직접 입력할 수 있도록 확인하고, 칸 크기와 숫자 정렬을 맞춰 주세요."],
    uk: ["Поля відповіді", "Перевірте введення у відповідні клітинки, їхній розмір і вирівнювання цифр."],
  },
  {
    key: "grading",
    ko: ["정답·채점", "정답 설정과 학생 화면의 채점 결과가 일치하는지 확인해 주세요."],
    uk: ["Відповідь і перевірка", "Перевірте, чи результат оцінювання відповідає налаштованій правильній відповіді."],
  },
  {
    key: "prompt",
    ko: ["지문·표기", "학생이 무엇을 답해야 하는지 명확히 드러나도록 지문과 수학 표기를 확인해 주세요."],
    uk: ["Умова й позначення", "Уточніть формулювання та математичні позначення, щоб було зрозуміло, яку відповідь треба дати."],
  },
] as const;

export function ReviewNoteSuggestions({ locale, value, onChange, disabled }: {
  locale: StudentLocale;
  value: string;
  onChange: (note: string) => void;
  disabled?: boolean;
}) {
  const label = locale === "uk" ? "Типові зауваження" : "자주 쓰는 의견";
  const lines = new Set(value.split(/\r?\n/).map(line => line.trim()));
  const separator = value && !value.endsWith("\n") ? "\n" : "";
  return (
    <div className="mm-review-note-suggestions" role="group" aria-label={label}>
      <span className="mm-review-note-suggestions-label">{label}</span>
      <div className="mm-review-note-suggestion-buttons">
        {suggestions.map((suggestion) => {
          const [name, text] = suggestion[locale];
          const added = lines.has(suggestion.ko[1]) || lines.has(suggestion.uk[1]);
          const next = value + separator + text;
          const tooLong = next.length > 4000;
          return (
            <button
              key={suggestion.key}
              type="button"
              title={tooLong && !added ? (locale === "uk" ? "Ліміт 4000 символів" : "메모는 4,000자까지 입력할 수 있습니다.") : text}
              disabled={disabled || (tooLong && !added)}
              aria-disabled={added || undefined}
              onClick={() => { if (!added) onChange(next); }}
            >
              {added && <span aria-hidden="true">✓ </span>}{name}
            </button>
          );
        })}
      </div>
    </div>
  );
}
