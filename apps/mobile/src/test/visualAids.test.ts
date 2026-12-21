import { describe, expect, it } from "vitest";
import {
  aidDefaults,
  aidError,
  aidNames,
  readVisualAid,
  visualAidImage,
  type VisualAid,
} from "@modu/student-renderer";

describe("visualAids (SVG self-contained elementary manipulatives)", () => {
  it("validates, renders, and round-trips every default visual aid", () => {
    expect(aidDefaults.map((a) => a.kind)).toEqual([
      "decimal",
      "fraction",
      "numberLine",
      "ruler",
      "clock",
      "bars",
      "band",
      "pie",
    ]);

    for (const aid of aidDefaults) {
      expect(aidNames[aid.kind]).toBeTruthy();
      expect(aidError(aid)).toBe("");
      const img = visualAidImage(aid);
      expect(img.width).toBeGreaterThan(0);
      expect(img.height).toBeGreaterThan(0);
      expect(img.src.startsWith("data:image/svg+xml;base64,")).toBe(true);
      expect(readVisualAid(img.src)).toEqual(aid);
    }
  });

  it("supports proper and improper fractions in both bar and circle layouts", () => {
    const improperBar: VisualAid = {
      kind: "fraction",
      numerator: 7,
      denominator: 4,
      layout: "bar",
      showLabel: true,
    };
    const circle: VisualAid = {
      kind: "fraction",
      numerator: 5,
      denominator: 6,
      layout: "circle",
      showLabel: false,
    };

    expect(aidError(improperBar)).toBe("");
    expect(readVisualAid(visualAidImage(improperBar).src)).toEqual(improperBar);
    expect(aidError(circle)).toBe("");
    expect(readVisualAid(visualAidImage(circle).src)).toEqual(circle);

    // Counterexamples
    expect(aidError({ ...improperBar, denominator: 1 })).not.toBe("");
    expect(aidError({ ...improperBar, numerator: 13 })).not.toBe("");
  });

  it("validates numberLine ranges, subdivisions, and marker alignment", () => {
    const valid: VisualAid = {
      kind: "numberLine",
      min: -4,
      max: 4,
      step: 2,
      subdivisions: 2,
      marker: -1,
      showLabels: true,
    };
    expect(aidError(valid)).toBe("");
    expect(readVisualAid(visualAidImage(valid).src)).toEqual(valid);

    // Counterexamples: misaligned marker, non-divisible span, inverted min/max
    expect(aidError({ ...valid, marker: -0.3 })).not.toBe("");
    expect(aidError({ ...valid, min: 0, max: 5, step: 2 })).not.toBe("");
    expect(aidError({ ...valid, min: 5, max: 0 })).not.toBe("");
  });

  it("enforces 100% total sum and unique labels on band and pie charts", () => {
    const validBand: VisualAid = {
      kind: "band",
      entries: [
        { label: "가", value: 60 },
        { label: "나", value: 40 },
      ],
      showPercent: true,
    };
    const validPie: VisualAid = {
      kind: "pie",
      entries: [
        { label: "봄", value: 30 },
        { label: "여름", value: 25 },
        { label: "가을", value: 25 },
        { label: "겨울", value: 20 },
      ],
      showPercent: false,
    };

    expect(aidError(validBand)).toBe("");
    expect(readVisualAid(visualAidImage(validBand).src)).toEqual(validBand);
    expect(aidError(validPie)).toBe("");
    expect(readVisualAid(visualAidImage(validPie).src)).toEqual(validPie);

    // Counterexamples: sum != 100%, duplicate label, 0% value
    expect(
      aidError({
        kind: "band",
        entries: [
          { label: "가", value: 60 },
          { label: "나", value: 30 },
        ],
        showPercent: true,
      }),
    ).toContain("100%");
    expect(
      aidError({
        kind: "pie",
        entries: [
          { label: "중복", value: 50 },
          { label: "중복", value: 50 },
        ],
        showPercent: true,
      }),
    ).not.toBe("");
    expect(
      aidError({
        kind: "pie",
        entries: [
          { label: "가", value: 100 },
          { label: "나", value: 0 },
        ],
        showPercent: true,
      }),
    ).not.toBe("");
  });
});
