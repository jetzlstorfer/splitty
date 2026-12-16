import { describe, expect, it } from "vitest";
import { example } from "../tests/fixtures";
import { categoryHistory, needsCategory, rankedCategories, similarEntries, suggestedCategories, uncategorizedQueue } from "./uncategorized";

const manual = (id: string, description: string, category: string, extra = {}) =>
  example({ id, description, category, categoryMode: "manual", ...extra });

describe("uncategorized expenses", () => {
  it("flags only live expenses that still resolve to General", () => {
    expect(needsCategory(example({ description: "Mystery" }))).toBe(true);
    expect(needsCategory(example({ description: "Billa" }))).toBe(false);
    expect(needsCategory(example({ description: "Mystery", categoryMode: "auto" }))).toBe(true);
    expect(needsCategory(manual("a", "Mystery", "pets"))).toBe(false);
    expect(needsCategory(example({ description: "Mystery", deleted: true }))).toBe(false);
    expect(needsCategory(example({ description: "Mystery", kind: "settlement" }))).toBe(false);
    expect(needsCategory(example({ description: "Mystery", kind: "imported", paidBy: null, shareA: null, importKey: "k", category: "Allgemein" }))).toBe(true);
    expect(needsCategory(example({ description: "Mystery", kind: "imported", paidBy: null, shareA: null, importKey: "k", category: "Gesundheit" }))).toBe(false);
  });
  it("treats an explicit General choice as a decision", () => {
    expect(needsCategory(manual("a", "Mystery", "general"))).toBe(false);
    expect(needsCategory(manual("b", "Mystery", "general", { kind: "imported", paidBy: null, shareA: null, importKey: "k" }))).toBe(false);
  });
  it("orders by absolute amount, then newest date, and skips blocked entries", () => {
    const queue = uncategorizedQueue([
      example({ id: "small", description: "Mystery", amountCents: 500 }),
      example({ id: "refund", description: "Mystery", amountCents: -9000, kind: "imported", paidBy: null, shareA: null, importKey: "r" }),
      example({ id: "old", description: "Mystery", amountCents: 7000, date: "2024-01-01" }),
      example({ id: "new", description: "Mystery", amountCents: 7000, date: "2024-02-01" }),
      example({ id: "blocked", description: "Mystery", amountCents: 99000 }),
      example({ id: "known", description: "Billa", amountCents: 50000 })
    ], new Set(["blocked"]));
    expect(queue.map((entry) => entry.id)).toEqual(["refund", "new", "old", "small"]);
  });
  it("finds similar descriptions regardless of case, accents and punctuation", () => {
    const first = example({ id: "1", description: "Café  Central!" });
    const others = [first, example({ id: "2", description: "cafe central" }), example({ id: "3", description: "Other" })];
    expect(similarEntries(first, others).map((entry) => entry.id)).toEqual(["2"]);
    expect(similarEntries(example({ description: "!!!" }), [example({ id: "2", description: "???" })])).toEqual([]);
  });
  it("suggests what the household already chose for the same description, most frequent first", () => {
    const history = categoryHistory([
      manual("1", "Tennis club", "sports"), manual("2", "tennis Club", "sports"), manual("3", "Tennis club", "education"),
      manual("4", "Tennis club", "general"), manual("5", "Tennis club", "pets", { deleted: true }),
      example({ id: "6", description: "Tennis club", kind: "settlement" })
    ]);
    expect(suggestedCategories(example({ description: "TENNIS CLUB" }), history)).toEqual(["sports", "education"]);
    expect(suggestedCategories(example({ description: "Tennis club" }), history, 1)).toEqual(["sports"]);
    expect(suggestedCategories(example({ description: "Unknown" }), history)).toEqual([]);
  });
  it("ranks categories by household use and never offers General or payment", () => {
    const ranked = rankedCategories(categoryHistory([
      manual("1", "A", "pets"), manual("2", "B", "pets"), manual("3", "C", "travel"), manual("4", "D", "general")
    ]));
    expect(ranked.slice(0, 2)).toEqual(["pets", "travel"]);
    expect(ranked).toContain("groceries");
    expect(ranked).not.toContain("general");
    expect(ranked).not.toContain("payment");
    expect(new Set(ranked).size).toBe(ranked.length);
  });
});
