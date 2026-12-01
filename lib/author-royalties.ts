import type { RoyaltyLine } from "@/types/royalty-api";
import { record } from "@/lib/api-error";
import api from "@/lib/api";
import { parseCollectionPage } from "@/lib/catalog-data";

/**
 * GET /authors/me/royalties →
 *   { data: { balance, accruedKnown, accruedTotal, currency, dataStatus, unresolvedLegacySales,
 *             history: [{ orderNumber, bookId, bookTitle, quantity, unitPrice, grossBookRevenue,
 *                         royaltyPercentageSnapshot, royaltyPerCopy, royaltyPerCopySnapshot,
 *                         royaltyAmount, royaltyStatus, status, ... }],
 *             pagination: { total, page, pages, limit } } }
 *
 * Totals and amounts are the server's; old sales use their snapshots and are never recalculated
 * from a book's current values.
 */

export type RoyaltyHistory = {
  entries: RoyaltyLine[];
  /** Lifetime known royalty from the server, independent of how many lines are loaded. */
  totalRoyalty: number | null;
  /** Number of sale lines on the server. */
  totalLines: number;
  pages: number;
  currency: string;
};

const firstNumber = (...values: unknown[]): number | null => {
  for (const v of values) {
    if (v === null || v === undefined || v === "") continue;
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
};

export function parseRoyaltyResponse(payload: unknown): RoyaltyHistory {
  const wrapper = record(payload);
  const data = record(wrapper.data ?? payload);
  const list = [data.history, data.earnings, data.items, data.royalties, data.lines, wrapper.data, payload].find(Array.isArray);
  if (!list) throw new Error('The backend did not return a sales royalty ledger.');
  const pagination = record(data.pagination ?? wrapper.pagination);
  return {
    entries: list as RoyaltyLine[],
    totalRoyalty: firstNumber(data.accruedKnown, data.accruedTotal, data.balance, data.totalEarned, data.totalRoyalty),
    totalLines: firstNumber(pagination.total) ?? list.length,
    pages: firstNumber(pagination.pages) ?? 1,
    currency: typeof data.currency === 'string' ? data.currency : 'INR',
  };
}

export async function fetchRoyaltyPage(page: number, signal: AbortSignal) {
  const { data } = await api.get('/authors/me/royalties', { params: { page, limit: 20 }, cache: 'no-store', signal });
  return parseRoyaltyResponse(data);
}

export async function fetchAuthorLedgerRows<T>(collection: "royalty-settlements" | "manual-royalties", listKey: "settlements" | "statements", signal?: AbortSignal) {
  const list: T[] = [];
  let total: number | null = null;
  for (let page = 1; page <= 1000; page++) {
    const { data } = await api.get(`/authors/me/${collection}`, { params: { page, limit: 100 }, cache: "no-store", signal });
    const result = parseCollectionPage<T>(data, listKey);
    total ??= result.total;
    list.push(...result.items);
    if (result.pages !== null ? page >= result.pages : result.items.length < 100) {
      if (total !== null && list.length !== total) throw new Error("The author ledger changed or was incomplete. Refresh to try again.");
      return list;
    }
  }
  throw new Error("The author ledger exceeded the supported pagination limit.");
}

/** A sale recorded before rates were stored: show "Unavailable", never ₹0. */
export const isRoyaltyUnavailable = (line: unknown) =>
  String(record(line).royaltyStatus || "").toUpperCase() === "HISTORICAL_RATE_UNAVAILABLE";
