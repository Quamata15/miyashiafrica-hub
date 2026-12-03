import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import Honeypot, { HONEYPOT_NAME, isBotSubmission } from "@/components/Honeypot";

function formWith(value: string) {
  const { container } = render(<form><Honeypot /></form>);
  const form = container.querySelector("form")!;
  (form.querySelector(`input[name="${HONEYPOT_NAME}"]`) as HTMLInputElement).value = value;
  return form;
}

describe("honeypot", () => {
  it("lets people through (field left empty)", () => {
    expect(isBotSubmission({ currentTarget: formWith("") })).toBe(false);
  });
  it("flags bots that fill the hidden field", () => {
    expect(isBotSubmission({ currentTarget: formWith("http://spam.example") })).toBe(true);
  });
  it("keeps the trap out of the keyboard order", () => {
    const input = formWith("").querySelector("input")!;
    expect(input.tabIndex).toBe(-1);
  });
});
