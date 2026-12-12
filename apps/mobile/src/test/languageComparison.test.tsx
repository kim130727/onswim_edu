import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { LanguageComparison } from "@modu/student-renderer";

it("loads both languages only when requested and renders read-only student views", async () => {
  HTMLDialogElement.prototype.showModal ??= () => {};
  const show = vi.spyOn(HTMLDialogElement.prototype, "showModal").mockImplementation(function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  });
  const load = vi.fn(async (): Promise<[{ prompt: string }, { prompt: string }]> =>
    [{ prompt: "비교 원문" }, { prompt: "Переклад завдання" }]);
  render(<LanguageComparison locale="uk" load={load} />);
  expect(load).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Порівняти з оригіналом" }));
  expect(await screen.findByText("Переклад завдання")).toBeTruthy();
  expect(screen.getByText("비교 원문")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Закрити" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  show.mockRestore();
});
