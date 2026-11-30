import { MAX_CENTS } from "../shared/model";

export type ReceiptWarning = "confidence" | "merchant" | "date" | "total" | "currency" | "foreign";
export interface ReceiptDraft {
  merchant?: string;
  date?: string;
  amountCents?: number;
  currency?: string;
  warnings: ReceiptWarning[];
  text: string;
}
/** One OCR text line as recognized words with their confidence (0-100). */
export type OcrLine = { text: string; confidence: number }[];

const MIN_CONFIDENCE = 70;
const MIN_EDGE_WORD_CONFIDENCE = 40;
const currencyCodes = "EUR|USD|GBP|CHF|CAD|AUD|NZD|JPY|CNY|RMB|PLN|CZK|HUF|DKK|SEK|NOK|RON|TRY|INR|RUB|UAH|BRL|MXN|ZAR";
const currencyPattern = new RegExp(`\\b(${currencyCodes})\\b`, "gi");
const joinedTotal = new RegExp(`\\b(summe|total|betrag)\\s*(${currencyCodes})?(?=\\s*[-+−(]?\\d)`, "gi");
// Slashed-zero fonts make "TOTAL" read as "T0TAL": a zero inside an otherwise alphabetic word is an "O".
const zeroForO = /\b(?=\p{L}*0)[\p{L}0]*\p{L}[\p{L}0]*\b/gu;
const totalLabel = /\b(?:gesamt(?:betrag|summe)?|summe|endbetrag|rechnungsbetrag|betrag|total(?:\s+(?:amount|due))?|totale|importo|amount\s+due|zu\s+zahlen|zahlbetrag|brutto)\b/i;
const nonTotalLabel = /\b(?:zwischensumme|sub\s*total|netto|net\s+total|mwst|ust|vat|tax|steuer|iva|imponibile|ersparnis|saved|savings|rabatt|nachlass|sconto|discount|gutschein\w*|rückgeld|rueckgeld|wechselgeld|change|resto|cash|contante|gegeben|tendered|trinkgeld|tip)\b/i;
const paidLabel = /\b(?:bar|bargeld|cash|contante|contanti|gegeben|tendered)\b/i;
const changeLabel = /\b(?:rückgeld|rueckgeld|wechselgeld|change|resto)\b/i;
// Double-height "SUMME" is often misread, e.g. as "SUNME", "Susse" or "Suse".
const garbledSum = /\bs[uü](?:[mnhs]|rn){1,2}e\b/i;
const moneyPattern = /(?<![\d.,])(?:[-+−]\s*|\(\s*)?(?:\d{1,3}(?:[., '\u00a0]\d{3})+|\d+)[.,]\d{2}(?:\s*[-−]|\))?(?![\d.,])/g;
// Paper edges, folds and shadows produce stray symbols around otherwise clean lines.
const meaningfulWord = /[\p{L}\p{N}€$£¥()\-−]/u;
const legalForm = /[\s,]+(?:gesellschaft\s+)?(?:m\.?\s?b\.?\s?h\.?|gmbh(?:\s*&\s*co\.?\s*kg)?|ag|kg|og|s\.?\s?r\.?\s?l\.?|s\.?\s?p\.?\s?a\.?|ltd\.?|inc\.?|llc)$/i;

function amounts(line: string): number[] {
  // OCR often reads a decimal separator as a word break, e.g. "30. 66".
  const joined = line.replace(/\bEUR\b|€/gi, "").replace(/(\d[.,])\s+(\d{2})(?![\d.,])/g, "$1$2");
  return [...joined.matchAll(moneyPattern)].map(([value]) => {
    const negative = /^[-−(]|[-−)]$/.test(value);
    return Number(value.replace(/\D/g, "")) * (negative ? -1 : 1);
  });
}

function receiptDate(text: string): string | undefined {
  const candidates = new Set<string>();
  let ambiguous = false;
  // A following ":" digit is a time, not the year of a date.
  for (const match of text.matchAll(/\b(?:(\d{4})-(\d{2})-(\d{2})|(\d{1,2})([./-])(\d{1,2})\5(\d{2}|\d{4}))\b(?!:\d)/g)) {
    const year = Number(match[1] ?? (match[7].length === 2 ? `20${match[7]}` : match[7]));
    const month = Number(match[2] ?? match[6]);
    const day = Number(match[3] ?? match[4]);
    if (match[5] === "/" && day <= 12 && month <= 12 && day !== month) ambiguous = true;
    const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    if (year >= 2000 && year <= 2099 && month >= 1 && month <= 12 && day >= 1 && day <= 31
      && new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10) === date) candidates.add(date);
    // Hyphenated digit groups are often phone or reference numbers rather than misread dates.
    else if (match[5] !== "-") ambiguous = true;
  }
  return !ambiguous && candidates.size === 1 ? [...candidates][0] : undefined;
}

type ReadableLine = { text: string; reliable: boolean };

function readableLines(text: string, confidence: number, ocrLines?: OcrLine[]): ReadableLine[] {
  if (!ocrLines) {
    return text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
      .map((line) => ({ text: line, reliable: Number.isFinite(confidence) && confidence >= MIN_CONFIDENCE }));
  }
  const noise = (word: OcrLine[number]) => !meaningfulWord.test(word.text)
    || (word.confidence < MIN_EDGE_WORD_CONFIDENCE && !/[0-9€$£¥()\-−]/.test(word.text));
  return ocrLines.flatMap((words) => {
    let start = 0, end = words.length;
    while (start < end && noise(words[start])) start++;
    while (end > start && noise(words[end - 1])) end--;
    const kept = words.slice(start, end).filter((word) => word.text.trim());
    const characters = kept.reduce((sum, word) => sum + word.text.length, 0);
    if (!characters) return [];
    const lineConfidence = kept.reduce((sum, word) => sum + word.confidence * word.text.length, 0) / characters;
    return [{
      text: kept.map((word) => word.text.trim()).join(" "),
      reliable: Number.isFinite(confidence) && lineConfidence >= MIN_CONFIDENCE
        && !kept.some((word) => word.confidence < MIN_EDGE_WORD_CONFIDENCE && /\d/.test(word.text))
    }];
  });
}

function receiptCurrency(lines: string[]): string | undefined {
  const text = lines.join("\n");
  const currencies = new Set<string>();
  for (const match of text.matchAll(currencyPattern)) {
    currencies.add(match[1].toUpperCase());
  }
  if (/€|\bEUROS?\b/i.test(text)) currencies.add("EUR");
  // OCR often reads "S" as "$", so a single "$" on an item line is not evidence of dollars.
  const dollarLines = lines.filter((line) => line.includes("$"));
  if ((dollarLines.length > 1 || dollarLines.some((line) => totalLabel.test(line)) || (dollarLines.length > 0 && currencies.has("EUR")))
    && ![...currencies].some((code) => ["USD", "CAD", "AUD", "NZD", "MXN"].includes(code))) currencies.add("$");
  if (/£/.test(text)) currencies.add("GBP");
  if (/[¥￥]/.test(text) && !currencies.has("JPY") && !currencies.has("CNY")) currencies.add("¥");
  return currencies.size ? [...currencies].join(" / ") : undefined;
}

function merchantName(line: string): string | undefined {
  const name = line.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.)]+$/gu, "");
  const short = name.replace(legalForm, "");
  const candidate = (short.match(/\p{L}/gu)?.length ?? 0) >= 3 ? short : name;
  return candidate.length >= 3 && candidate.length <= 100 && (candidate.match(/\p{L}/gu)?.length ?? 0) >= 3
    && !/\d{2}|[€$£¥]|https?:|www\.|@/i.test(candidate)
    && !/\b(?:receipt|invoice|rechnung|kassenbon|\p{L}*beleg|kundenkopie|quittung|scontrino|ricevuta|fattura|datum|date|tel|telefon|uid|ust|mwst|vat|welcome|willkommen|danke|thank|vielen|strasse|straße|street|road)\b|str\./iu.test(candidate)
    && !totalLabel.test(candidate) && !nonTotalLabel.test(candidate) ? candidate : undefined;
}

