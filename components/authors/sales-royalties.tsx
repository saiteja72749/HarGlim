'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { AuthorDataNotice } from '@/components/authors/author-data-notice';
import api from '@/lib/api';
import { record } from '@/lib/api-error';
import { authorPanelProblem } from '@/lib/author-panel';
import { fetchRoyaltyPage, isRoyaltyUnavailable } from '@/lib/author-royalties';
import { parseCollectionPage } from '@/lib/catalog-data';
import { formatManualRoyalty } from '@/lib/manual-royalties';
import { publishedNumber } from '@/lib/book-presentation';
import type { RoyaltySettlement } from '@/types/royalty-api';

type Ledger = 'sales' | 'settlements';

function amount(input: unknown, currency: string) {
  const value = publishedNumber(input);
  return value === null ? 'Unavailable' : formatManualRoyalty(value, currency);
}

async function readLedger(ledger: Ledger, page: number, signal: AbortSignal) {
  if (ledger === 'sales') return { ledger, data: await fetchRoyaltyPage(page, signal) } as const;
  const { data } = await api.get('/authors/me/royalty-settlements', { params: { page, limit: 20 }, cache: 'no-store', signal });
  return { ledger, data: parseCollectionPage<RoyaltySettlement>(data, 'settlements') } as const;
}

export function SalesRoyalties({ initialLedger }: { initialLedger: Ledger }) {
  const [ledger, setLedger] = useState<Ledger>(initialLedger);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const key = `${ledger}:${page}:${revision}`;
  const [result, setResult] = useState<{ key: string; response?: Awaited<ReturnType<typeof readLedger>>; problem?: string | null }>();
  const current = result?.key === key ? result : undefined;
  const [payout, setPayout] = useState<{ revision: number; values?: Record<string, unknown> }>();
  const refresh = () => setRevision((value) => value + 1);

  useEffect(() => {
    const controller = new AbortController();
    readLedger(ledger, page, controller.signal).then((response) => {
      if (!controller.signal.aborted) setResult({ key, response });
    }).catch((reason) => {
      if (!controller.signal.aborted) setResult({ key, problem: authorPanelProblem([{ label: ledger === 'sales' ? 'sales royalties' : 'settlements', result: { status: 'rejected', reason } }]) });
    });
    return () => controller.abort();
  }, [key, ledger, page]);

  useEffect(() => {
    if (ledger !== 'settlements') return;
    const controller = new AbortController();
    api.get('/authors/me/dashboard', { cache: 'no-store', signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setPayout({ revision, values: record(record(data?.data ?? data).royalties) });
    }).catch(() => { if (!controller.signal.aborted) setPayout({ revision }); });
    return () => controller.abort();
  }, [ledger, revision]);

  const response = current?.response;
  const pages = response?.data.pages ?? 1;
  const summary = payout?.revision === revision ? payout.values : undefined;
  const currency = response?.ledger === 'sales' ? response.data.currency : typeof summary?.currency === 'string' ? summary.currency : 'INR';

  return <div className="space-y-4" aria-busy={!current}>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Royalty ledger">
      {([['sales', 'Sales royalties'], ['settlements', 'Settlements']] as const).map(([key, label]) =>
        <Button key={key} aria-pressed={ledger === key} onClick={() => { setLedger(key); setPage(1); }} variant={ledger === key ? 'default' : 'outline'}>{label}</Button>)}
    </div>
    <AuthorDataNotice message={current?.problem ?? null} onRetry={refresh} />
    {!current && <p role="status">Loading ledger…</p>}
    {response?.ledger === 'sales' && <>
      <p>Lifetime sales royalties <strong>{amount(response.data.totalRoyalty, currency)}</strong></p>
      {response.data.entries.length ? <ul className="divide-y">
        {response.data.entries.map((line, index) => <li key={line._id ?? index} className="flex flex-wrap justify-between gap-2 py-2">
          <span>{line.bookTitle ?? line.book?.title ?? line.title ?? 'Book title unavailable'}</span>
          <span>{isRoyaltyUnavailable(line) ? 'Unavailable' : amount(line.royaltyAmount ?? line.royalty ?? line.amount, currency)}</span>
        </li>)}
      </ul> : <p>No sales royalties were recorded.</p>}
    </>}
    {response?.ledger === 'settlements' && <>
      <dl className="grid gap-2 sm:grid-cols-3">
        <div><dt>Eligible for payout</dt><dd>{amount(summary?.eligibleUnsettled, currency)}</dd></div>
        <div><dt>Awaiting payout</dt><dd>{amount(summary?.settledPendingPayment, currency)}</dd></div>
        <div><dt>Paid to date</dt><dd>{amount(summary?.paidLifetime, currency)}</dd></div>
      </dl>
      {response.data.items.length ? <ul className="divide-y">
        {response.data.items.map((settlement) => <li key={settlement._id ?? settlement.id} className="space-y-1 py-2">
          <p className="font-medium">{settlement.settlementNumber ?? 'Royalty settlement'}</p>
          <p>{amount(settlement.totalRoyalty ?? settlement.totalAmount ?? settlement.amount ?? settlement.payoutAmount, currency)} · {settlement.paymentStatus ?? settlement.status ?? 'Status unavailable'}</p>
        </li>)}
      </ul> : <p>No royalty settlements were recorded.</p>}
    </>}
    {pages > 1 && <nav aria-label="Royalty ledger pages" className="flex items-center gap-2">
      <Button variant="outline" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
      <span>Page {page} of {pages}</span>
      <Button variant="outline" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Next</Button>
    </nav>}
  </div>;
}
