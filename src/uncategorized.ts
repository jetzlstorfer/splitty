import type { Entry } from "../shared/model";
import { categoryLabels, expenseCategory, normalizeText, storedCategory, type Category } from "./categories";

export type AssignableCategory = Exclude<Category, "general" | "payment">;

const assignable = (Object.keys(categoryLabels) as Category[])
  .filter((category): category is AssignableCategory => category !== "general" && category !== "payment");

/** An expense stays unassigned until it resolves to a real category or the household explicitly keeps it as General. */
export function needsCategory(entry: Entry): boolean {
  if (entry.deleted || entry.kind === "settlement") return false;
  if (entry.categoryMode === "manual" && storedCategory(entry.category) === "general") return false;
  return expenseCategory(entry.description, entry.category, entry.kind, entry.categoryMode) === "general";
}

/** Largest absolute amounts first, so the biggest gaps in the statistics close first. */
export function uncategorizedQueue(entries: Entry[], blocked: ReadonlySet<string> = new Set()): Entry[] {
  return entries.filter((entry) => !blocked.has(entry.id) && needsCategory(entry)).sort((a, b) =>
    Math.abs(b.amountCents) - Math.abs(a.amountCents) || b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

export function similarEntries(entry: Entry, queue: Entry[]): Entry[] {
  const key = normalizeText(entry.description);
  return key ? queue.filter((other) => other.id !== entry.id && normalizeText(other.description) === key) : [];
}

export interface CategoryHistory {
  byDescription: Map<string, Map<AssignableCategory, number>>;
  usage: Map<AssignableCategory, number>;
}

/** What this household already decided, by description and overall, ignoring uncategorized entries. */
export function categoryHistory(entries: Entry[]): CategoryHistory {
  const byDescription = new Map<string, Map<AssignableCategory, number>>();
  const usage = new Map<AssignableCategory, number>();
  for (const entry of entries) {
    if (entry.deleted || entry.kind === "settlement") continue;
    const category = expenseCategory(entry.description, entry.category, entry.kind, entry.categoryMode);
    if (category === "general" || category === "payment") continue;
    usage.set(category, (usage.get(category) ?? 0) + 1);
    const key = normalizeText(entry.description);
    if (!key) continue;
    const counts = byDescription.get(key) ?? new Map<AssignableCategory, number>();
    counts.set(category, (counts.get(category) ?? 0) + 1);
    byDescription.set(key, counts);
  }
  return { byDescription, usage };
}

export function suggestedCategories(entry: Entry, history: CategoryHistory, limit = 3): AssignableCategory[] {
  const counts = history.byDescription.get(normalizeText(entry.description));
  if (!counts) return [];
  return [...counts].sort((a, b) => b[1] - a[1] || assignable.indexOf(a[0]) - assignable.indexOf(b[0]))
    .slice(0, limit).map(([category]) => category);
}

/** The most used categories first; ties keep the declared order. */
export function rankedCategories(history: CategoryHistory): AssignableCategory[] {
  return [...assignable].sort((a, b) => (history.usage.get(b) ?? 0) - (history.usage.get(a) ?? 0));
}
