import { useRef, useState } from "react";
import { isActiveDatabase, queueNewReceipts, type Preferences, type SplittyDatabase } from "./db";
import type { BankPreview } from "./bankImport";
import { useLocale } from "./i18n";
import { Sheet } from "./Controls";
import { expenseCategory } from "./categories";

export default function BankImportForm({ database, preferences: p, close, saved }: { database: SplittyDatabase; preferences: Preferences; close: () => void; saved: () => void }) {
  const { t, message, money, number, person } = useLocale();
  const [text, setText] = useState("");
  const [filename, setFilename] = useState("");
  const [preview, setPreview] = useState<BankPreview | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const readToken = useRef(0);

  async function choose(file?: File) {
    if (!file) return;
    const token = ++readToken.current;
    setError(""); setPreview(null); setText(""); setFilename(file.name);
    try {
      if (file.size > 10_000_000) throw new Error("Choose an export smaller than 10 MB.");
      const content = await file.text();
      const { readBankCsv } = await import("./bankImport");
      readBankCsv(content);
      if (token !== readToken.current) return;
      setText(content);
    } catch (e) { if (token === readToken.current) setError(e instanceof Error ? e.message : "Could not read this file."); }
  }
  async function inspect() {
    setBusy(true); setError("");
    try {
      const { previewBankImport } = await import("./bankImport");
      const existing = await database.entries.toArray();
      const result = await previewBankImport(text, p.member, new Set(existing.map((entry) => entry.id)),
        existing.filter((entry) => !entry.deleted && expenseCategory(entry.description, entry.category, entry.kind) !== "payment"));
      setPreview(result);
      setSelected(new Set(result.candidates.filter((candidate) => candidate.selected).map((candidate) => candidate.entry.id)));
    } catch (e) { setError(e instanceof Error ? e.message : "Could not preview this import."); }
    finally { setBusy(false); }
  }
  function toggle(id: string) {
    setSelected((current) => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next; });
  }
  const chosen = preview?.candidates.filter((candidate) => selected.has(candidate.entry.id)) ?? [];
  const total = chosen.reduce((sum, candidate) => sum + candidate.entry.amountCents, 0);
  async function confirm() {
    if (!preview || !chosen.length) return;
    setBusy(true); setError("");
    try {
      await queueNewReceipts(chosen.map((candidate) => candidate.entry), database);
      if (isActiveDatabase(database)) { saved(); close(); }
    } catch (e) { setError(e instanceof Error ? e.message : "Import failed. No entries were added."); }
    finally { setBusy(false); }
  }

  return <Sheet title={t("Import bank statement")} close={close}><div className="panel-content">
    <p>{t("Choose a CSV export from your bank. Only debits are suggested. Nothing is saved until you confirm, and the file never leaves this device.")}</p>
    <label className="file-label">{t("Bank statement CSV")}<span className="file-picker">
      <span className="file-picker-button">{t("Choose file")}</span><span>{filename || t("No file selected")}</span>
      <input type="file" aria-label={t("Bank statement CSV")} accept=".csv,text/csv" disabled={busy} onChange={(event) => {
        const file = event.target.files?.[0]; void choose(file); event.target.value = "";
      }} />
    </span></label>
    {!!text && <>
      <p className="muted">{t("Each selected expense is paid by {name} and split equally. You can change the split afterwards.", { name: person(p, p.member) })}</p>
      <button className="secondary" disabled={busy} onClick={inspect}>{t(busy ? "Reading history…" : "Preview import")}</button>
    </>}
    {preview && <div className="import-preview">
      <h3>{t("{count} suggested expenses", { count: number(preview.candidates.length) })}</h3>
      <p>{t("{count} already imported · skipped", { count: number(preview.duplicates) })}</p>
      <p>{t("{count} incoming payments ignored", { count: number(preview.incoming) })}</p>
      {preview.errors.length > 0 && <div className="error" role="alert"><strong>{t("Some rows could not be read.")}</strong><ul>{preview.errors.slice(0, 8).map((e, i) => <li key={i}>{message(e)}</li>)}</ul>{preview.errors.length > 8 && <p>{t("And {count} more errors.", { count: number(preview.errors.length - 8) })}</p>}</div>}
      {!!preview.candidates.length && <ul className="bank-candidates">
        {preview.candidates.map(({ entry, possibleDuplicate }) => <li key={entry.id}>
          <label className="bank-candidate"><input type="checkbox" checked={selected.has(entry.id)} disabled={busy} onChange={() => toggle(entry.id)} />
            <span><strong>{entry.description}</strong><br /><span className="muted">{entry.date} · {money(entry.amountCents)}{possibleDuplicate ? ` · ${t("Possible duplicate")}` : ""}</span></span>
          </label>
        </li>)}
      </ul>}
      <p>{t("Selected: {count} · {amount}", { count: number(chosen.length), amount: money(total) })}</p>
      <button className="primary" disabled={busy || !chosen.length || !!preview.errors.length} onClick={confirm}>{t(busy ? "Saving history…" : "Confirm import")}</button>
    </div>}
    {error && <p className="error" role="alert">{message(error)}</p>}
  </div></Sheet>;
}
