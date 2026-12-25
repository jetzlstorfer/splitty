import Papa from "papaparse";
import { calculateShareA, expenseBalance, parseMoney, validDate, type Entry, type Member } from "../shared/model";
import { categoryLabels, detectCategory, normalizeText, type Category } from "./categories";

export interface BankCandidate {
  entry: Entry;
  selected: boolean;
  possibleDuplicate: boolean;
}

export interface BankPreview {
  candidates: BankCandidate[];
  duplicates: number;
  incoming: number;
  errors: string[];
}

export interface ExistingEntry { date: string; amountCents: number }

const aliases = {
  date: ["Buchungstag", "Buchungsdatum", "Datum", "Valutadatum", "Booking date", "Date"],
  text: ["Verwendungszweck", "Buchungstext", "Beschreibung", "Zahlungsreferenz", "Description", "Details"],
  amount: ["Betrag", "Umsatz", "Amount"],
  currency: ["Währung", "Waehrung", "Currency"],
  payee: ["Auftraggeber / Empfänger", "Empfänger", "Zahlungsempfänger", "Empfaenger", "Name", "Payee", "Counterparty"],
  reference: ["Buchungsreferenz", "Referenz", "Reference", "Transaktions-ID"]
} as const;

// Categories that usually describe household costs two people share.
const sharedCategories = new Set<Category>(["home", "utilities", "internet", "groceries", "cleaning"]);
// Matched against normalizeText output, where umlauts lose their dots (ü → u).
const feeHints = /\b(bank fees?|spesen|entgelt\w*|\w*gebuhr\w*|kontofuhrung\w*|service charges?|account fees?)\b/i;
const privateHints = /\b(privat\w*|eigen\w*|sparkonto|umbuchung|own account|own accounts|savings?|transfer to (?:my|own)|internal transfer|between accounts)\b/i;

function pick(headers: string[], names: readonly string[]): string | undefined {
  return names.find((name) => headers.includes(name));
}

/** Parses "1.234,56", "-965,00", "+150,00" and "1234.56" into signed cents. */
export function parseBankAmount(value: string): number {
  const text = value.trim().replace(/\s/g, "").replace(/^\+/, "");
  let normalized = text;
  if (text.includes(",")) {
    if (!/^-?(?:\d+|\d{1,3}(?:\.\d{3})+),\d{1,2}$/.test(text)) throw new Error("Invalid amount.");
    normalized = text.replace(/\./g, "").replace(",", ".");
  }
  else if (/^-?\d{1,3}(?:\.\d{3})+$/.test(text)) normalized = text.replace(/\./g, "");
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(normalized)) throw new Error("Invalid amount.");
  return parseMoney(normalized, true);
}

export function parseBankDate(value: string): string {
  const text = value.trim();
  const german = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text);
  const iso = german ? `${german[3]}-${german[2].padStart(2, "0")}-${german[1].padStart(2, "0")}` : text;
  if (!validDate(iso)) throw new Error("Invalid date; expected DD.MM.YYYY or YYYY-MM-DD.");
  return iso;
}

export function readBankCsv(text: string): { rows: Record<string, string>[]; keys: Record<keyof typeof aliases, string | undefined> } {
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ""), {
    header: true, skipEmptyLines: "greedy", transformHeader: (h) => h.trim()
  });
  if (parsed.errors.length) throw new Error(`CSV could not be read: ${parsed.errors[0].message}`);
  const headers = parsed.meta.fields ?? [];
  const keys = {
    date: pick(headers, aliases.date), text: pick(headers, aliases.text), amount: pick(headers, aliases.amount),
    currency: pick(headers, aliases.currency), payee: pick(headers, aliases.payee), reference: pick(headers, aliases.reference)
  };
  if (!keys.date || !keys.text || !keys.amount) throw new Error("Expected a bank statement CSV with date, text and amount columns.");
  return { rows: parsed.data, keys };
}

async function hash(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Builds a preview of expenses from a bank statement. Only debits become suggestions; they are paid by the
 * account owner and split equally. Nothing is saved here, and incoming payments are never turned into expenses.
 */
export async function previewBankImport(
  text: string, payer: Member, existingIds: Set<string>, existingEntries: ExistingEntry[] = []
): Promise<BankPreview> {
  const { rows, keys } = readBankCsv(text);
  const preview: BankPreview = { candidates: [], duplicates: 0, incoming: 0, errors: [] };
  const occurrences = new Map<string, number>();
  const timestamp = new Date().toISOString();
  for (const [index, row] of rows.entries()) {
    try {
      if (keys.currency && row[keys.currency]?.trim() && row[keys.currency].trim() !== "EUR") {
        throw new Error("Only EUR is supported; no automatic currency conversion.");
      }
      const date = parseBankDate(row[keys.date!] ?? "");
      const signed = parseBankAmount(row[keys.amount!] ?? "");
      if (signed === 0) continue;
      if (signed > 0) { preview.incoming++; continue; }
      const amountCents = -signed;
      const purpose = (row[keys.text!] ?? "").trim();
      const payee = keys.payee ? (row[keys.payee] ?? "").trim() : "";
      const reference = keys.reference ? (row[keys.reference] ?? "").trim() : "";
      const description = (payee && purpose ? `${payee} – ${purpose}` : payee || purpose).slice(0, 500);
      if (!description) throw new Error("Missing or overly long description.");
      const category = detectCategory(`${payee} ${purpose}`);
      const canonical = JSON.stringify([payer, date, payee, purpose, amountCents, reference]);
      const occurrence = (occurrences.get(canonical) ?? 0) + 1;
      occurrences.set(canonical, occurrence);
      const importKey = `bank-${(await hash(canonical)).slice(0, 48)}-${occurrence}`;
      const id = `import-${importKey}`;
      if (existingIds.has(id)) { preview.duplicates++; continue; }
      const shareA = calculateShareA(amountCents, payer, "equal");
      const possibleDuplicate = existingEntries.some((entry) => entry.date === date && entry.amountCents === amountCents);
      preview.candidates.push({
        entry: {
          id, kind: "expense", description, date, category: categoryLabels[category],
          currency: "EUR", amountCents, paidBy: payer, shareA, balanceA: expenseBalance(amountCents, payer, shareA),
          splitType: "equal", categoryMode: "auto", importKey, revision: 0, updatedAt: timestamp, deleted: false
        },
        selected: sharedCategories.has(category) && !privateHints.test(normalizeText(`${payee} ${purpose}`)) && !feeHints.test(normalizeText(`${payee} ${purpose}`)) && !possibleDuplicate,
        possibleDuplicate
      });
    } catch (error) {
      preview.errors.push(`Row ${index + 2}: ${error instanceof Error ? error.message : "Invalid row."}`);
    }
  }
  if (!rows.length) preview.errors.push("This export has no entries.");
  return preview;
}
