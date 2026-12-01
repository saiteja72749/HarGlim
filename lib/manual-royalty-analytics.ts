import { formatManualRoyalty, type ManualRoyaltyStatement } from "@/lib/manual-royalties";

type Totals = { units: number; royaltyByCurrency: Map<string, number> };

function addRoyalty(totals: Totals, units: number, amount: number, currency: string) {
  totals.units += units;
  const previous = totals.royaltyByCurrency.get(currency) ?? 0;
  totals.royaltyByCurrency.set(currency, previous + Math.round(amount * 100));
}

export function summarizeManualRoyalties(statements: ManualRoyaltyStatement[]) {
  const totals: Totals = { units: 0, royaltyByCurrency: new Map() };
  for (const statement of statements) {
    addRoyalty(totals, statement.totalUnits, statement.totalRoyalty, statement.currency);
  }
  return totals;
}

export function formatManualRoyaltyTotals(totals: Totals | undefined) {
  if (!totals) return "Unavailable";
  return Array.from(totals.royaltyByCurrency, ([currency, cents]) => formatManualRoyalty(cents / 100, currency)).join(" / ") || formatManualRoyalty(0, "INR");
}

export function recordedManualRoyalties(statements: ManualRoyaltyStatement[]) {
  return statements.filter(({ status }) => status === "RECORDED")
    .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
}

export function manualRoyaltyDateRange(days: number, now = new Date()) {
  const start = new Date(now);
  start.setUTCDate(start.getUTCDate() - days + 1);
  return { from: start.toISOString().slice(0, 10), to: now.toISOString().slice(0, 10) };
}

export function manualRoyaltiesInRange(statements: ManualRoyaltyStatement[], { from, to }: { from: string; to: string }) {
  return statements.filter(({ createdAt }) => {
    const day = manualRoyaltyDay(createdAt);
    return day !== null && day >= from && day <= to;
  });
}

export function manualRoyaltyDay(value: string) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString().slice(0, 10) : null;
}

export function manualRoyaltyTrend(statements: ManualRoyaltyStatement[]) {
  const byDay = new Map<string, Totals>();
  for (const statement of statements) {
    const day = manualRoyaltyDay(statement.createdAt);
    if (!day) continue;
    const totals = byDay.get(day) ?? { units: 0, royaltyByCurrency: new Map() };
    addRoyalty(totals, statement.totalUnits, statement.totalRoyalty, statement.currency);
    byDay.set(day, totals);
  }
  return Array.from(byDay, ([day, totals]) => ({ day, ...totals }));
}

export function manualRoyaltiesByBook(statements: ManualRoyaltyStatement[]) {
  const books = new Map<string, Totals & { title: string }>();
  for (const statement of statements) {
    for (const item of statement.items) {
      const key = item.bookId ? `id:${item.bookId}` : `title:${item.bookTitle}`;
      const totals = books.get(key) ?? { title: item.bookTitle, units: 0, royaltyByCurrency: new Map() };
      addRoyalty(totals, item.unitsSold, item.totalRoyalty, statement.currency);
      books.set(key, totals);
    }
  }
  return Array.from(books, ([key, book]) => ({ key, ...book })).sort((a, b) => a.title.localeCompare(b.title));
}
