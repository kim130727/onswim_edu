// Pure TypeScript math answer grading shared contract for Supabase Edge Functions.
// Mirrors apps/mobile/src/services/answerGrading.ts and learning/math_answers.py rules.

export function normalizeText(value: unknown): string {
  if (typeof value === "string") {
    return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value).toLowerCase();
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    for (const key of ["value", "answer", "choice_id", "id"]) {
      if (key in obj && Object.keys(obj).length === 1) {
        return normalizeText(obj[key]);
      }
    }
    return JSON.stringify(obj);
  }
  return "";
}

export function normalizeMathSymbols(text: string): string {
  return text
    .replace(/[−–—]/g, "-")
    .replace(/[×·]/g, "*")
    .replace(/÷/g, "/")
    .replace(/⁄/g, "/")
    .replace(/>=/g, "≥")
    .replace(/<=/g, "≤")
    .replace(/!=/g, "≠");
}

export function parseNumericToken(raw: unknown): number | null {
  const s = normalizeMathSymbols(normalizeText(raw)).replace(/,/g, "");
  if (!s) return null;
  if (/^[+-]?\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  const mixed = s.match(/^([+-]?\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (mixed) {
    const whole = Number(mixed[1]);
    const num = Number(mixed[2]);
    const den = Number(mixed[3]);
    if (den !== 0) {
      const sign = whole < 0 ? -1 : 1;
      const val = sign * (Math.abs(whole) + num / den);
      if (Number.isFinite(val)) return val;
    }
  }
  const frac = s.match(/^([+-]?\d+)\s*\/\s*([+-]?\d+)$/);
  if (frac) {
    const num = Number(frac[1]);
    const den = Number(frac[2]);
    if (den !== 0 && Number.isFinite(num / den)) return num / den;
  }
  return null;
}

export function valuesMatch(expected: unknown, submitted: unknown): boolean {
  const normExp = normalizeText(expected);
  const normSub = normalizeText(submitted);
  if (normExp === normSub) return true;
  if (typeof expected === "boolean") {
    const subBool =
      normSub === "true" || normSub === "o"
        ? true
        : normSub === "false" || normSub === "x"
          ? false
          : null;
    if (subBool !== null) return subBool === expected;
  }
  const symExp = normalizeMathSymbols(normExp).replace(/\s*([+*/<>=≤≥≠!%()-])\s*/g, "$1");
  const symSub = normalizeMathSymbols(normSub).replace(/\s*([+*/<>=≤≥≠!%()-])\s*/g, "$1");
  if (symExp && symExp === symSub) return true;
  const a = parseNumericToken(expected);
  const b = parseNumericToken(submitted);
  if (a !== null && b !== null && Math.abs(a - b) < 1e-9) return true;
  return false;
}

function unwrapSubmittedChoice(value: unknown): unknown {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    return obj.choice_id ?? obj.id ?? obj.value ?? value;
  }
  return value;
}

function resolveChoiceId(
  value: unknown,
  choicesById: Map<string, Record<string, unknown>>,
  orderedIds: string[],
): string | null {
  const unwrapped = unwrapSubmittedChoice(value);
  if (typeof unwrapped === "string" && choicesById.has(unwrapped)) {
    return unwrapped;
  }
  if (
    typeof unwrapped === "number" &&
    Number.isInteger(unwrapped) &&
    unwrapped > 0 &&
    unwrapped <= orderedIds.length
  ) {
    return orderedIds[unwrapped - 1];
  }
  const norm = normalizeText(unwrapped);
  const matches: string[] = [];
  for (const [cid, choice] of choicesById.entries()) {
    if (["text", "value", "label"].some((k) => k in choice && normalizeText(choice[k]) === norm)) {
      matches.push(cid);
    }
  }
  if (matches.length === 1) return matches[0];
  if (typeof unwrapped === "string") {
    const m = unwrapped.trim().match(/^(?:choice\.|slot\.(?:choice|opt|option)\.)?(\d+)$/);
    if (m) {
      const pos = Number(m[1]);
      if (pos > 0 && pos <= orderedIds.length) return orderedIds[pos - 1];
    }
  }
  return null;
}

export function gradeAnswerSpec(
  answer: Record<string, unknown> | undefined,
  submitted: unknown,
): boolean {
  if (!answer || typeof answer !== "object") return false;

  const answerKey = Array.isArray(answer.answer_key) ? answer.answer_key : [];
  const presentation = (answer.presentation as Record<string, unknown> | undefined) ?? {};
  const review = (presentation.review as Record<string, unknown> | undefined) ?? {};
  const rawChoices = Array.isArray(answer.choices)
    ? answer.choices.filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
    : [];

  const choicesById = new Map<string, Record<string, unknown>>();
  const orderedIds: string[] = [];
  for (const choice of rawChoices) {
    if (typeof choice.id === "string") {
      choicesById.set(choice.id, choice);
      orderedIds.push(choice.id);
    }
  }

  const targetType =
    answer.target && typeof answer.target === "object"
      ? (answer.target as Record<string, unknown>).type
      : undefined;
  const isMultiChoice =
    review.mode !== "grouped_choice" &&
    (targetType === "multiple_choice_set" ||
      (choicesById.size > 0 &&
        answerKey.length > 1 &&
        answerKey.every((k) => {
          if (!k || typeof k !== "object") return false;
          const rec = k as Record<string, unknown>;
          return (
            (typeof rec.id === "string" && choicesById.has(rec.id)) ||
            (typeof rec.slot_id === "string" && choicesById.has(rec.slot_id))
          );
        })));

  if (answerKey.length > 0 && (answerKey.length === 1 || isMultiChoice || review.mode === "canvas_select")) {
    const expectedIds = answerKey.map((k) => {
      if (!k || typeof k !== "object") return null;
      const rec = k as Record<string, unknown>;
      if (typeof rec.id === "string" && choicesById.has(rec.id)) return rec.id;
      if (typeof rec.slot_id === "string" && choicesById.has(rec.slot_id)) return rec.slot_id;
      if (typeof rec.slot_id === "string") {
        const found = Array.from(choicesById.entries()).filter(([, c]) => c.slot_id === rec.slot_id);
        if (found.length === 1) return found[0][0];
      }
      return null;
    });
    if (expectedIds.every((id): id is string => id !== null)) {
      let values: unknown[];
      if (expectedIds.length > 1 && typeof submitted === "string" && submitted.includes(",")) {
        values = submitted.split(",");
      } else {
        values = Array.isArray(submitted) ? submitted : [submitted];
      }
      if (values.length !== expectedIds.length) return false;
      const submittedSet = new Set(values.map((v) => resolveChoiceId(v, choicesById, orderedIds)));
      if (submittedSet.has(null) || submittedSet.size !== expectedIds.length) return false;
      return expectedIds.every((id) => submittedSet.has(id));
    }
  }

  if (review.mode === "canvas_select" && answerKey.length === 0) return false;

  if (answerKey.length > 1 || (answerKey.length > 0 && isMultiChoice)) {
    const expected = answerKey.map((item) =>
      item && typeof item === "object"
        ? (item as Record<string, unknown>).value ?? (item as Record<string, unknown>).id
        : item,
    );
    let subArr: unknown[] | null = null;
    if (Array.isArray(submitted)) {
      subArr = submitted;
    } else if (typeof submitted === "string" && submitted.includes(",")) {
      subArr = submitted.split(",");
    } else if (submitted && typeof submitted === "object") {
      const rec = submitted as Record<string, unknown>;
      const slotIds = answerKey.map((item) =>
        item && typeof item === "object"
          ? (item as Record<string, unknown>).slot_id ?? (item as Record<string, unknown>).id
          : null,
      );
      if (slotIds.every((s): s is string => typeof s === "string" && s in rec)) {
        subArr = slotIds.map((s) => rec[s]);
      }
    }
    if (!subArr || subArr.length !== expected.length) return false;

    if ((review.mode === "canvas_slots" || review.mode === "panel_input") && review.accept_any_order === true) {
      const remaining = [...subArr];
      for (const target of expected) {
        const idx = remaining.findIndex((actual) => valuesMatch(target, actual));
        if (idx === -1) return false;
        remaining.splice(idx, 1);
      }
      return remaining.length === 0;
    }
    return expected.every((target, i) => valuesMatch(target, subArr![i]));
  }

  const candidates: unknown[] = [];
  if ("value" in answer) candidates.push(answer.value);
  if (Array.isArray(answer.accepted_values)) {
    candidates.push(...answer.accepted_values);
  }
  for (const item of answerKey) {
    if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      candidates.push(rec.value ?? rec.id);
    } else {
      candidates.push(item);
    }
  }
  if (candidates.some((c) => valuesMatch(c, submitted))) return true;

  const expectedVal = answer.value;
  const subChoice = unwrapSubmittedChoice(submitted);
  if (typeof subChoice === "string" && choicesById.has(subChoice)) {
    if (typeof expectedVal === "number" && Number.isInteger(expectedVal)) {
      const idx = orderedIds.indexOf(subChoice);
      if (idx + 1 === expectedVal) return true;
    }
    const chosen = choicesById.get(subChoice)!;
    for (const key of ["value", "text", "label"]) {
      if (key in chosen && valuesMatch(expectedVal, chosen[key])) return true;
    }
  }

  return false;
}
