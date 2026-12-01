"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "@/components/ui/navigation-link";
import { Button } from "@/components/ui/button";
import { AuthorDashboardAccess } from "@/components/authors/author-dashboard-access";
import { AuthorDataNotice } from "@/components/authors/author-data-notice";
import { useAuthorManualRoyalties } from "@/hooks/use-author-manual-royalties";
import { fetchAuthorBooks } from "@/lib/author-books";
import { getAuthorBookStage } from "@/lib/author-book-status";
import { authorPanelProblem } from "@/lib/author-panel";
import { onLiveChange } from "@/lib/live-sync";
import { formatManualRoyalty } from "@/lib/manual-royalties";
import { formatManualRoyaltyTotals, manualRoyaltyDateRange, manualRoyaltyDay, manualRoyaltiesInRange, manualRoyaltyTrend, recordedManualRoyalties, summarizeManualRoyalties } from "@/lib/manual-royalty-analytics";
import type { AuthorBook } from "@/types/author-api";

function StudioOverview() {
  const royalties = useAuthorManualRoyalties();
  const [catalog, setCatalog] = useState<{ books?: AuthorBook[]; problem?: string | null }>();
  const [revision, setRevision] = useState(0);
  const refreshBooks = useCallback(() => setRevision((n) => n + 1), []);
  useEffect(() => onLiveChange("author-data", refreshBooks), [refreshBooks]);
  useEffect(() => {
    const controller = new AbortController();
    fetchAuthorBooks({}, controller.signal).then((books) => {
      if (!controller.signal.aborted) setCatalog({ books });
    }).catch((reason) => {
      if (!controller.signal.aborted) {
        setCatalog({ problem: authorPanelProblem([{ label: "catalog and manuscripts", result: { status: "rejected", reason } }]) });
      }
    });
    return () => controller.abort();
  }, [revision]);

  const books = catalog?.books?.map((book) => ({ book, stage: getAuthorBookStage(book) }));
  const needsAction = books?.filter(({ stage }) => ["draft", "changes_requested", "rejected"].includes(stage));
  const recorded = royalties.statements && recordedManualRoyalties(royalties.statements);
  const totals = recorded && summarizeManualRoyalties(recorded);
  const trend = recorded && manualRoyaltyTrend(manualRoyaltiesInRange(recorded, manualRoyaltyDateRange(30)));
  const metrics = [
    ["Published books", books?.filter(({ stage }) => stage === "published").length],
    ["Pending manuscripts", books?.filter(({ stage }) => ["submitted", "under_review"].includes(stage)).length],
    ["Copies recorded", totals?.units],
    ["Recorded royalties", formatManualRoyaltyTotals(totals)],
  ];
  const loading = !catalog || royalties.loading;

  return (
    <div className="space-y-6" aria-busy={loading}>
      <header>
        <h1 className="font-serif text-3xl font-semibold">Author Studio Overview</h1>
        <p className="mt-1 text-sm text-muted-foreground">Your catalog, manuscripts and publisher-recorded royalties.</p>
      </header>
      <AuthorDataNotice message={catalog?.problem ?? null} onRetry={refreshBooks} />
      <AuthorDataNotice message={royalties.problem ?? null} onRetry={royalties.refresh} />
      <div className="flex flex-wrap gap-2">
        <Button asChild><Link href="/author/manuscripts/new">Submit Manuscript</Link></Button>
        <Button asChild variant="outline"><Link href="/author/books">View My Books</Link></Button>
        <Button asChild variant="outline"><Link href="/author/royalties">View Royalties</Link></Button>
      </div>
      {loading ? <p role="status" className="text-sm text-muted-foreground">Loading overview…</p> : <>
        <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map(([label, value]) => (
            <div key={label} className="rounded-xl border bg-card p-4">
              <dt className="text-sm font-medium">{label}</dt>
              <dd className="mt-1 break-words font-serif text-2xl font-semibold">{value?.toLocaleString("en-IN") ?? "Unavailable"}</dd>
            </div>
          ))}
        </dl>
        <div className="grid gap-4 xl:grid-cols-2">
          <section className="min-w-0 space-y-3 rounded-xl border bg-card p-4">
            <h2 className="font-serif text-xl font-semibold">Recent royalty statements</h2>
            {recorded?.length ? <ul className="divide-y">
              {recorded.slice(0, 5).map((statement) => <li key={statement.id} className="py-2.5 [overflow-wrap:anywhere]">
                <p className="font-medium">{[...new Set(statement.items.map((item) => item.bookTitle))].join(", ") || "Royalty statement"}</p>
                <p className="text-sm text-muted-foreground">{manualRoyaltyDay(statement.createdAt) ?? "Date unavailable"} · {statement.totalUnits.toLocaleString("en-IN")} copies · {formatManualRoyalty(statement.totalRoyalty, statement.currency)}</p>
              </li>)}
            </ul> : <p className="text-sm text-muted-foreground">{recorded ? "No recorded royalties yet." : "Royalty statements are unavailable."}</p>}
          </section>
          <div className="grid gap-4">
            <section className="space-y-3 rounded-xl border bg-card p-4">
              <h2 className="font-serif text-xl font-semibold">Manuscripts needing attention</h2>
              {needsAction?.length ? <ul className="space-y-2">
                {needsAction.slice(0, 4).map(({ book, stage }) => <li key={book._id} className="text-sm [overflow-wrap:anywhere]">
                  <Link href="/author/manuscripts" className="underline">{book.title}</Link>
                  <span className="ml-2 capitalize text-muted-foreground">{stage.replaceAll("_", " ")}</span>
                </li>)}
              </ul> : <p className="text-sm text-muted-foreground">{needsAction ? "No manuscripts need attention." : "Manuscript status unavailable."}</p>}
            </section>
            <section className="space-y-3 rounded-xl border bg-card p-4">
              <h2 className="font-serif text-xl font-semibold">Royalty trend · last 30 days</h2>
              {trend?.length ? <ul className="space-y-1">
                {trend.slice(0, 5).map((point) => <li key={point.day} className="text-sm">
                  {point.day} · {point.units.toLocaleString("en-IN")} copies · {formatManualRoyaltyTotals(point)}
                </li>)}
              </ul> : <p className="text-sm text-muted-foreground">{trend ? "No royalties recorded in this period." : "Royalty trend unavailable."}</p>}
              <Link href="/author/analytics" className="inline-flex min-h-11 items-center text-sm underline">View performance and analytics</Link>
            </section>
          </div>
        </div>
      </>}
    </div>
  );
}

export default function Page() {
  return <AuthorDashboardAccess><StudioOverview /></AuthorDashboardAccess>;
}
