import { describe, expect, it } from "vitest";
import { validateEntry } from "../shared/model";
import { parseBankAmount, parseBankDate, previewBankImport, readBankCsv } from "./bankImport";

const header = "Buchungstag;Valuta;Buchungsart;Auftraggeber / Empfänger;Verwendungszweck;Betrag;Währung;Saldo;Buchungsreferenz\n";
const fixture = header
  + "02.01.2025;02.01.2025;Dauerauftrag;Musterwohnen Test GmbH;Miete 01/2025 inkl. Betriebskosten;-965,00;EUR;1.380,67;REF-1\n"
  + "05.01.2025;05.01.2025;SEPA-Lastschrift;Musterenergie Test GmbH;Strom Teilbetrag 01/2025;-74,20;EUR;1.306,47;REF-2\n"
  + "07.01.2025;07.01.2025;SEPA-Lastschrift;Testnetz Österreich;Internet Haushalt 01/2025;-34,90;EUR;1.271,57;REF-3\n"
  + "12.01.2025;12.01.2025;Eigenübertrag;Eigenes Testsparkonto;Umbuchung auf Sparkonto;-1.200,00;EUR;71,57;REF-4\n"
  + "15.01.2025;15.01.2025;Überweisung Eingang;Musterarbeitgeber Test GmbH;Gehalt 01/2025;+2.575,00;EUR;2.646,57;REF-5\n"
  + "20.01.2025;20.01.2025;Überweisung Eingang;Musterenergie Test GmbH;Gutschrift Strombonus;+30,00;EUR;2.676,57;REF-6\n";

describe("bank statement import", () => {
  it("parses Austrian amounts and dates", () => {
    expect(parseBankAmount("-1.234,56")).toBe(-123456);
    expect(parseBankAmount("+150,00")).toBe(15000);
    expect(parseBankAmount("12.5")).toBe(1250);
    expect(parseBankDate("05.01.2025")).toBe("2025-01-05");
    expect(() => parseBankDate("31.02.2025")).toThrow();
    expect(() => parseBankAmount("abc")).toThrow();
    expect(() => parseBankAmount("-12.34,56")).toThrow();
    expect(() => parseBankAmount("-1.2.3,45")).toThrow();
    expect(parseBankAmount("-1.234.567,89")).toBe(-123456789);
  });
  it("suggests only debits and preselects shared household costs", async () => {
    const result = await previewBankImport(fixture, "a", new Set());
    expect(result.errors).toEqual([]);
    expect(result.incoming).toBe(2);
    expect(result.candidates).toHaveLength(4);
    const byRef = (text: string) => result.candidates.find((c) => c.entry.description.includes(text))!;
    for (const text of ["Miete", "Strom", "Internet"]) expect(byRef(text).selected).toBe(true);
    expect(byRef("Umbuchung").selected).toBe(false);
    expect(byRef("Miete").entry).toMatchObject({ amountCents: 96500, paidBy: "a", shareA: 48250, balanceA: 48250, date: "2025-01-02" });
  });
  it("creates entries accepted by the shared model validator", async () => {
    const result = await previewBankImport(fixture, "b", new Set());
    for (const { entry } of result.candidates) expect(() => validateEntry(entry)).not.toThrow();
    expect(result.candidates[0].entry).toMatchObject({ paidBy: "b", shareA: 48250, balanceA: -48250 });
  });
  it("skips already imported rows and flags possible manual duplicates", async () => {
    const first = await previewBankImport(fixture, "a", new Set());
    const second = await previewBankImport(fixture, "a", new Set(first.candidates.map((c) => c.entry.id)));
    expect(second.candidates).toHaveLength(0);
    expect(second.duplicates).toBe(4);
    const manual = await previewBankImport(fixture, "a", new Set(), [{ date: "2025-01-02", amountCents: 96500 }]);
    const rent = manual.candidates.find((c) => c.entry.description.includes("Miete"))!;
    expect(rent.possibleDuplicate).toBe(true);
    expect(rent.selected).toBe(false);
  });
  it("keeps identical rows apart when their references differ", async () => {
    const row = "02.01.2025;02.01.2025;Kartenzahlung;Muster-Supermarkt;Lebensmittel;-10,00;EUR;1,00;";
    const text = `${header}${row}REF-A\n${row}REF-B\n${row}REF-B\n`;
    const result = await previewBankImport(text, "a", new Set());
    expect(new Set(result.candidates.map((c) => c.entry.id)).size).toBe(3);
  });
  it("rejects foreign currencies and unknown formats", async () => {
    const usd = fixture.replace("-74,20;EUR", "-74,20;USD");
    expect((await previewBankImport(usd, "a", new Set())).errors.length).toBe(1);
    expect(() => readBankCsv("a,b\n1,2\n")).toThrow("bank statement");
  });
  it("reads comma separated English exports with a BOM", async () => {
    const text = "\uFEFFDate,Description,Amount\n2025-01-02,Rent,-500.00\n";
    const result = await previewBankImport(text, "a", new Set());
    expect(result.errors).toEqual([]);
    expect(result.candidates[0].entry.amountCents).toBe(50000);
  });
  it("does not preselect English own-account transfers", async () => {
    const text = "Date,Description,Amount\n2025-01-02,Transfer to own account - rent reserve,-300.00\n2025-01-03,Rent,-500.00\n";
    const result = await previewBankImport(text, "a", new Set());
    const byText = (value: string) => result.candidates.find((c) => c.entry.description.includes(value))!;
    expect(byText("own account").selected).toBe(false);
    expect(byText("Rent").selected).toBe(true);
  });
  it("does not preselect bank fees in English or German", async () => {
    const text = "Date,Description,Amount\n2025-01-02,Bank fee for rent transfer,-5.00\n2025-01-03,Kontoführungsgebühr Miete,-6.00\n2025-01-04,Rent,-500.00\n";
    const result = await previewBankImport(text, "a", new Set());
    const selected = result.candidates.filter((c) => c.selected).map((c) => c.entry.description);
    expect(selected).toEqual(["Rent"]);
  });
  it("gives each member their own IDs for identical rows without references", async () => {
    const text = "Date,Description,Amount\n2025-01-03,Rent,-500.00\n";
    const a = await previewBankImport(text, "a", new Set());
    const b = await previewBankImport(text, "b", new Set());
    expect(a.candidates[0].entry.id).not.toBe(b.candidates[0].entry.id);
    const again = await previewBankImport(text, "a", new Set([a.candidates[0].entry.id]));
    expect(again.duplicates).toBe(1);
  });
});
