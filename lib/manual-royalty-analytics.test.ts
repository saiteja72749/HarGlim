import { expect, it } from "vitest";
import { normalizeStatement } from "./manual-royalties";
import { formatManualRoyaltyTotals, manualRoyaltyDateRange, manualRoyaltiesByBook, manualRoyaltiesInRange, manualRoyaltyTrend, recordedManualRoyalties, summarizeManualRoyalties } from "./manual-royalty-analytics";

function statement(id: string, status: string, createdAt: string, totalRoyalty: number, currency = "INR") {
  return normalizeStatement({
    _id: id, author: { _id: "author" }, status, createdAt, currency, totalUnits: 1, totalRoyalty,
    items: [{ book: "book", bookTitle: "Example Book", unitsSold: 1, royaltyPerBook: totalRoyalty, totalRoyalty }],
  });
}

it("uses recorded statement totals and groups the matching books and UTC dates", () => {
  const entries = recordedManualRoyalties([
    statement("earlier", "RECORDED", "2026-11-29T23:59:59Z", 17),
    statement("first", "RECORDED", "2026-11-30T00:00:00Z", 0.1),
    statement("second", "RECORDED", "2026-11-30T23:59:59Z", 0.2),
    statement("voided", "VOID", "2026-11-30T14:00:00Z", 125),
    statement("different-currency", "RECORDED", "2026-12-01T00:00:00Z", 5, "USD"),
  ]);
  const range = manualRoyaltyDateRange(2, new Date("2026-12-01T12:00:00Z"));
  const filtered = manualRoyaltiesInRange(entries, range);
  const totals = summarizeManualRoyalties(filtered);

  expect(filtered.map(({ id }) => id)).toEqual(["different-currency", "second", "first"]);
  expect(totals.units).toBe(3);
  expect(totals.royaltyByCurrency).toEqual(new Map([["USD", 500], ["INR", 30]]));
  expect(manualRoyaltiesByBook(filtered)).toEqual([{ key: "id:book", title: "Example Book", ...totals }]);
  expect(manualRoyaltyTrend(filtered).map(({ day, units }) => [day, units])).toEqual([["2026-12-01", 1], ["2026-11-30", 2]]);
  expect(formatManualRoyaltyTotals(summarizeManualRoyalties([]))).toBe("₹0.00");
  expect(formatManualRoyaltyTotals(undefined)).toBe("Unavailable");
});
