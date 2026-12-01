"use client";

import { useState } from "react";
import { AuthorDashboardAccess } from "@/components/authors/author-dashboard-access";
import { AuthorDataNotice } from "@/components/authors/author-data-notice";
import { Button } from "@/components/ui/button";
import { useAuthorManualRoyalties } from "@/hooks/use-author-manual-royalties";
import { useHashSection } from "@/hooks/use-hash-section";
import { authorAnalyticsDateQuery } from "@/lib/author-analytics-query";
import { formatManualRoyaltyTotals, manualRoyaltyDateRange, manualRoyaltiesByBook, manualRoyaltiesInRange, manualRoyaltyTrend, recordedManualRoyalties, summarizeManualRoyalties } from "@/lib/manual-royalty-analytics";

const ranges = [7, 30, 90, 365];

export default function AnalyticsPage() {
  return <AuthorDashboardAccess><AnalyticsContent /></AuthorDashboardAccess>;
}

function AnalyticsContent() {
  const { statements, loading, problem, refresh } = useAuthorManualRoyalties();
  const [days, setDays] = useState(30);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [custom, setCustom] = useState<{ from: string; to: string }>();
  const [dateError, setDateError] = useState("");
  useHashSection(!loading);

  const bounds = custom ?? manualRoyaltyDateRange(days);
  const entries = statements && manualRoyaltiesInRange(recordedManualRoyalties(statements), bounds);
  const totals = entries && summarizeManualRoyalties(entries);
  const trend = entries && manualRoyaltyTrend(entries);
  const largestDay = trend?.reduce((maximum, row) => Math.max(maximum, row.units), 1) ?? 1;
  const books = entries && manualRoyaltiesByBook(entries);

  return (
    <div className="space-y-6" aria-busy={loading}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl font-semibold">Performance &amp; Analytics</h1>
          <p className="mt-1 text-sm text-muted-foreground">Copies and royalties from publisher statements, grouped by the date each statement was recorded (UTC).</p>
        </div>
        <Button variant="outline" onClick={refresh} disabled={loading}>Refresh</Button>
      </header>
      <AuthorDataNotice message={problem ?? null} onRetry={refresh} />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Date range">
        {ranges.map((range) => (
          <Button key={range} type="button" variant={!custom && days === range ? "default" : "outline"}
            aria-pressed={!custom && days === range} onClick={() => { setDays(range); setCustom(undefined); setDateError(""); }}>
            {range === 365 ? "1 year" : `${range} days`}
          </Button>
        ))}
      </div>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
        event.preventDefault();
        if (!authorAnalyticsDateQuery(from, to)) {
          setDateError("Enter both dates with the start on or before the end.");
          return;
        }
        setDateError("");
        setCustom({ from, to });
      }}>
        <label className="grid gap-1 text-sm">Start date (UTC)<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="h-9 rounded-md border bg-background px-2" /></label>
        <label className="grid gap-1 text-sm">End date (UTC)<input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="h-9 rounded-md border bg-background px-2" /></label>
        <Button type="submit" variant="outline">Apply dates</Button>
        {dateError && <p role="alert" className="text-sm text-destructive">{dateError}</p>}
      </form>
      <p className="text-sm text-muted-foreground">{bounds.from} to {bounds.to} (UTC)</p>
      {loading && <p role="status">Loading royalty analytics…</p>}
      {entries && totals && trend && books && <div className="space-y-4">
        <dl className="grid gap-3 sm:grid-cols-3">
          {[
            ["Copies recorded", totals.units.toLocaleString("en-IN")],
            ["Recorded royalties", formatManualRoyaltyTotals(totals)],
            ["Recorded statements", entries.length.toLocaleString("en-IN")],
          ].map(([label, value]) => <div key={label} className="rounded-xl border bg-card p-4">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-1 break-words font-serif text-xl font-semibold">{value}</dd>
          </div>)}
        </dl>
        <section className="space-y-3 rounded-xl border bg-card p-4">
          <h2 className="font-serif text-xl font-semibold">Daily recorded royalties</h2>
          {trend.length ? <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b">
                <tr><th scope="col" className="p-2 text-left">Recorded date (UTC)</th><th scope="col" className="p-2 text-right">Copies</th><th scope="col" className="p-2 text-right">Royalty</th></tr>
              </thead>
              <tbody className="divide-y">
                {trend.map((row) => <tr key={row.day}>
                  <td className="p-2">{row.day}</td>
                  <td className="p-2 text-right tabular-nums">
                    {row.units.toLocaleString("en-IN")}
                    <div aria-hidden="true" className="ml-auto mt-1 h-1 w-full max-w-24 rounded bg-muted">
                      <div className="h-full rounded bg-primary" style={{ width: `${row.units / largestDay * 100}%` }} />
                    </div>
                  </td>
                  <td className="p-2 text-right tabular-nums">{formatManualRoyaltyTotals(row)}</td>
                </tr>)}
              </tbody>
            </table>
          </div> : <p className="text-sm text-muted-foreground">No royalties recorded in this period.</p>}
        </section>
        <section id="performance" className="space-y-3 rounded-xl border bg-card p-4">
          <h2 className="font-serif text-xl font-semibold">Royalties by book</h2>
          {books.length ? <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b">
                <tr><th scope="col" className="p-2 text-left">Book</th><th scope="col" className="p-2 text-right">Copies</th><th scope="col" className="p-2 text-right">Royalty</th></tr>
              </thead>
              <tbody className="divide-y">
                {books.map((book) => <tr key={book.key}>
                  <td className="p-2 [overflow-wrap:anywhere]">{book.title}</td>
                  <td className="p-2 text-right tabular-nums">{book.units.toLocaleString("en-IN")}</td>
                  <td className="p-2 text-right tabular-nums">{formatManualRoyaltyTotals(book)}</td>
                </tr>)}
              </tbody>
            </table>
          </div> : <p className="text-sm text-muted-foreground">No books with recorded royalties in this period.</p>}
        </section>
      </div>}
    </div>
  );
}
