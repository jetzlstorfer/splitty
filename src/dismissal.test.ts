import { describe, expect, it } from "vitest";
import { dismissalValue, isDismissed } from "./dismissal";

const now = Date.parse("2026-12-16T10:00:00Z");

describe("prompt dismissal", () => {
  it("keeps the permanent marker used by existing prompts", () => {
    expect(dismissalValue()).toBe("1");
    expect(isDismissed("1", now)).toBe(true);
    expect(isDismissed("1", now + 400 * 86_400_000)).toBe(true);
  });
  it("hides a snoozed prompt until exactly the chosen number of days has passed", () => {
    const value = dismissalValue(30, now);
    expect(Number(value)).toBe(Date.parse("2027-01-15T10:00:00Z"));
    expect(isDismissed(value, now)).toBe(true);
    expect(isDismissed(value, now + 30 * 86_400_000 - 1)).toBe(true);
    expect(isDismissed(value, now + 30 * 86_400_000)).toBe(false);
  });
  it("shows the prompt when nothing or something unreadable is stored", () => {
    expect(isDismissed(null, now)).toBe(false);
    expect(isDismissed("", now)).toBe(false);
    expect(isDismissed("soon", now)).toBe(false);
    expect(isDismissed("0", now)).toBe(false);
  });
});
