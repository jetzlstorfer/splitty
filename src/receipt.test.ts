import { describe, expect, it } from "vitest";
import { extractReceipt, type OcrLine } from "./receipt";
import { extractPaddleReceipt } from "./receiptLayout";

const scan = (text: string, confidence = 95) => extractReceipt(text, confidence);

describe("local receipt extraction", () => {
  it("extracts a German receipt without confusing tax, subtotal or cash with the total", () => {
    expect(scan("HOFER\n19.10.2026\nZwischensumme 30,00\nMWST 2,26\nSUMME EUR 24,90\nBAR 50,00\nRUECKGELD 25,10")).toMatchObject({
      merchant: "HOFER", date: "2026-10-19", amountCents: 2490, currency: "EUR", warnings: []
    });
  });

  it.each([
    ["Grand total EUR 1,234.56", 123456],
    ["Gesamtbetrag EUR 1.234,56", 123456],
    ["Zu zahlen 1 234,56 EUR", 123456],
    ["SUMME\nEUR 24,90", 2490],
    ["TOTAL EUR 24.90\nTOTAL EUR 24.90", 2490],
    ["Rechnungsbetrag 42.00", 4200],
    ["Betrag EUR 18,25", 1825],
    ["TOTALE EURO 32,10", 3210],
    ["SUMME EUR 15. 75", 1575]
  ])("recognizes totals and thousands separators: %s", (text, amountCents) => {
    expect(scan(text).amountCents).toBe(amountCents);
  });

  it.each([
    "SUBTOTAL 12.00\nTAX 2.00\nCASH 20.00",
    "Total savings EUR 4.00\nTotal tax EUR 1.00",
    "TOTAL EUR 10.00\nTOTAL EUR 12.00",
    "TOTAL EUR 10.00 12.00",
    "TOTAL\nCASH EUR 50.00",
    "TOTAL EUR -10.00",
    "TOTAL EUR - 10.00",
    "TOTAL - EUR 10.00",
    "TOTAL EUR 10.00-",
    "TOTAL EUR (10.00)",
    "TOTAL EUR -10.00\nTOTAL EUR 12.00",
    "TOTAL EUR 0.00\nTOTAL EUR 12.00",
    "TOTAL EUR 0.00",
    "TOTAL EUR 1000000001.00",
    "Milk 2,00\nBread 3,00",
    "TOTAL 19.10.2026",
    "TOTALE IVA 8,32",
    "MwSt-Betrag 4,00",
    "BAR 10,00\nRÜCKGELD 12,00",
    "SÜSSE SAHNE EUR 1,29\nBUTTER 2,49",
    "SOAP 6.10\nSUMNE 6.10"
  ])("leaves ambiguous, non-expense or unlabeled amounts empty: %s", (text) => {
    const draft = scan(text);
    expect(draft.amountCents).toBeUndefined();
    expect(draft.warnings).toContain("total");
  });

  it.each([
    ["19.10.2026", "2026-10-19"],
    ["1.2.26", "2026-02-01"],
    ["2024-02-29", "2024-02-29"],
    ["19/10/2026", "2026-10-19"],
    ["19.10.2026\n19.10.2026", "2026-10-19"],
    ["07-02-24 09:16", "2024-02-07"],
    ["Datum: 17.03.2024\nZeit 17.03.14:23 Uhr", "2024-03-17"],
    ["Tel. 12-34-56\n19.10.2026", "2026-10-19"]
  ])("extracts unambiguous calendar dates: %s", (text, date) => {
    expect(scan(text).date).toBe(date);
  });

  it.each(["31.02.2026", "29.02.2025", "19.13.2026", "03/04/2026", "10/19/2026", "19.10.2026\n20.10.2026", "2026-10-00", ""])(
    "does not guess ambiguous or invalid dates: %s", (text) => {
      expect(scan(text).date).toBeUndefined();
      expect(scan(text).warnings).toContain("date");
    }
  );

  it.each([
    ["Example Cafe\nTOTALE EURO ii,\nCONTANTE 32,10\nRESTO 0,00", 3210],
    ["Example Shop\nBAR EUR 20,00\nRÜCKGELD EUR 4,25", 1575],
    ["Example Shop\nSOAP 12,00\nSusse EUR 15. 75", 1575],
    ["Example Shop\nSOAP 12,00\nSUse EUR 15.75", 1575],
    ["Preise in EUR\nSOAP 6.10\nSUMNE 6.10", 610]
  ])("falls back to cash minus change or a garbled sum label when the total is unreadable: %s", (text, amountCents) => {
    expect(scan(text).amountCents).toBe(amountCents);
  });

  it("skips generic headers and addresses when suggesting a merchant", () => {
    expect(scan("Willkommen\nKassenbon\nHauptstr. 12\nBILLA PLUS\n19.10.2026").merchant).toBe("BILLA PLUS");
    expect(scan("19.10.2026\nEUR 24,90\nTOTAL 24,90").merchant).toBeUndefined();
    expect(scan("Kundenbeleg\nMusterhandel Gesellschaft m.b.H.\n19.10.2026").merchant).toBe("Musterhandel");
    expect(scan("Beispielmarkt AG").merchant).toBe("Beispielmarkt");
  });

  it.each(["USD", "CHF", "GBP", "PLN", "$", "¥"])("flags a non-EUR currency: %s", (currency) => {
    const draft = scan(`MARKET\nTOTAL ${currency} 24.90`);
    expect(draft.currency).toBe(currency);
    expect(draft.amountCents).toBe(2490);
    expect(draft.warnings).toContain("foreign");
  });

  it("does not treat an S misread as $ on a single item line as dollars", () => {
    const draft = scan("MARKET\nNotebook $ 3.00\nRechnungsbetrag 12.00");
    expect(draft).toMatchObject({ currency: undefined, amountCents: 1200 });
    expect(draft.warnings).toContain("currency");
    expect(scan("DINER\nCoffee $ 3.00\nPie $ 5.00\nTOTAL 8.00").currency).toBe("$");
    expect(scan("DINER\nCoffee $ 3.00\nTOTAL EUR 8.00").warnings).toContain("foreign");
  });

  it("does not treat mixed currencies or missing currency as EUR", () => {
    expect(scan("TOTAL EUR 24.90\nUSD 26.50").warnings).toContain("foreign");
    const draft = scan("TOTAL 24.90");
    expect(draft.currency).toBeUndefined();
    expect(draft.warnings).toContain("currency");
  });

  it("recognizes a currency joined to a total label without assuming EUR", () => {
    expect(scan("SUMMEEUR 24,90")).toMatchObject({ amountCents: 2490, currency: "EUR" });
    expect(scan("TOTALUSD24.90")).toMatchObject({ amountCents: 2490, currency: "USD", warnings: expect.arrayContaining(["foreign"]) });
    expect(scan("TOTAL24.90")).toMatchObject({ amountCents: 2490, currency: undefined });
    expect(scan("SUBTOTALUSD24.90").amountCents).toBeUndefined();
  });

  it("reads a zero inside a label word as a letter O, such as slashed-zero monospace type", () => {
    expect(scan("MARKET\n19.10.2026\nT0TAL 24.90")).toMatchObject({ amountCents: 2490, currency: undefined });
  });

  it("withholds all field suggestions when OCR confidence is low", () => {
    for (const confidence of [0, 69, Number.NaN]) {
      const draft = scan("HOFER\n19.10.2026\nSUMME EUR 24,90", confidence);
      expect(draft.merchant).toBeUndefined();
      expect(draft.date).toBeUndefined();
      expect(draft.amountCents).toBeUndefined();
      expect(draft.warnings).toContain("confidence");
    }
  });
});

