"use client";

import { Download, RefreshCw } from "lucide-react";
import { useState } from 'react';
import { SalesRoyalties } from '@/components/authors/sales-royalties';
import { AuthorDashboardAccess } from "@/components/authors/author-dashboard-access";
import { AuthorDataNotice } from "@/components/authors/author-data-notice";
import { ManualRoyaltyTable } from "@/components/royalties/manual-royalty-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuthorManualRoyalties } from "@/hooks/use-author-manual-royalties";
import { useHashSection } from "@/hooks/use-hash-section";
import { csvCell } from "@/lib/csv";
import { formatManualRoyaltyTotals, manualRoyaltyDay, recordedManualRoyalties, summarizeManualRoyalties } from "@/lib/manual-royalty-analytics";
import type { ManualRoyaltyStatement } from "@/lib/manual-royalties";

function exportStatements(statements: ManualRoyaltyStatement[]) {
  const headers = ["Statement ID", "Recorded Date (UTC)", "Book", "Copies", "Royalty per Copy", "Total Royalty", "Currency"];
  const rows = statements.flatMap((statement) => statement.items.map((item) => [
    statement.id, manualRoyaltyDay(statement.createdAt) ?? "", item.bookTitle, item.unitsSold,
    item.royaltyPerBook, item.totalRoyalty, statement.currency,
  ]));
  const csv = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "author_royalties_statement.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export default function AuthorRoyaltiesPage() {
  return <AuthorDashboardAccess><AuthorRoyaltiesContent /></AuthorDashboardAccess>;
}

function AuthorRoyaltiesContent() {
  const { statements, loading, problem, refresh } = useAuthorManualRoyalties();
  const hash = useHashSection(!loading);
  const [historyOpen, setHistoryOpen] = useState<boolean>();
  const showHistory = historyOpen ?? hash === 'settlements';
  const recorded = statements && recordedManualRoyalties(statements);
  const totals = recorded && summarizeManualRoyalties(recorded);

  return (
    <div className="space-y-6" aria-busy={loading}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl font-semibold">Manual Royalties</h1>
          <p className="mt-1 text-sm text-muted-foreground">Read-only royalty statements recorded by Harglim Publishers.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={refresh} disabled={loading}><RefreshCw aria-hidden="true" />Refresh</Button>
          <Button variant="outline" disabled={!recorded?.some((statement) => statement.items.length)} onClick={() => recorded && exportStatements(recorded)}>
            <Download aria-hidden="true" />Export CSV
          </Button>
        </div>
      </header>
      <AuthorDataNotice message={problem ?? null} onRetry={refresh} />
      {loading && <p role="status">Loading royalty statements…</p>}
      {statements && <>
        <dl className="grid gap-3 sm:grid-cols-3">
          {[
            ["Copies recorded", totals?.units.toLocaleString("en-IN")],
            ["Recorded royalties", formatManualRoyaltyTotals(totals)],
            ["Recorded statements", recorded?.length.toLocaleString("en-IN")],
          ].map(([label, value]) => <div key={label} className="rounded-xl border bg-card p-4">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-1 break-words font-serif text-xl font-semibold">{value}</dd>
          </div>)}
        </dl>
        <section id="statements" className="space-y-4 scroll-mt-20">
          <h2 className="font-serif text-xl font-semibold">Publisher statements</h2>
          {statements.length ? statements.map((statement) => {
            const start = manualRoyaltyDay(statement.periodStart);
            const end = manualRoyaltyDay(statement.periodEnd);
            const day = manualRoyaltyDay(statement.createdAt);
            return <article key={statement.id} className="min-w-0 space-y-2 rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <h3 className="font-semibold">{day ? `Recorded ${day}` : "Statement date unavailable"}</h3>
                {statement.status !== "RECORDED" && <Badge variant="outline">{statement.status === "VOID" ? "Voided" : statement.status}</Badge>}
              </div>
              {start && end && <p className="text-sm text-muted-foreground">Reporting period {start} to {end}</p>}
              {statement.note && <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{statement.note}</p>}
              <ManualRoyaltyTable statement={statement} />
            </article>;
          }) : <p className="text-sm text-muted-foreground">No publisher royalty statements yet.</p>}
        </section>
      </>}
      <section id="settlements" className="space-y-4 rounded-xl border bg-card p-4 scroll-mt-20">
        <h2 className="font-serif text-xl font-semibold">Sales royalties and settlements</h2>
        <Button variant="outline" aria-expanded={showHistory} onClick={() => setHistoryOpen(!showHistory)}>
          {showHistory ? 'Hide sales and settlement history' : 'View sales and settlement history'}
        </Button>
        {showHistory && <SalesRoyalties initialLedger={hash === 'settlements' ? 'settlements' : 'sales'} />}
      </section>
    </div>
  );
}
