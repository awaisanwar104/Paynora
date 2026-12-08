import { describe, expect, it } from "vitest";
import { detectDateFormat, fingerprints, guessMapping, parseBankDate, parseCsv, parseOfx, parseStatementAmount, rowsFromCsv } from "@/lib/banking/parse";
import { keywordDetailType, payeeKey, payeeName, ruleMatches } from "@/lib/banking/categorize";

describe("CSV", () => {
  it("splits quoted cells, escaped quotes, CRLF and semicolons", () => {
    expect(parseCsv('a,"b, c","say ""hi"""\r\n1,2,3\r\n')).toEqual([["a", "b, c", 'say "hi"'], ["1", "2", "3"]]);
    expect(parseCsv("﻿Date;Amount\n2026-01-02;-5,00")).toEqual([["Date", "Amount"], ["2026-01-02", "-5,00"]]);
  });

  it("maps a single amount column", () => {
    const t = parseCsv("Date,Description,Amount,Balance\n11/03/2026,STARBUCKS #123,-4.50,995.50\n11/14/2026,Client deposit,1200.00,2195.50");
    const m = guessMapping(t);
    expect([m.hasHeader, m.date, m.description, m.amount, m.dateFormat]).toEqual([true, 0, 1, 2, "mdy"]);
    const { rows, errors } = rowsFromCsv(t, m);
    expect(errors).toEqual([]);
    expect(rows).toEqual([
      { date: "2026-11-03", description: "STARBUCKS #123", amount: -450n },
      { date: "2026-11-14", description: "Client deposit", amount: 120000n },
    ]);
  });

  it("maps separate money-out and money-in columns, and day-first dates", () => {
    const t = parseCsv("Posting Date,Details,Withdrawals,Deposits\n25/11/2026,Rent,\"2,000.00\",\n26/11/2026,Refund,,15.00");
    const m = guessMapping(t);
    expect(m.dateFormat).toBe("dmy");
    expect([m.debit, m.credit, m.amount]).toEqual([2, 3, -1]);
    expect(rowsFromCsv(t, m).rows.map((r) => [r.date, r.amount])).toEqual([["2026-11-25", -200000n], ["2026-11-26", 1500n]]);
  });

  it("reports bad rows and skips blank amounts", () => {
    const t = parseCsv("Date,Description,Amount\nnot a date,X,1\n2026-01-05,Opening balance,\n2026-01-06,Y,abc");
    const { rows, errors } = rowsFromCsv(t, guessMapping(t));
    expect(rows).toEqual([]);
    expect(errors).toHaveLength(2);
  });

  it("works without a header row", () => {
    const t = parseCsv("2026-02-01,-19.99,Netflix\n2026-02-02,50,Cash");
    const m = guessMapping(t);
    expect(m.hasHeader).toBe(false);
    expect(rowsFromCsv(t, m).rows[0]).toEqual({ date: "2026-02-01", description: "Netflix", amount: -1999n });
  });
});

describe("dates and amounts", () => {
  it("reads dates in the given order and refuses impossible ones", () => {
    expect(parseBankDate("2026-02-28", "ymd")).toBe("2026-02-28");
    expect(parseBankDate("02/03/26", "mdy")).toBe("2026-02-03");
    expect(parseBankDate("02/03/26", "dmy")).toBe("2026-03-02");
    expect(parseBankDate("2026-02-30", "ymd")).toBeNull();
    expect(parseBankDate("20261105", "ymd")).toBe("2026-11-05");
    expect(detectDateFormat(["01/02/2026", "13/02/2026"])).toBe("dmy");
  });

  it("reads the ways banks write amounts", () => {
    expect(parseStatementAmount("1,234.56")).toBe(123456n);
    expect(parseStatementAmount("(12.00)")).toBe(-1200n);
    expect(parseStatementAmount("$-5")).toBe(-500n);
    expect(parseStatementAmount("12.00 DR")).toBe(-1200n);
    expect(parseStatementAmount("1.234,56")).toBe(123456n);
    expect(parseStatementAmount("7.5-")).toBe(-750n);
    expect(parseStatementAmount("")).toBeNull();
    expect(() => parseStatementAmount("twelve")).toThrow();
    expect(() => parseStatementAmount("1.005")).toThrow(/decimals/);
  });
});

describe("OFX", () => {
  it("reads SGML statements", () => {
    const ofx = `OFXHEADER:100\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261102120000[-5:EST]<TRNAMT>-42.10<FITID>A1<NAME>SHELL OIL<MEMO>FUEL
</STMTTRN><STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261103<TRNAMT>500.00<FITID>A2<NAME>ACME &amp; SONS</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
    const { rows, errors } = parseOfx(ofx);
    expect(errors).toEqual([]);
    expect(rows).toEqual([
      { date: "2026-11-02", description: "SHELL OIL FUEL", amount: -4210n, fitId: "A1" },
      { date: "2026-11-03", description: "ACME & SONS", amount: 50000n, fitId: "A2" },
    ]);
  });
});

describe("duplicates", () => {
  it("numbers identical lines so both are kept, and is stable across files", () => {
    const r = { date: "2026-11-02", description: "Coffee", amount: -300n };
    const a = fingerprints([r, r]);
    expect(a[0]).not.toBe(a[1]);
    expect(fingerprints([r, r, { ...r, amount: -1n }]).slice(0, 2)).toEqual(a);
    expect(fingerprints([{ ...r, fitId: "X" }])[0]).toBe("fit:X");
  });
});

describe("categorizing", () => {
  it("finds the payee under bank noise", () => {
    expect(payeeKey("POS DEBIT 0412 STARBUCKS #1234 SEATTLE WA")).toBe("starbucks");
    expect(payeeKey("POS DEBIT starbucks #99 portland")).toBe("starbucks");
    expect(payeeKey("BP OIL 123")).toBe("oil");
    expect(payeeKey("ABC CO SUPPLIES")).toBe("abc supplies");
    expect(payeeName("ACH DEBIT GITHUB INC")).toBe("Github");
  });
  it("knows common merchants", () => {
    expect(keywordDetailType("AWS EMEA aws.amazon.com")).toBe("Software");
    expect(keywordDetailType("UBER *TRIP")).toBe("Travel");
    expect(keywordDetailType("Monthly service charge")).toBe("Bank charges");
    expect(keywordDetailType("Grandma's bakery")).toBeNull();
  });
  it("matches rules by text, direction, amount and account", () => {
    const rule = { id: "r", bankAccountId: null, direction: "OUT" as const, contains: "github", amountMin: 100n, amountMax: 10000n, isActive: true };
    const t = { accountId: "b", description: "GITHUB INC", amount: -2100n };
    expect(ruleMatches(rule, t)).toBe(true);
    expect(ruleMatches(rule, { ...t, amount: 2100n })).toBe(false);
    expect(ruleMatches(rule, { ...t, amount: -20000n })).toBe(false);
    expect(ruleMatches({ ...rule, bankAccountId: "other" }, t)).toBe(false);
    expect(ruleMatches({ ...rule, isActive: false }, t)).toBe(false);
  });
});