describe("per-line OCR confidence", () => {
  const line = (...words: [string, number][]): OcrLine => words.map(([text, confidence]) => ({ text, confidence }));
  const clear = (text: string) => line(...text.split(" ").map((word): [string, number] => [word, 95]));

  it("uses confidently read lines even when background noise lowers the page confidence", () => {
    const lines = [line(["~~", 10], ["#&", 5]), clear("HOFER"), clear("19.10.2026"), line(["SUMME", 30], ["EUR", 45], ["99,99", 20]),
      clear("SUMME EUR 24,90"), line(["Wwm", 12], ["iil", 8])];
    expect(extractReceipt("OCR text", 41, lines)).toMatchObject({
      merchant: "HOFER", date: "2026-10-19", amountCents: 2490, currency: "EUR", warnings: []
    });
  });

  it("withholds all fields when no line was read confidently", () => {
    const draft = extractReceipt("OCR text", 90, [line(["HOFER", 55]), line(["SUMME", 60], ["24,90", 60])]);
    expect(draft.merchant).toBeUndefined();
    expect(draft.amountCents).toBeUndefined();
    expect(draft.warnings).toContain("confidence");
  });

  it("trims stray edge symbols and very uncertain edge words but keeps minus signs", () => {
    expect(extractReceipt("", 80, [line(["|", 80], ["Example", 75], ["Cafe‘", 37])]).merchant).toBe("Example");
    expect(extractReceipt("", 95, [line(["TOTAL", 95], ["EUR", 95], ["10.00", 95], ["-", 30])]).amountCents).toBeUndefined();
    expect(extractReceipt("", 95, [line(["Rechnungsbetrag EUR", 99], ["6.50", 20])]).amountCents).toBeUndefined();
  });

  it("reconstructs Paddle's separate label and amount boxes in reading order", () => {
    const box = (text: string, x: number, y: number) => ({
      text, score: 0.96, poly: [[x, y], [x + 20, y], [x + 20, y + 10], [x, y + 10]] as [number, number][]
    });
    const result = extractPaddleReceipt([box("24,90", 100, 19), box("EUR", 50, 20), box("SUMME", 0, 21),
      box("Example Market", 0, 0), box("3,00", 100, 35), box("MwSt", 0, 34)]);
    expect(result).toMatchObject({ text: "Example Market\nSUMME EUR 24,90\nMwSt 3,00", merchant: "Example Market", amountCents: 2490 });
    expect(extractPaddleReceipt([]).warnings).toContain("confidence");
  });
});