function unique(values: number[]): number | undefined {
  const distinct = new Set(values);
  return distinct.size === 1 ? values[0] : undefined;
}

function receiptTotal(lines: ReadableLine[], euro: boolean): number | undefined {
  const labelled: number[] = [];
  for (let index = 0; index < lines.length; index++) {
    const { text: line, reliable } = lines[index];
    if (!reliable || !totalLabel.test(line) || nonTotalLabel.test(line)) continue;
    let values = amounts(line);
    const next = lines[index + 1];
    if (!values.length && next?.reliable && /^(?:(?:EUR|€)\s*)?[-+\d., '\u00a0]+(?:\s*(?:EUR|€))?$/i.test(next.text)) {
      values = amounts(next.text);
    }
    labelled.push(...values);
  }
  if (labelled.length) return unique(labelled);

  const trusted = lines.filter((line) => line.reliable).map((line) => line.text);
  const single = (candidates: string[]) => candidates.map(amounts).filter((values) => values.length === 1).map(([value]) => value);
  const fallbacks: number[] = [];
  // A garbled sum label only counts on a EUR receipt and as the receipt's largest amount.
  const sum = euro ? unique(single(trusted.filter((line) => garbledSum.test(line) && !nonTotalLabel.test(line)))) : undefined;
  const others = trusted.filter((line) => !garbledSum.test(line) && !paidLabel.test(line) && !nonTotalLabel.test(line)).flatMap(amounts);
  if (sum !== undefined && sum > 0 && others.every((value) => value <= sum)) fallbacks.push(sum);
  const paid = unique(single(trusted.filter((line) => paidLabel.test(line) && !changeLabel.test(line))));
  const change = unique(single(trusted.filter((line) => changeLabel.test(line) && !paidLabel.test(line))));
  if (paid !== undefined && change !== undefined && change >= 0 && change < paid) fallbacks.push(paid - change);
  return unique(fallbacks);
}

/**
 * Suggests expense fields from OCR output. With per-line results, only lines read
 * confidently are used, so background noise elsewhere in the photo cannot block or corrupt them.
 */
export function extractReceipt(text: string, confidence: number, ocrLines?: OcrLine[]): ReceiptDraft {
  // Detection can fuse "SUMMEEUR" or "TOTAL24.90" into one box. Keep the original text for review.
  const all = readableLines(text, confidence, ocrLines).map((line) => ({
    ...line, text: line.text.replace(zeroForO, (word) => word.replaceAll("0", "O")).replace(joinedTotal, "$1 $2 ")
  }));
  const reliable = all.filter((line) => line.reliable).map((line) => line.text);
  const currency = receiptCurrency(reliable);
  const warnings: ReceiptWarning[] = [];
  if (!currency) warnings.push("currency");
  else if (currency !== "EUR") warnings.push("foreign");

  const unreadable = all.length ? !reliable.length : !(confidence >= MIN_CONFIDENCE);
  if (unreadable) return { text, currency, warnings: ["confidence", ...warnings] };

  const total = receiptTotal(all, currency === "EUR");
  const amountCents = total !== undefined && Number.isSafeInteger(total) && total > 0 && total <= MAX_CENTS ? total : undefined;
  const date = receiptDate(reliable.join("\n"));
  const merchant = reliable.slice(0, 5).map(merchantName).find(Boolean);
  if (!merchant) warnings.push("merchant");
  if (!date) warnings.push("date");
  if (!amountCents) warnings.push("total");
  return { merchant, date, amountCents, currency, warnings, text };
}
