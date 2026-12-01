"use client";
import { adminRows } from "@/lib/admin-account-api";
import { ErrorState } from "@/components/ui/error-state";
import type { Book } from "@/types";
import { scheduleRequest } from "@/lib/schedule-request";
import { describeApiError } from "@/lib/api-error";


import { useState, useEffect, useCallback } from "react";
import api from "@/lib/api";
import {
  AlertTriangle,
  BookOpen,
  Layers,
  History,
  Loader2,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import Link from "@/components/ui/navigation-link";

type InventoryReservation = { _id: string; id?: string; book?: { title?: string }; bookTitle?: string; expiresAt?: string; quantity?: number; status?: string };
type InventoryEntry = { _id?: string; createdAt?: string; type?: string; event?: string; book?: { title?: string }; bookId?: string; delta: number; reason?: string };

export default function AdminInventoryPage() {
  const [activeTab, setActiveTab] = useState<"reservations" | "low-stock" | "timeline">("low-stock");

  // Low Stock State
  const [lowStockBooks, setLowStockBooks] = useState<Book[]>([]);
  const [loadingLowStock, setLoadingLowStock] = useState(true);

  // Reservations State
  const [reservations, setReservations] = useState<InventoryReservation[]>([]);
  const [loadingReservations, setLoadingReservations] = useState(false);

  // Timeline Ledger State
  const [ledgerTimeline, setLedgerTimeline] = useState<InventoryEntry[]>([]);
  const [loadingTimeline, setLoadingTimeline] = useState(false);

  const [lowStockFailed, setLowStockFailed] = useState(false);

  const [reservationsFailed, setReservationsFailed] = useState(false);

  const [timelineFailed, setTimelineFailed] = useState(false);

  // Fetch Low Stock Books
  const fetchLowStock = useCallback(async () => {
    setLoadingLowStock(true);
    setLowStockFailed(false);
    try {
      const { data } = await api.get("/admin/operations/inventory/low-stock", { params: { limit: 100 }, cache: "no-store" });
      setLowStockBooks(adminRows<Book>(data, "books", "lowStock", "lowStockBooks"));
    } catch (err) {
      console.warn("Failed to load low-stock alerts:", describeApiError(err));
      setLowStockFailed(true);
    } finally {
      setLoadingLowStock(false);
    }
  }, []);

  // Fetch Reservations
  const fetchReservations = useCallback(async () => {
    setLoadingReservations(true);
    setReservationsFailed(false);
    try {
      const { data } = await api.get("/admin/operations/inventory/reservations", { cache: "no-store" });
      setReservations(adminRows<InventoryReservation>(data, "reservations"));
    } catch (err) {
      console.warn("Failed to load stock reservations:", describeApiError(err));
      setReservationsFailed(true);
    } finally {
      setLoadingReservations(false);
    }
  }, []);

  // Fetch Timeline Ledger
  const fetchTimeline = useCallback(async () => {
    setLoadingTimeline(true);
    setTimelineFailed(false);
    try {
      const { data } = await api.get("/admin/operations/ledger/inventory", { params: { limit: 100 }, cache: "no-store" });
      setLedgerTimeline(adminRows<InventoryEntry>(data, "entries", "events", "ledger", "timeline"));
    } catch (err) {
      console.warn("Failed to load inventory ledger:", describeApiError(err));
      setTimelineFailed(true);
    } finally {
      setLoadingTimeline(false);
    }
  }, []);

  useEffect(() => scheduleRequest(() => {
    if (activeTab === "low-stock") fetchLowStock();
    if (activeTab === "reservations") fetchReservations();
    if (activeTab === "timeline") fetchTimeline();
  }), [activeTab, fetchLowStock, fetchReservations, fetchTimeline]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#0F3D3E]">
            Inventory & Stock Ledger
          </h1>
          <p className="text-xs sm:text-sm text-[#5C6E6E] mt-1">
            Monitor real-time book copies, checkout reservations, low-stock thresholds, and stock movement ledger.
          </p>
        </div>
        <Button variant="outline" className="text-xs font-bold gap-1.5 border-[#0F3D3E]/30 text-[#0F3D3E]" asChild><Link href="/admin/books" prefetch={false}>
            <BookOpen className="h-4 w-4" />
            <span>Manage Catalog Stock</span>
          </Link></Button>
      </div>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={(value) => { if (value === "low-stock" || value === "reservations" || value === "timeline") setActiveTab(value); }}>
        <TabsList className="h-auto max-w-full flex-wrap justify-start gap-1 bg-[#E2E6DF]/60 p-1">
          <TabsTrigger value="low-stock" className="text-xs font-bold gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>Low Stock Alerts ({lowStockBooks.length})</span>
          </TabsTrigger>
          <TabsTrigger value="reservations" className="text-xs font-bold gap-1.5">
            <Layers className="h-3.5 w-3.5" />
            <span>Active Reservations</span>
          </TabsTrigger>
          <TabsTrigger value="timeline" className="text-xs font-bold gap-1.5">
            <History className="h-3.5 w-3.5" />
            <span>Ledger Timeline</span>
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Low Stock Alerts */}
        <TabsContent value="low-stock" className="space-y-4 pt-4">
          {lowStockFailed ? <ErrorState title="Could not load low-stock alerts" onRetry={fetchLowStock} /> : (
          <Card className="border border-[#E2E6DF] bg-white rounded-2xl shadow-2xs overflow-hidden">
            <div>
              <Table>
                <TableHeader className="bg-[#F8F9F7]">
                  <TableRow>
                    <TableHead className="font-bold text-xs uppercase text-[#0F3D3E]">Book Title</TableHead>
                    <TableHead className="font-bold text-xs uppercase text-[#0F3D3E]">Format</TableHead>
                    <TableHead className="text-center font-bold text-xs uppercase text-[#0F3D3E]">Current Stock</TableHead>
                    <TableHead className="text-center font-bold text-xs uppercase text-[#0F3D3E]">Status</TableHead>
                    <TableHead className="text-right font-bold text-xs uppercase text-[#0F3D3E]">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loadingLowStock ? (
                    <TableRow>
                      <TableCell colSpan={5} className="h-32 text-center">
                        <Loader2 className="h-6 w-6 animate-spin mx-auto text-[#0F3D3E]" />
                      </TableCell>
                    </TableRow>
                  ) : lowStockBooks.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="h-28 text-center text-xs text-[#5C6E6E]">
                        All books have sufficient inventory reserves. No low stock alerts.
                      </TableCell>
                    </TableRow>
                  ) : (
                    lowStockBooks.map((book) => {
                      const bId = book._id || book.id;
                      const stockVal = Number(book.stock ?? 0);
                      const isOutOfStock = stockVal === 0;

                      return (
                        <TableRow key={bId} className="hover:bg-[#F8F9F7]/60 text-xs">
                          <TableCell>
                            <p className="font-bold text-sm text-[#0F3D3E]">{book.title}</p>
                            <p className="text-[11px] font-mono text-[#5C6E6E]">ISBN: {book.isbn || "N/A"}</p>
                          </TableCell>
                          <TableCell className="capitalize font-medium text-[#5C6E6E]">
                            {book.format || "Paperback"}
                          </TableCell>
                          <TableCell className="text-center">
                            <span className="font-serif font-bold text-base text-[#0F3D3E]">{stockVal}</span>
                          </TableCell>
                          <TableCell className="text-center">
                            {isOutOfStock ? (
                              <Badge className="bg-rose-500/15 text-rose-800 border-rose-300 text-[11px]">
                                Out of Stock
                              </Badge>
                            ) : (
                              <Badge className="bg-amber-500/15 text-amber-800 border-amber-300 text-[11px]">
                                Low Stock (≤ 5)
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button size="sm" variant="outline" className="h-8 text-xs font-bold text-[#0F3D3E]" asChild><Link href={`/admin/books`} prefetch={false}>
                                Restock Copies
                              </Link></Button>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
          )}
        </TabsContent>

        {/* Tab 2: Reservations */}
        <TabsContent value="reservations" className="space-y-4 pt-4">
          {reservationsFailed ? <ErrorState title="Could not load stock reservations" onRetry={fetchReservations} /> : (
          <Card className="border border-[#E2E6DF] bg-white rounded-2xl shadow-2xs overflow-hidden">
            <div>
              <Table>
                <TableHeader className="bg-[#F8F9F7]">
                  <TableRow>
                    <TableHead className="font-bold text-xs uppercase text-[#0F3D3E]">Reservation ID</TableHead>
                    <TableHead className="font-bold text-xs uppercase text-[#0F3D3E]">Book Item</TableHead>
                    <TableHead className="text-center font-bold text-xs uppercase text-[#0F3D3E]">Qty Reserved</TableHead>
                    <TableHead className="font-bold text-xs uppercase text-[#0F3D3E]">Status</TableHead>
                    <TableHead className="font-bold text-xs uppercase text-[#0F3D3E]">Expires At</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loadingReservations ? (
                    <TableRow>
                      <TableCell colSpan={5} className="h-32 text-center">
                        <Loader2 className="h-6 w-6 animate-spin mx-auto text-[#0F3D3E]" />
                      </TableCell>
                    </TableRow>
                  ) : reservations.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="h-28 text-center text-xs text-[#5C6E6E]">
                        No active checkout reservations. Inventory copies are currently unlocked.
                      </TableCell>
                    </TableRow>
                  ) : (
                    reservations.map((r) => (
                      <TableRow key={r._id || r.id} className="text-xs">
                        <TableCell className="font-mono font-bold text-[#0F3D3E]">{r._id || r.id}</TableCell>
                        <TableCell>{r.book?.title || r.bookTitle || "Catalog Book"}</TableCell>
                        <TableCell className="text-center font-bold">{r.quantity ?? "Unavailable"}</TableCell>
                        <TableCell>
                          <Badge className="bg-blue-500/15 text-blue-800 text-[10px]">{r.status || "HELD"}</Badge>
                        </TableCell>
                        <TableCell className="text-[#5C6E6E]">
                          {r.expiresAt ? new Date(r.expiresAt).toLocaleTimeString() : "15 mins"}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
          )}
        </TabsContent>

        {/* Tab 3: Timeline Ledger */}
        <TabsContent value="timeline" className="space-y-4 pt-4">
          {timelineFailed ? <ErrorState title="Could not load inventory ledger" onRetry={fetchTimeline} /> : (
          <Card className="border border-[#E2E6DF] bg-white rounded-2xl shadow-2xs overflow-hidden">
            <div>
              <Table>
                <TableHeader className="bg-[#F8F9F7]">
                  <TableRow>
                    <TableHead className="font-bold text-xs uppercase text-[#0F3D3E]">Timestamp</TableHead>
                    <TableHead className="font-bold text-xs uppercase text-[#0F3D3E]">Event Type</TableHead>
                    <TableHead className="font-bold text-xs uppercase text-[#0F3D3E]">Book Reference</TableHead>
                    <TableHead className="text-center font-bold text-xs uppercase text-[#0F3D3E]">Delta</TableHead>
                    <TableHead className="font-bold text-xs uppercase text-[#0F3D3E]">Reason / Note</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loadingTimeline ? (
                    <TableRow>
                      <TableCell colSpan={5} className="h-32 text-center">
                        <Loader2 className="h-6 w-6 animate-spin mx-auto text-[#0F3D3E]" />
                      </TableCell>
                    </TableRow>
                  ) : ledgerTimeline.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="h-28 text-center text-xs text-[#5C6E6E]">
                        No stock delta events recorded in ledger timeline yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    ledgerTimeline.map((item, idx) => (
                      <TableRow key={item._id || idx} className="text-xs">
                        <TableCell className="text-[#5C6E6E]">
                          {item.createdAt ? new Date(item.createdAt).toLocaleString() : "Recent"}
                        </TableCell>
                        <TableCell className="font-bold text-[#0F3D3E]">{item.type || item.event || "Unavailable"}</TableCell>
                        <TableCell>{item.book?.title || item.bookId || "N/A"}</TableCell>
                        <TableCell className="text-center font-mono font-bold">
                          {item.delta > 0 ? `+${item.delta}` : item.delta}
                        </TableCell>
                        <TableCell className="text-[#5C6E6E]">{item.reason || "Not recorded"}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
