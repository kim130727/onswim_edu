import React, { useState } from "react";
import equation15472 from "../../../../tests/fixtures/problems/ko/P3_1_01_00040_15472.renderer.json";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  computeCanvasMetrics,
  computeSlotFontSize,
  extractInputSlots,
  isAnswerComplete,
  normalizeProblemContent,
  normalizeSubmissionAnswer,
  prepareCanvasRenderer,
  projectVisualRenderer,
  resolveImageHref,
  StudentProblemView,
} from "@modu/student-renderer";

describe("shared student-renderer", () => {
  it("matches both three-digit blanks to the printed result in 15472", () => {
    const blanks = equation15472.elements.filter(element => element.interaction?.type === "input");
    const item = normalizeProblemContent({
      presentation: {
        mode: "canvas_slots",
        show_canvas: true,
        canvas_bindings: Object.fromEntries(blanks.map((element, i) => [element.id, i])),
      },
      input_schema: { fields: blanks.map(({ id }) => ({ id, type: "number", max_length: 3 })) },
      renderer_data: equation15472,
    });
    const { container } = render(
      <StudentProblemView item={item} value={["334", "415"]} enabled locale="ko" onChange={() => undefined} />,
    );
    const result = container.querySelector<HTMLElement>('[data-canvas-text-box="slot.equation.text"]')!;
    const scale = Number(result.style.transform.match(/scale\(([^)]+)\)/)?.[1]);
    for (const index of [0, 1]) {
      const input = screen.getByTestId(`renderer-input-slot-${index}`);
      const box = input.parentElement!.style;
      expect(parseFloat(box.fontSize)).toBeCloseTo(30 * scale);
      expect(parseFloat(box.height)).toBeGreaterThanOrEqual(39 * scale);
      expect(parseFloat(box.top) + parseFloat(box.height) / 2).toBeCloseTo((74.64 + 19.5) * scale);
      expect(input.style.fontWeight).toBe(result.querySelector("span")!.style.fontWeight);
    }
  });

  it("opens a comparison circle on demand and keeps the authored choice ID", () => {
    const item = normalizeProblemContent({
      presentation: { mode: "choice" },
      input_schema: { fields: [{
        type: "choice",
        choices: [ { label: ">", value: "greater" }, { label: "=", value: "equal" }, { label: "<", value: "less" } ],
      }] },
      renderer_data: { elements: [{
        id: "circle",
        type: "circle",
        attributes: { cx: 65, cy: 40, r: 25 },
        interaction: { type: "select", role: "choice", include_in_submission: true },
      }] },
    });
    const onChange = vi.fn();
    const view = (value: string) => <StudentProblemView item={item} value={value} enabled locale="ko" onChange={onChange} />;
    const { rerender } = render(view(""));
    const circle = screen.getByRole("button", { name: "답 1" });
    expect(screen.queryByRole("button", { name: "=" })).not.toBeInTheDocument();
    fireEvent.click(circle);
    expect(circle).toHaveAttribute("aria-expanded", "true");
    const keypad = screen.getByRole("group", { name: "답 1 · 수학 키패드" });
    expect(keypad).not.toHaveTextContent("답 1");
    expect(keypad.querySelector(".modu-keypad-symbols .modu-keypad-close")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "=" }));
    expect(onChange).toHaveBeenLastCalledWith("equal");
    expect(circle).toHaveTextContent("=");
    expect(circle).toHaveAttribute("aria-expanded", "false");
    rerender(view("less"));
    expect(circle).toHaveTextContent("<");
  });

  it("edits fraction parts and validates the answer before submission", () => {
    const item = normalizeProblemContent({
      input_schema: { fields: [{ id: "answer", type: "fraction" }] },
    });
    function Problem() {
      const [value, setValue] = useState<unknown>("");
      return <>
        <StudentProblemView item={item} value={value} enabled locale="ko" onChange={setValue} />
        <button disabled={!isAnswerComplete(value, item.fields)}>제출</button>
      </>;
    }
    render(<Problem />);
    const input = screen.getByRole("textbox", { name: "답 1" });
    const submit = screen.getByRole("button", { name: "제출" });
    fireEvent.click(input);
    fireEvent.click(screen.getByRole("button", { name: "분수" }));
    fireEvent.click(screen.getByRole("button", { name: "3" }));
    fireEvent.click(screen.getByRole("button", { name: "분모" }));
    fireEvent.click(screen.getByRole("button", { name: "0" }));
    expect(input).toHaveValue("3/0");
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "⌫ 삭제" }));
    fireEvent.click(screen.getByRole("button", { name: "4" }));
    expect(input).toHaveValue("3/4");
    expect(submit).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    expect(screen.queryByRole("group", { name: "답 1 · 수학 키패드" })).not.toBeInTheDocument();
    fireEvent.click(input);
    fireEvent.click(screen.getByRole("button", { name: "지우기" }));
    fireEvent.click(screen.getByRole("button", { name: "1" }));
    fireEvent.click(screen.getByRole("button", { name: "대분수" }));
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    fireEvent.click(screen.getByRole("button", { name: "분모" }));
    fireEvent.click(screen.getByRole("button", { name: "3" }));
    expect(input).toHaveValue("1 2/3");
    expect(submit).toBeEnabled();
  });

  it("supports whole-answer capacity fallback without truncating pasted values", () => {
    const raw = {
      id: 10,
      problem_id: "P3_1_01_00040_00472",
      prompt: "계산해 보세요.",
      presentation: {
        mode: "canvas_slots",
        show_canvas: true,
        canvas_bindings: { slot_ans: 0 },
      },
      input_schema: {
        fields: [{ id: "answer", type: "number" }],
      },
      renderer_data: {
        view_box: { width: 928, height: 426 },
        elements: [
          {
            id: "slot_ans",
            type: "rect",
            attributes: { x: 200, y: 120, width: 120, height: 48, stroke: "#111", fill: "#fff" },
            interaction: { type: "input", role: "answer", value_type: "integer", max_length: 1, auto_advance: true },
          },
        ],
      },
    };
    const item = normalizeProblemContent(raw);
    const onChange = vi.fn();
    render(
      <StudentProblemView item={item} value="" enabled={true} locale="ko" onChange={onChange} />,
    );
    const input = screen.getByTestId("renderer-input-slot-0") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "123456789" } });
    expect(onChange).toHaveBeenLastCalledWith("123456789");
  });

  it("handles vertical arithmetic carry + answer single-digit slots with distribution and order", () => {
    const raw = {
      id: 20,
      problem_id: "P3_1_01_00040_02135",
      prompt: "세로셈을 계산하세요.",
      presentation: {
        mode: "canvas_slots",
        show_canvas: true,
        canvas_bindings: {
          carry_1: 0,
          carry_2: 0,
          ans_1: 1,
          ans_2: 1,
          ans_3: 1,
        },
      },
      input_schema: {
        fields: [
          { id: "carry", type: "number" },
          { id: "answer", type: "number" },
        ],
      },
      renderer_data: {
        view_box: { width: 400, height: 300 },
        elements: [
          {
            id: "ans_3",
            type: "rect",
            attributes: { x: 220, y: 180, width: 22, height: 22, stroke: "#111", fill: "#fff" },
            interaction: { type: "input", role: "answer", value_type: "digit", max_length: 1, auto_advance: true, order: 5 },
          },
          {
            id: "carry_1",
            type: "rect",
            attributes: { x: 160, y: 40, width: 19, height: 19, stroke: "#111", fill: "#fff" },
            interaction: { type: "input", role: "carry", value_type: "digit", max_length: 1, auto_advance: true, order: 1 },
          },
          {
            id: "carry_2",
            type: "rect",
            attributes: { x: 190, y: 40, width: 19, height: 19, stroke: "#111", fill: "#fff" },
            interaction: { type: "input", role: "carry", value_type: "digit", max_length: 1, auto_advance: true, order: 2 },
          },
          {
            id: "ans_1",
            type: "rect",
            attributes: { x: 160, y: 180, width: 22, height: 22, stroke: "#111", fill: "#fff" },
            interaction: { type: "input", role: "answer", value_type: "digit", max_length: 1, auto_advance: true, order: 3 },
          },
          {
            id: "ans_2",
            type: "rect",
            attributes: { x: 190, y: 180, width: 22, height: 22, stroke: "#111", fill: "#fff" },
            interaction: { type: "input", role: "answer", value_type: "digit", max_length: 1, auto_advance: true, order: 4 },
          },
        ],
      },
    };
    const item = normalizeProblemContent(raw);
    const prepared = prepareCanvasRenderer(item);
    const slots = extractInputSlots(prepared);
    expect(slots.map((s) => s.id)).toEqual(["carry_1", "carry_2", "ans_1", "ans_2", "ans_3"]);

    // Verify small carry cell font size never clips cell height
    const carryFont = computeSlotFontSize(slots[0], 1, 1);
    expect(carryFont).toBeLessThanOrEqual(19);
    expect(carryFont).toBeGreaterThan(5);

    // Verify mobile vs desktop responsive canvas scaling
    const mobileMetrics = computeCanvasMetrics(prepared, 360);
    const desktopMetrics = computeCanvasMetrics(prepared, 900);
    expect(mobileMetrics.canvasWidth).toBeLessThanOrEqual(360);
    expect(desktopMetrics.canvasWidth).toBeGreaterThan(mobileMetrics.canvasWidth);

    const onChange = vi.fn();
    render(
      <StudentProblemView item={item} value={["", ""]} enabled={true} locale="ko" onChange={onChange} />,
    );
    const firstSlot = screen.getByTestId("renderer-input-slot-0");
    fireEvent.change(firstSlot, { target: { value: "11921" } });
    expect(onChange).toHaveBeenLastCalledWith(["11", "921"]);
    expect(isAnswerComplete(["11", "921"], 2)).toBe(true);
    expect(isAnswerComplete(["11", ""], 2)).toBe(false);
    expect(normalizeSubmissionAnswer([" 11 ", " 921 "], 2)).toEqual(["11", "921"]);
  });

  it("supports panel multiple choice and canvas_select choices", () => {
    const panelItem = normalizeProblemContent({
      id: 30,
      prompt: "옳은 것을 고르세요.",
      presentation: { mode: "panel_input", show_canvas: false },
      input_schema: {
        fields: [
          {
            id: "choice",
            type: "choice",
            choices: [
              { label: "(1) 10", value: "1" },
              { label: "(2) 20", value: "2" },
              { label: "(3) 60 × 4", value: "3" },
            ],
          },
        ],
      },
    });
    const onPanelChange = vi.fn();
    const onPanelSelect = vi.fn();
    const { rerender } = render(
      <StudentProblemView item={panelItem} value={null} enabled locale="ko"
        onChange={onPanelChange} onAnswerSelected={onPanelSelect} />,
    );
    fireEvent.click(screen.getByText("(3) 60 × 4"));
    expect(onPanelSelect).toHaveBeenCalledWith("3");
    expect(onPanelChange).not.toHaveBeenCalled();
    const panelMulti = { ...panelItem, fields: [{ ...panelItem.fields[0], type: "multi_choice" }] };
    rerender(<StudentProblemView item={panelMulti} value={null} enabled locale="ko"
      onChange={onPanelChange} onAnswerSelected={onPanelSelect} />);
    fireEvent.click(screen.getByText("(3) 60 × 4"));
    expect(onPanelChange).toHaveBeenCalledWith(["3"]);
    expect(onPanelSelect).toHaveBeenCalledTimes(1);

    const canvasItem = normalizeProblemContent({
      id: 31,
      prompt: "그림에서 고르세요.",
      presentation: {
        mode: "canvas_select",
        show_canvas: true,
        canvas_choices: [
          { choice_id: "c1", value: "1", label: "보기 1", element_ids: ["r1"] },
          { choice_id: "c2", value: "2", label: "보기 2", element_ids: ["r2"] },
        ],
      },
      renderer_data: {
        view_box: { width: 400, height: 200 },
        elements: [
          { id: "r1", type: "rect", attributes: { x: 20, y: 20, width: 80, height: 60, stroke: "#111", fill: "#fff" } },
          { id: "r2", type: "rect", attributes: { x: 140, y: 20, width: 80, height: 60, stroke: "#111", fill: "#fff" } },
        ],
      },
    });
    const onCanvasChange = vi.fn();
    const onCanvasSelect = vi.fn();
    rerender(<StudentProblemView item={canvasItem} value={null} enabled locale="ko"
      onChange={onCanvasChange} onAnswerSelected={onCanvasSelect} />);
    fireEvent.click(screen.getByTestId("canvas-choice-2"));
    expect(onCanvasSelect).toHaveBeenCalledWith("2");
    expect(onCanvasChange).not.toHaveBeenCalled();
    rerender(<StudentProblemView item={{ ...canvasItem, canvasSelectMulti: true }} value={null} enabled locale="ko"
      onChange={onCanvasChange} onAnswerSelected={onCanvasSelect} />);
    fireEvent.click(screen.getByTestId("canvas-choice-2"));
    expect(onCanvasChange).toHaveBeenCalledWith(["2"]);
    expect(onCanvasSelect).toHaveBeenCalledTimes(1);
  });

  it("projects visual renderer removing duplicate prompt while preserving diagram labels and resolving relative images", () => {
    const item = normalizeProblemContent({
      id: 40,
      prompt: "사과가 모두 몇 개인가요?",
      renderer_data: {
        view_box: { width: 800, height: 400 },
        elements: [
          {
            id: "q1",
            type: "text",
            text: "사과가 모두 몇 개인가요?",
            attributes: { x: 20, y: 30, "font-size": 20, "data-semantic-role": "question" },
          },
          {
            id: "img1",
            type: "image",
            attributes: { x: 100, y: 100, width: 120, height: 120, href: "apples.png" },
          },
          {
            id: "lb1",
            type: "text",
            text: "3개",
            attributes: { x: 160, y: 240, "font-size": 16, "data-semantic-role": "diagram_label" },
          },
        ],
      },
    });

    const projected = projectVisualRenderer(item);
    expect(projected.elements?.map((e) => e.id)).toEqual(["img1", "lb1"]);
    expect(projected.presentation_viewport).toBeDefined();
    expect(resolveImageHref("apples.png", "http://127.0.0.1:8000/api/v1/problems/40/asset")).toBe(
      "http://127.0.0.1:8000/api/v1/problems/40/asset/apples.png",
    );
    expect(resolveImageHref("/api/v1/problems/40/asset/?name=apples.png", "http://127.0.0.1:8000")).toBe(
      "http://127.0.0.1:8000/api/v1/problems/40/asset/?name=apples.png",
    );
    expect(resolveImageHref("data:image/png;base64,abc")).toBe("data:image/png;base64,abc");
  });

  it("omits the visible '답 1' label for single-field panels and keeps labels for multi-field panels", () => {
    const singleChoice = normalizeProblemContent({
      input_schema: {
        fields: [{
          id: "choice",
          type: "choice",
          choices: [{ label: "○", value: "O" }, { label: "×", value: "X" }],
        }],
      },
    });
    const { rerender } = render(
      <StudentProblemView item={singleChoice} value="" enabled locale="ko" onChange={() => undefined} />,
    );
    expect(screen.queryByText("답 1")).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "답 1" })).toBeInTheDocument();

    const multiInput = normalizeProblemContent({
      input_schema: {
        fields: [
          { id: "a", type: "number" },
          { id: "b", type: "number" },
        ],
      },
    });
    rerender(
      <StudentProblemView item={multiInput} value={["", ""]} enabled locale="ko" onChange={() => undefined} />,
    );
    expect(screen.getByText("답 1")).toBeInTheDocument();
    expect(screen.getByText("답 2")).toBeInTheDocument();
  });

  it("caps excessive canvas text upscaling on wide viewports and syncs prompt font size", () => {
    const renderer = {
      view_box: { x: 0, y: 0, width: 520, height: 180 },
      elements: [
        { id: "t1", type: "text", text: "<보기> 325, 532, 334, 985, 415", attributes: { x: 20, y: 40, "font-size": 24 } },
        { id: "t2", type: "text", text: "+ = 749", attributes: { x: 80, y: 120, "font-size": 24 } },
      ],
    };
    const desktopMetrics = computeCanvasMetrics(renderer, 900);
    expect(desktopMetrics.scale).toBeGreaterThan(1.2);
    expect(desktopMetrics.scale).toBeLessThanOrEqual(2.25);
    expect(desktopMetrics.renderedFontSize).toBeGreaterThanOrEqual(30);
    expect(desktopMetrics.renderedFontSize).toBeLessThanOrEqual(38.5);

    const mobileMetrics = computeCanvasMetrics(renderer, 310);
    expect(mobileMetrics.scale).toBeLessThan(1);
    expect(mobileMetrics.renderedFontSize).toBeLessThan(16);
    expect(mobileMetrics.overflowX).toBe(false);

    // Compact vertical multiplication diagrams (e.g. 18 x 3 = 54) scale up comfortably
    // on both mobile and desktop while staying well inside the viewport without overflowing.
    const verticalMulRenderer = {
      view_box: { x: 0, y: 0, width: 886, height: 360 },
      presentation_viewport: { x: 96, y: 51, width: 128, height: 173 },
      elements: [
        { id: "carry", type: "text", text: "2", attributes: { x: 171, y: 87, "font-size": 20 } },
        { id: "top1", type: "text", text: "1", attributes: { x: 177, y: 123, "font-size": 24 } },
        { id: "top0", type: "text", text: "8", attributes: { x: 209, y: 123, "font-size": 24 } },
        { id: "op", type: "text", text: "×", attributes: { x: 116, y: 157, "font-size": 22 } },
        { id: "bot0", type: "text", text: "3", attributes: { x: 209, y: 157, "font-size": 24 } },
        { id: "res1", type: "text", text: "5", attributes: { x: 177, y: 205, "font-size": 24 } },
        { id: "res0", type: "text", text: "4", attributes: { x: 209, y: 205, "font-size": 24 } },
      ],
    };
    const verticalMulMetrics = computeCanvasMetrics(verticalMulRenderer, 340);
    expect(verticalMulMetrics.overflowX).toBe(false);
    expect(verticalMulMetrics.scale).toBeGreaterThan(1.2);
    expect(verticalMulMetrics.canvasWidth).toBeGreaterThanOrEqual(170);
    expect(verticalMulMetrics.canvasWidth).toBeLessThanOrEqual(240);
    expect(verticalMulMetrics.canvasHeight).toBeLessThanOrEqual(280);
    expect(verticalMulMetrics.renderedFontSize).toBeGreaterThanOrEqual(30);
    expect(verticalMulMetrics.renderedFontSize).toBeLessThanOrEqual(34.5);

    // On desktop, compact vertical arithmetic diagrams scale up comfortably without looking tiny.
    const verticalMulDesktop = computeCanvasMetrics(verticalMulRenderer, 820);
    expect(verticalMulDesktop.scale).toBeGreaterThan(1.3);
    expect(verticalMulDesktop.renderedFontSize).toBeGreaterThanOrEqual(34);
    expect(verticalMulDesktop.renderedFontSize).toBeLessThanOrEqual(48.5);

    // Single-digit text_box vertical addition (e.g. 664 + 257) must be treated as compact,
    // not body text, so digits and input boxes upscale comfortably on mobile and desktop.
    const verticalAddBoxRenderer = {
      view_box: { x: 0, y: 0, width: 400, height: 260 },
      presentation_viewport: { x: 112, y: 54, width: 176, height: 194 },
      elements: [
        { id: "d1", type: "text_box", text: "6", attributes: { x: 170, y: 100, width: 34, height: 36, "font-size": 28 } },
        { id: "d2", type: "text_box", text: "6", attributes: { x: 204, y: 100, width: 34, height: 36, "font-size": 28 } },
        { id: "d3", type: "text_box", text: "4", attributes: { x: 238, y: 100, width: 34, height: 36, "font-size": 28 } },
        { id: "op", type: "text_box", text: "+", attributes: { x: 136, y: 140, width: 34, height: 36, "font-size": 28 } },
        { id: "d4", type: "text_box", text: "2", attributes: { x: 170, y: 140, width: 34, height: 36, "font-size": 28 } },
        { id: "d5", type: "text_box", text: "5", attributes: { x: 204, y: 140, width: 34, height: 36, "font-size": 28 } },
        { id: "d6", type: "text_box", text: "7", attributes: { x: 238, y: 140, width: 34, height: 36, "font-size": 28 } },
      ],
    };
    const verticalAddMobile = computeCanvasMetrics(verticalAddBoxRenderer, 340);
    expect(verticalAddMobile.overflowX).toBe(false);
    expect(verticalAddMobile.scale).toBeGreaterThan(1.15);
    expect(verticalAddMobile.canvasWidth).toBeGreaterThanOrEqual(205);
    const verticalAddDesktop = computeCanvasMetrics(verticalAddBoxRenderer, 820);
    expect(verticalAddDesktop.scale).toBeGreaterThan(1.3);
    expect(verticalAddDesktop.canvasWidth).toBeGreaterThanOrEqual(230);

    // A diagram with many small labels (14px) and one body sentence (26px) must cap upscaling
    // using the body sentence size so the sentence never balloons on tablet/desktop viewports.
    const mixedRenderer = {
      view_box: { x: 0, y: 0, width: 520, height: 300 },
      elements: [
        { id: "l1", type: "text", text: "학교", attributes: { x: 300, y: 30, "font-size": 14 } },
        { id: "l2", type: "text", text: "약 500 m", attributes: { x: 200, y: 80, "font-size": 14 } },
        { id: "l3", type: "text", text: "문구점", attributes: { x: 310, y: 120, "font-size": 14 } },
        { id: "l4", type: "text", text: "시청", attributes: { x: 180, y: 160, "font-size": 14 } },
        { id: "l5", type: "text", text: "도서관", attributes: { x: 310, y: 180, "font-size": 14 } },
        { id: "body", type: "text_box", text: "학교에서 약 500 m 떨어진 곳에 있는 장소는 (문구점, 도서관, 시청)입니다.", attributes: { x: 20, y: 230, width: 480, height: 60, "font-size": 26 } },
      ],
    };
    const tabletMetrics = computeCanvasMetrics(mixedRenderer, 768);
    expect(tabletMetrics.scale).toBeGreaterThan(1);
    expect(tabletMetrics.renderedFontSize).toBeLessThanOrEqual(38.5);

    // On mobile (e.g. 9179/9180/9181 map + sentence), small 14px map labels must not
    // force horizontal overflow or balloon the sentence text.
    const mixedMobileMetrics = computeCanvasMetrics(mixedRenderer, 340);
    expect(mixedMobileMetrics.overflowX).toBe(false);
    expect(mixedMobileMetrics.canvasWidth).toBeLessThanOrEqual(340);
    expect(mixedMobileMetrics.scale).toBeLessThan(1);
    expect(mixedMobileMetrics.renderedFontSize).toBeGreaterThanOrEqual(13);
    expect(mixedMobileMetrics.renderedFontSize).toBeLessThanOrEqual(18);

    // Wide fraction bar / number line diagrams (e.g. 8736 / 8737) fit on one screen
    // across mobile portrait, mobile landscape, and tablet without horizontal overflow.
    const numberLineRenderer = {
      view_box: { x: 0, y: 0, width: 960, height: 650 },
      presentation_viewport: { x: 52, y: 197, width: 600, height: 390 },
      elements: [
        { id: "l0", type: "text", text: "0", attributes: { x: 170, y: 310, "font-size": 26 } },
        { id: "l1", type: "text", text: "1", attributes: { x: 395, y: 310, "font-size": 26 } },
        { id: "l2", type: "text", text: "2(m)", attributes: { x: 625, y: 310, "font-size": 26 } },
        { id: "n1", type: "text", text: "9", attributes: { x: 105, y: 259, "font-size": 30 } },
        { id: "d1", type: "text", text: "7", attributes: { x: 105, y: 299, "font-size": 30 } },
      ],
    };
    const nlPortrait = computeCanvasMetrics(numberLineRenderer, 330, 310);
    expect(nlPortrait.overflowX).toBe(false);
    expect(nlPortrait.canvasWidth).toBeLessThanOrEqual(330);
    expect(nlPortrait.canvasHeight).toBeLessThanOrEqual(310);
    expect(nlPortrait.renderedFontSize).toBeGreaterThanOrEqual(12.5);

    const nlLandscape = computeCanvasMetrics(numberLineRenderer, 610, 195);
    expect(nlLandscape.overflowX).toBe(false);
    expect(nlLandscape.canvasHeight).toBeLessThanOrEqual(195);
    expect(nlLandscape.renderedFontSize).toBeGreaterThanOrEqual(12.5);

    const nlTablet = computeCanvasMetrics(numberLineRenderer, 768, 360);
    expect(nlTablet.overflowX).toBe(false);
    expect(nlTablet.canvasHeight).toBeLessThanOrEqual(360);
    expect(nlTablet.renderedFontSize).toBeLessThanOrEqual(24.5);
  });

  it("applies Lucian #406 (u406) styling to multi-digit canvas blanks and panel inputs", () => {
    const canvasProblem = normalizeProblemContent({
      presentation: {
        mode: "canvas_slots",
        show_canvas: true,
        canvas_bindings: { "slot.ones": 0, "slot.tens": 1 },
      },
      input_schema: {
        fields: [
          { id: "ones", type: "digit", max_length: 1 },
          { id: "tens", type: "number", max_length: 3 },
        ],
      },
      renderer_data: {
        view_box: { x: 0, y: 0, width: 300, height: 200 },
        elements: [
          {
            id: "slot.ones",
            type: "rect",
            attributes: { x: 100, y: 40, width: 30, height: 30 },
            interaction: { type: "input", role: "answer", value_type: "digit", max_length: 1, order: 0, include_in_submission: true },
          },
          {
            id: "slot.tens",
            type: "rect",
            attributes: { x: 80, y: 90, width: 70, height: 32 },
            interaction: { type: "input", role: "answer", value_type: "integer", max_length: 3, order: 1, include_in_submission: true },
          },
        ],
      },
    });
    const { container } = render(
      <StudentProblemView item={canvasProblem} value={["9", "50"]} enabled locale="ko" onChange={() => undefined} />,
    );
    expect(container.querySelectorAll(".u406.u406-b:not(.u406-panel)").length).toBe(2);
    expect(container.querySelectorAll("svg rect").length).toBe(0);

    const panelProblem = normalizeProblemContent({
      input_schema: { fields: [{ id: "answer", type: "number" }] },
    });
    const panelView = render(
      <StudentProblemView item={panelProblem} value="490" enabled locale="ko" onChange={() => undefined} />,
    );
    expect(panelView.container.querySelector(".u406.u406-b.u406-panel")).toBeInTheDocument();
  });

  it("wraps independent canvas_select choice figures into cards on narrow viewports while keeping shapes visible", () => {
    const item = normalizeProblemContent({
      prompt: "반직선을 선택하세요.",
      presentation: {
        mode: "canvas_select",
        show_canvas: true,
        canvas_choices: [
          { choice_id: "c0", value: "1", label: "1번", element_ids: ["r0"] },
          { choice_id: "c1", value: "2", label: "2번", element_ids: ["r1"] },
          { choice_id: "c2", value: "3", label: "3번", element_ids: ["r2"] },
        ],
      },
      renderer_data: {
        view_box: { width: 886, height: 220 },
        elements: [
          { id: "r0", type: "rect", attributes: { x: 20, y: 40, width: 240, height: 110, fill: "transparent" } },
          { id: "p0", type: "path", attributes: { d: "M 40 120 Q 100 60 220 80", stroke: "#111", "stroke-width": 2, fill: "none" } },
          { id: "r1", type: "rect", attributes: { x: 290, y: 40, width: 240, height: 110, fill: "transparent" } },
          { id: "p1", type: "path", attributes: { d: "M 310 60 L 340 120 L 500 100", stroke: "#111", "stroke-width": 2, fill: "none" } },
          { id: "r2", type: "rect", attributes: { x: 560, y: 40, width: 240, height: 110, fill: "transparent" } },
          { id: "l2", type: "line", attributes: { x1: 580, y1: 60, x2: 780, y2: 120, stroke: "#111", "stroke-width": 2 } },
        ],
      },
    });
    const { container } = render(
      <StudentProblemView item={item} value="3" enabled={false} locale="ko" onChange={() => undefined} />,
    );
    expect(container.querySelector(".modu-canvas-choice-grid")).toBeInTheDocument();
    expect(container.querySelectorAll(".modu-canvas-choice.is-wrapped-card").length).toBe(3);
    expect(container.querySelectorAll(".modu-canvas-choice.is-wrapped-card > svg path, .modu-canvas-choice.is-wrapped-card > svg line").length).toBe(3);
  });

  it("shows circled number badges for unnumbered choices and avoids double-numbering or OX numbering", () => {
    const unnumbered = normalizeProblemContent({
      id: 40,
      prompt: "계산 결과가 더 작은 것을 선택하세요.",
      presentation: { mode: "panel_input", show_canvas: false },
      input_schema: {
        fields: [
          {
            id: "answer",
            type: "choice",
            choices: [
              { label: "32 × 3", value: "1" },
              { label: "20 × 4", value: "2" },
            ],
          },
        ],
      },
    });
    const onSelect = vi.fn();
    const { container, rerender } = render(
      <StudentProblemView item={unnumbered} value="2" enabled locale="ko" onChange={vi.fn()} onAnswerSelected={onSelect} />,
    );
    const badges = Array.from(container.querySelectorAll(".u015-num")).map((el) => el.textContent);
    expect(badges).toEqual(["1", "2"]);
    expect(container.querySelector(".u015-frame")).toBeInTheDocument();

    const first = screen.getByTestId("panel-choice-0-0");
    const second = screen.getByTestId("panel-choice-0-1");
    expect(second).toHaveAttribute("aria-pressed", "true");
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(document.activeElement).toBe(second);

    const prefixed = normalizeProblemContent({
      id: 41,
      prompt: "옳은 것을 고르세요.",
      presentation: { mode: "panel_input", show_canvas: false },
      input_schema: {
        fields: [
          {
            id: "answer",
            type: "choice",
            choices: [
              { label: "(1) 10", value: "1" },
              { label: "(2) 20", value: "2" },
            ],
          },
        ],
      },
    });
    rerender(<StudentProblemView item={prefixed} value={null} enabled locale="ko" onChange={vi.fn()} />);
    expect(container.querySelectorAll(".u015-num").length).toBe(0);

    const ox = normalizeProblemContent({
      id: 42,
      prompt: "맞으면 O, 틀리면 X를 고르세요.",
      presentation: { mode: "panel_input", show_canvas: false },
      input_schema: {
        fields: [
          {
            id: "answer",
            type: "choice",
            choices: [
              { label: "O", value: "O" },
              { label: "X", value: "X" },
            ],
          },
        ],
      },
    });
    rerender(<StudentProblemView item={ox} value={null} enabled locale="ko" onChange={vi.fn()} />);
    expect(container.querySelectorAll(".u015-num").length).toBe(0);
  });

  it("splits multi-sentence prompts, highlights key conditions (#281), and toggles sentence focus (#368) for 3+ sentences", () => {
    const shortItem = normalizeProblemContent({
      id: 50,
      prompt: "계산 결과가 더 작은 것을 선택하세요.",
      presentation: { mode: "panel_input", show_canvas: false },
      input_schema: { fields: [{ id: "answer", type: "choice", choices: [{ label: "32 × 3", value: "1" }, { label: "20 × 4", value: "2" }] }] },
    });
    const { container, rerender } = render(
      <StudentProblemView item={shortItem} value={null} enabled locale="ko" onChange={vi.fn()} />,
    );
    expect(container.querySelectorAll("mark.u281-mk").length).toBe(1);
    expect(container.querySelector("mark.u281-mk")?.textContent).toBe("더 작은");
    expect(screen.queryByTestId("prompt-focus-toggle")).not.toBeInTheDocument();

    const longItem = normalizeProblemContent({
      id: 51,
      prompt: "민수는 색종이 3.5장을 가지고 있습니다. 동생에게 1.2장을 주었습니다. 남은 색종이는 몇 장인가요?",
      presentation: { mode: "panel_input", show_canvas: false },
      input_schema: { fields: [{ id: "answer", type: "number" }] },
    });
    rerender(<StudentProblemView item={longItem} value="" enabled locale="ko" onChange={vi.fn()} />);
    const sentences = container.querySelectorAll(".u368-s");
    expect(sentences.length).toBe(3);
    expect(sentences[0]).toHaveClass("is-context");
    expect(sentences[1]).toHaveClass("is-context");
    expect(sentences[2]).toHaveClass("is-question");
    expect(container.querySelector("mark.u281-mk")?.textContent).toBe("남은");

    const toggle = screen.getByTestId("prompt-focus-toggle");
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(sentences[0]).toHaveClass("on");

    const promptBody = container.querySelector(".modu-student-prompt") as HTMLElement;
    fireEvent.keyDown(promptBody, { key: "ArrowDown" });
    expect(sentences[1]).toHaveClass("on");
    fireEvent.click(sentences[2]);
    expect(sentences[2]).toHaveClass("on");
  });

  it("reflows data-flow-block diagram groups on narrow viewports with a shared scale", () => {
    const item = normalizeProblemContent({
      id: 60,
      prompt: "262+271을 수 모형으로 알아보시오. 낱개 모형끼리 더하면 몇 개입니까?",
      presentation: { mode: "panel_input", show_canvas: true },
      input_schema: { fields: [{ id: "answer", type: "number" }] },
      renderer_data: {
        view_box: { width: 920, height: 260 },
        elements: [
          { id: "box_262", type: "rect", attributes: { x: 20, y: 20, width: 410, height: 150, stroke: "#e11d48", fill: "none", "data-flow-block": "block_1" } },
          { id: "lbl_262", type: "text", text: "262", attributes: { x: 225, y: 210, "font-size": 24, "text-anchor": "middle", "data-flow-block": "block_1" } },
          { id: "box_271", type: "rect", attributes: { x: 470, y: 20, width: 410, height: 150, stroke: "#e11d48", fill: "none", "data-flow-block": "block_2" } },
          { id: "lbl_271", type: "text", text: "271", attributes: { x: 675, y: 210, "font-size": 24, "text-anchor": "middle", "data-flow-block": "block_2" } },
        ],
      },
    });
    const { container } = render(
      <StudentProblemView item={item} value="" enabled locale="ko" onChange={vi.fn()} />,
    );
    const grid = container.querySelector('[data-testid="canvas-flow-grid"]');
    expect(grid).toBeInTheDocument();
    const blocks = Array.from(container.querySelectorAll(".modu-canvas-flow-block")) as HTMLElement[];
    expect(blocks.length).toBe(2);
    expect(blocks[0].dataset.flowBlock).toBe("block_1");
    expect(blocks[1].dataset.flowBlock).toBe("block_2");
    // Equal logical widths must produce identical rendered widths (shared scale preserved).
    expect(blocks[0].style.width).toBe(blocks[1].style.width);
  });

  it("reflows small-viewBox data-flow-block diagrams into a single column on narrow mobile viewports", () => {
    const clientWidthSpy = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(350);
    try {
      const item = normalizeProblemContent({
        id: 61,
        prompt: "262+271을 수 모형으로 알아보시오. 십 모형끼리 더한 것은 백 모형 몇 개와 십 모형 몇 개가 됩니까?",
        presentation: { mode: "panel_input", show_canvas: true },
        input_schema: { fields: [{ id: "hundreds", type: "number" }, { id: "tens", type: "number" }] },
        renderer_data: {
          view_box: { width: 400, height: 145 },
          elements: [
            { id: "box_262", type: "rect", attributes: { x: 14, y: 24, width: 176, height: 62, stroke: "#e36b72", fill: "#fff", "data-flow-block": "block_1" } },
            { id: "lbl_262", type: "text", text: "262", attributes: { x: 94, y: 105, "font-size": 16, "data-flow-block": "block_1" } },
            { id: "box_271", type: "rect", attributes: { x: 204, y: 24, width: 178, height: 62, stroke: "#e36b72", fill: "#fff", "data-flow-block": "block_2" } },
            { id: "lbl_271", type: "text", text: "271", attributes: { x: 284, y: 105, "font-size": 16, "data-flow-block": "block_2" } },
          ],
        },
      });
      const { container } = render(
        <StudentProblemView item={item} value={["", ""]} enabled locale="ko" onChange={vi.fn()} />,
      );
      const grid = container.querySelector('[data-testid="canvas-flow-grid"]');
      expect(grid).toBeInTheDocument();
      expect(grid).toHaveClass("is-single-col");
      const blocks = Array.from(container.querySelectorAll(".modu-canvas-flow-block")) as HTMLElement[];
      expect(blocks.length).toBe(2);
      expect(parseInt(blocks[0].style.width, 10)).toBeGreaterThan(200);
    } finally {
      clientWidthSpy.mockRestore();
    }
  });

  it("renders interactive vertical_arithmetic panel block with carry and digit blanks bound to panel_input fields without duplicating generic inputs", () => {
    const onChange = vi.fn();
    const item = normalizeProblemContent({
      id: 62,
      prompt: "세로셈을 계산하시오.",
      presentation: {
        mode: "panel_input",
        show_canvas: false,
        panel_blocks: [
          {
            id: "blk_arith_1",
            type: "vertical_arithmetic",
            operator: "+",
            top: "326",
            bottom: "297",
            result: "623",
            format: "vertical",
            carryMode: "auto",
            resultDisplay: "blanks",
            showGridLines: true,
            blankSlots: [
              { key: "carry:2", fieldIndex: 0, answer: "1", maxLength: 1 },
              { key: "carry:1", fieldIndex: 1, answer: "1", maxLength: 1 },
              { key: "res:2", fieldIndex: 2, answer: "6", maxLength: 1 },
              { key: "res:1", fieldIndex: 3, answer: "2", maxLength: 1 },
              { key: "res:0", fieldIndex: 4, answer: "3", maxLength: 1 },
            ],
          },
        ],
      },
      input_schema: {
        fields: [
          { id: "c2", type: "digit", max_length: 1 },
          { id: "c1", type: "digit", max_length: 1 },
          { id: "r2", type: "digit", max_length: 1 },
          { id: "r1", type: "digit", max_length: 1 },
          { id: "r0", type: "digit", max_length: 1 },
        ],
      },
    });

    const { container, getByTestId } = render(
      <StudentProblemView item={item} value={["", "", "", "", ""]} enabled locale="ko" onChange={onChange} />,
    );

    // Exactly 5 interactive blanks inside the DOM arithmetic grid, and zero duplicate generic panel fields
    expect(container.querySelectorAll(".mm-arith-blank")).toHaveLength(5);
    expect(container.querySelectorAll(".modu-answer-field")).toHaveLength(0);

    // Typing into the ones-place result blank updates fieldIndex 4
    fireEvent.change(getByTestId("assignment-answer-4"), { target: { value: "3" } });
    expect(onChange).toHaveBeenCalledWith(["", "", "", "", "3"]);
  });

  it("renders interactive math_flow and number_bond panel blocks bound to panel_input fields without duplicates", () => {
    const onFlowChange = vi.fn();
    const flowItem = normalizeProblemContent({
      id: 63,
      prompt: "빈 곳에 알맞은 수를 써넣으시오.",
      presentation: {
        mode: "panel_input",
        show_canvas: false,
        panel_blocks: [
          {
            id: "blk_flow_1",
            type: "math_flow",
            start: { value: "156", shape: "pill" },
            steps: [
              { operator: "+278", target: { fieldIndex: 0, answer: "434", maxLength: 4, shape: "pill" } },
              { operator: "+697", target: { fieldIndex: 1, answer: "1131", maxLength: 5, shape: "pill" } },
            ],
          },
        ],
      },
      input_schema: {
        fields: [
          { id: "f0", type: "number", max_length: 4 },
          { id: "f1", type: "number", max_length: 5 },
        ],
      },
    });
    const flowView = render(
      <StudentProblemView item={flowItem} value={["", ""]} enabled locale="ko" onChange={onFlowChange} />,
    );
    expect(flowView.container.querySelectorAll(".mm-diagram-blank")).toHaveLength(2);
    expect(flowView.container.querySelectorAll(".modu-answer-field")).toHaveLength(0);
    fireEvent.change(flowView.getByTestId("assignment-answer-0"), { target: { value: "434" } });
    expect(onFlowChange).toHaveBeenCalledWith(["434", ""]);
    flowView.unmount();

    const onBondChange = vi.fn();
    const bondItem = normalizeProblemContent({
      id: 64,
      prompt: "다음 <보기>와 같이 빈 곳에 알맞은 수를 써넣으시오.",
      presentation: {
        mode: "panel_input",
        show_canvas: false,
        panel_blocks: [
          {
            id: "blk_bond_1",
            type: "number_bond",
            cards: [
              { label: "<보기>", isExample: true, left: { value: "259" }, right: { value: "287" }, bottom: { value: "546" } },
              { left: { value: "236" }, right: { value: "465" }, bottom: { fieldIndex: 0, answer: "701", maxLength: 4 } },
            ],
          },
        ],
      },
      input_schema: {
        fields: [{ id: "f0", type: "number", max_length: 4 }],
      },
    });
    const bondView = render(
      <StudentProblemView item={bondItem} value={[""]} enabled locale="ko" onChange={onBondChange} />,
    );
    expect(bondView.container.querySelectorAll(".mm-bond-circle")).toHaveLength(2);
    expect(bondView.container.querySelectorAll(".mm-diagram-blank")).toHaveLength(1);
    expect(bondView.container.querySelectorAll(".modu-answer-field")).toHaveLength(0);
    fireEvent.change(bondView.getByTestId("assignment-answer-0"), { target: { value: "701" } });
    expect(onBondChange).toHaveBeenCalledWith("701");
  });
});
