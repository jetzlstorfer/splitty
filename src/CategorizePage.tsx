import { useMemo, useState } from "react";
import { ChevronLeft, Pencil, SkipForward, Sparkles, Undo2 } from "lucide-react";
import type { Entry } from "../shared/model";
import { isActiveDatabase, queueCategoryChanges, type CategoryChange, type Preferences, type SplittyDatabase } from "./db";
import { categoryLabels, type Category } from "./categories";
import ExpenseIcon from "./ExpenseIcon";
import { useLocale } from "./i18n";
import { categoryHistory, rankedCategories, similarEntries, suggestedCategories, type AssignableCategory } from "./uncategorized";

type Feedback = { text: string; undo: CategoryChange[] };

export default function CategorizePage({ database, entries, queue, preferences: p, saved, edit, back, onError }: {
  database: SplittyDatabase; entries: Entry[]; queue: Entry[]; preferences: Preferences;
  saved: () => void; edit: (entry: Entry) => void; back: () => void; onError: (error: unknown) => void;
}) {
  const { t, locale, money, number, payer } = useLocale();
  const [skipped, setSkipped] = useState<string[]>([]);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [includeSimilar, setIncludeSimilar] = useState(true);
  const [busy, setBusy] = useState(false);
  const [handled, setHandled] = useState(0);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const history = useMemo(() => categoryHistory(entries), [entries]);
  // The grid keeps its order while sorting so buttons stay where thumbs expect them.
  const [ranked] = useState(() => rankedCategories(history));

  const ordered = useMemo(() => {
    const hidden = new Set(skipped);
    const byId = new Map(queue.map((entry) => [entry.id, entry]));
    return [...queue.filter((entry) => !hidden.has(entry.id)), ...skipped.flatMap((id) => byId.get(id) ?? [])];
  }, [queue, skipped]);
  const focused = focusId ? ordered.find((entry) => entry.id === focusId) : undefined;
  const current = focused ?? ordered[0];
  const upNext = ordered.filter((entry) => entry !== current);
  const similar = useMemo(() => current ? similarEntries(current, queue) : [], [current, queue]);
  const suggestions = useMemo(() => current ? suggestedCategories(current, history) : [], [current, history]);
  const total = queue.reduce((sum, entry) => sum + entry.amountCents, 0);
  const progress = handled + queue.length;
  const progressText = t("{done} of {total} sorted", { done: number(handled), total: number(progress) });

  async function assign(category: Category) {
    if (!current || busy) return;
    const targets = includeSimilar ? [current, ...similar] : [current];
    setBusy(true);
    try {
      const undo = await queueCategoryChanges(targets.map((entry) => ({ id: entry.id, category, categoryMode: "manual" })), database);
      if (!isActiveDatabase(database)) return;
      saved();
      setHandled((count) => count + undo.length);
      setFocusId(null);
      setFeedback({
        undo, text: undo.length === 1
          ? t("Assigned {description} to {category}", { description: current.description, category: t(categoryLabels[category]) })
          : t("Assigned {count} expenses to {category}", { count: number(undo.length), category: t(categoryLabels[category]) })
      });
    } catch (error) { if (isActiveDatabase(database)) onError(error); }
    finally { setBusy(false); }
  }

  async function undo() {
    if (!feedback?.undo.length || busy) return;
    setBusy(true);
    try {
      await queueCategoryChanges(feedback.undo, database);
      if (!isActiveDatabase(database)) return;
      saved();
      setHandled((count) => Math.max(0, count - feedback.undo.length));
      setFocusId(feedback.undo[0].id);
      setFeedback({ text: t("Change undone"), undo: [] });
    } catch (error) { if (isActiveDatabase(database)) onError(error); }
    finally { setBusy(false); }
  }

  function categoryButton(category: AssignableCategory) {
    return <button key={category} type="button" className="sort-category" disabled={busy} onClick={() => void assign(category)}>
      <span className="sort-category-icon" data-category={category} aria-hidden="true"><ExpenseIcon category={category} size={20} /></span>
      <span>{t(categoryLabels[category])}</span>
    </button>;
  }

  const date = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
  const similarTotal = similar.reduce((sum, entry) => sum + entry.amountCents, 0);

  return <section className="sort-page">
    <header className="page-heading">
      <div>
        <h1>{t("Sort expenses")}</h1>
        {!!queue.length && <p>{t("{count} left · {amount} in total", { count: number(queue.length), amount: money(total) })}</p>}
      </div>
      <button className="pill-button" onClick={back}><ChevronLeft size={16} aria-hidden="true" />{t("Back to expenses")}</button>
    </header>

    {progress > 0 && <>
      <div className="sort-feedback" role="status">
        {feedback ? <><span>{feedback.text}</span>
          {!!feedback.undo.length && <button className="text-button" disabled={busy} onClick={() => void undo()}><Undo2 size={16} aria-hidden="true" />{t("Undo")}</button>}</>
          : <span className="sort-progress-text">{progressText}</span>}
      </div>
      <progress className="sort-progress" aria-label={progressText} max={progress} value={handled} />
    </>}
    {!current ? <div className="empty-state todo-clear-state">
      <span className="todo-clear-icon" aria-hidden="true"><Sparkles size={30} /></span>
      <h2>{t("Everything has a category")}</h2>
      <p>{t("Nothing left to sort. New expenses without a category will show up here.")}</p>
    </div> : <>
      <section className="sort-card" aria-label={t("Expense to sort")}>
        <span className="entry-icon" data-category="general"><ExpenseIcon category="general" size={22} /></span>
        <div className="sort-card-text">
          <h2>{current.description}</h2>
          <p>{date(current.date)} · {current.kind === "imported" ? t("{category} · imported", { category: t(categoryLabels.general) })
            : t("{name} paid", { name: payer(p, current.paidBy!) })}</p>
        </div>
        <strong className="sort-amount">{money(current.amountCents)}</strong>
      </section>

      {!!similar.length && <label className="radio sort-similar">
        <input type="checkbox" checked={includeSimilar} onChange={(event) => setIncludeSimilar(event.target.checked)} />
        <span>{similar.length === 1 ? t("Also assign 1 similar expense ({amount})", { amount: money(similarTotal) })
          : t("Also assign {count} similar expenses ({amount})", { count: number(similar.length), amount: money(similarTotal) })}</span>
      </label>}

      {!!suggestions.length && <div className="sort-suggestions" role="group" aria-label={t("Suggested for this description")}>
        {suggestions.map(categoryButton)}
      </div>}
      <div className="sort-grid" role="group" aria-label={t("Choose a category")}>{ranked.map((category) => categoryButton(category))}</div>

      <div className="sort-actions">
        <button className="secondary" disabled={busy} onClick={() => void assign("general")}>{t("Keep as General")}</button>
        {ordered.length > 1 && <button className="secondary" disabled={busy} onClick={() => {
          setSkipped((ids) => [...ids.filter((id) => id !== current.id), current.id]);
          setFocusId(null);
        }}><SkipForward size={16} aria-hidden="true" />{t("Skip")}</button>}
        <button className="secondary" disabled={busy} onClick={() => edit(current)}><Pencil size={16} aria-hidden="true" />{t("Edit entry")}</button>
      </div>

      {!!upNext.length && <section className="sort-next" aria-label={t("Up next")}>
        <h2 className="section-label">{t("Up next")}</h2>
        <ul>{upNext.slice(0, 5).map((entry) => <li key={entry.id}>
          <button onClick={() => { setFocusId(entry.id); window.scrollTo(0, 0); }}>
            <span className="entry-description"><strong>{entry.description}</strong><small>{date(entry.date)}</small></span>
            <span className="sort-next-amount">{money(entry.amountCents)}</span>
          </button>
        </li>)}</ul>
        {upNext.length > 5 && <p className="sort-more">{t("{count} more", { count: number(upNext.length - 5) })}</p>}
      </section>}
    </>}
  </section>;
}
