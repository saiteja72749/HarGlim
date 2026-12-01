"use client";
import { adminResponse, adminRows } from "@/lib/admin-account-api";
import { publishedNumber } from "@/lib/book-presentation";
import { populated } from "@/lib/order-status";
import type { OrderRecord } from "@/types/commerce-api";
import { scheduleRequest } from "@/lib/schedule-request";
import { describeApiError } from "@/lib/api-error";


import { useState, useEffect } from "react";
import Link from "@/components/ui/navigation-link";
import api from "@/lib/api";
import { ErrorState } from "@/components/ui/error-state";
import {
  BookOpen,
  DollarSign,
  ArrowRight,
  Clock,
  AlertTriangle,
  UserPlus,
  PlusCircle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

type DashboardData = {
  pendingPaymentsCount: number | null;
  processingOrdersCount: number | null;
  pendingAuthorsCount: number | null;
  totalBooks: number | null;
  recentOrders: OrderRecord[] | null;
  recentAuthors: { _id?: string; email?: string; fullName?: string; id?: string; penName?: string; status?: string }[] | null;
};

export default function AdminDashboard() {
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const fetchDashboardData = async () => {
    setLoading(true);
    setError(false);
    try {
      const { data } = await api.get("/admin/dashboard", { cache: "no-store" });
      adminResponse(data);
      const dashboard = data?.data ?? data;
      const counts = dashboard?.operationalCounts ?? {};
      const recentOrders = dashboard?.recentOrders ?? dashboard?.orders;
      const recentAuthors = dashboard?.recentAuthorApplications ?? dashboard?.authorApplications;
      const [orders, authors] = await Promise.all([
        Array.isArray(recentOrders)
          ? recentOrders
          : api.get("/admin/orders", { params: { limit: 5, sort: "-createdAt" }, cache: "no-store" })
            .then(({ data }) => adminRows<OrderRecord>(data, "orders")).catch(() => null),
        Array.isArray(recentAuthors)
          ? recentAuthors
          : api.get("/admin/author-applications", { cache: "no-store" })
            .then(({ data }) => adminRows<NonNullable<DashboardData["recentAuthors"]>[number]>(data, "applications")).catch(() => null),
      ]);
      setDashboardData({
        pendingPaymentsCount: publishedNumber(counts.paymentsAwaitingVerification ?? dashboard?.pendingPaymentsCount),
        processingOrdersCount: publishedNumber(counts.ordersRequiringAction ?? dashboard?.processingOrdersCount ?? dashboard?.processingOrders),
        pendingAuthorsCount: publishedNumber(counts.pendingAuthorApplications ?? dashboard?.pendingAuthorsCount ?? dashboard?.pendingApplications),
        totalBooks: publishedNumber(counts.publishedBooks ?? dashboard?.totalBooks ?? dashboard?.booksCount),
        recentOrders: orders?.slice(0, 5) ?? null,
        recentAuthors: authors?.slice(0, 5) ?? null,
      });
    } catch (err) {
      console.error("Failed to fetch admin dashboard data:", describeApiError(err));
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => scheduleRequest(fetchDashboardData), []);

  if (error) {
    return (
      <div className="py-8">
        <ErrorState
          title="Could not load admin dashboard"
          message="We encountered an issue fetching your dashboard data. Please try again."
          onRetry={fetchDashboardData}
        />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-[#0F3D3E]"></div>
      </div>
    );
  }

  const {
    pendingPaymentsCount = null,
    processingOrdersCount = null,
    pendingAuthorsCount = null,
    totalBooks = null,
    recentOrders = null,
    recentAuthors = null,
  } = dashboardData || {};

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-serif font-bold text-[#0F3D3E]">
          Operations Dashboard
        </h1>
        <p className="text-sm text-[#5C6E6E] mt-1 font-sans">
          Real-time metrics, payment verifications, and publishing operations.
        </p>
      </div>

      {/* 1. TOP CARDS (Strictly matching prompt) */}
      <div className="grid gap-4 [overflow-wrap:anywhere] sm:grid-cols-2 xl:grid-cols-4">
        {/* Pending Payments */}
        <Link href="/admin/payments" prefetch={false}>
          <Card className="bg-amber-500/10 border-2 border-amber-500/30 hover:border-amber-500/60 shadow-xs hover:shadow-md transition-all rounded-2xl cursor-pointer">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-amber-900">
                  Pending Payments
                </p>
                <p className="text-3xl font-serif font-bold text-amber-950 mt-1">
                  {pendingPaymentsCount ?? "Unavailable"}
                </p>
                <p className="text-[11px] text-amber-800 mt-1 font-medium">Require UTR Verification</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-amber-500/20 text-amber-800 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </Link>

        {/* Orders in Processing */}
        <Link href="/admin/orders" prefetch={false}>
          <Card className="bg-blue-500/10 border-2 border-blue-500/30 hover:border-blue-500/60 shadow-xs hover:shadow-md transition-all rounded-2xl cursor-pointer">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-blue-900">
                  Orders in Processing
                </p>
                <p className="text-3xl font-serif font-bold text-blue-950 mt-1">
                  {processingOrdersCount ?? "Unavailable"}
                </p>
                <p className="text-[11px] text-blue-800 mt-1 font-medium">Currently Printing / Packing</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-blue-500/20 text-blue-800 flex items-center justify-center shrink-0">
                <Clock className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </Link>

        {/* Pending Author Requests */}
        <Link href="/admin/author-applications" prefetch={false}>
          <Card className="bg-purple-500/10 border-2 border-purple-500/30 hover:border-purple-500/60 shadow-xs hover:shadow-md transition-all rounded-2xl cursor-pointer">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-purple-900">
                  Pending Author Requests
                </p>
                <p className="text-3xl font-serif font-bold text-purple-950 mt-1">
                  {pendingAuthorsCount ?? "Unavailable"}
                </p>
                <p className="text-[11px] text-purple-800 mt-1 font-medium">Awaiting Editorial Review</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-purple-500/20 text-purple-800 flex items-center justify-center shrink-0">
                <UserPlus className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </Link>

        {/* Total Books */}
        <Link href="/admin/books" prefetch={false}>
          <Card className="bg-emerald-500/10 border-2 border-emerald-500/30 hover:border-emerald-500/60 shadow-xs hover:shadow-md transition-all rounded-2xl cursor-pointer">
            <CardContent className="p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-900">
                  Total Books Catalog
                </p>
                <p className="text-3xl font-serif font-bold text-emerald-950 mt-1">
                  {totalBooks ?? "Unavailable"}
                </p>
                <p className="text-[11px] text-emerald-800 mt-1 font-medium">Published & Active</p>
              </div>
              <div className="h-12 w-12 rounded-xl bg-emerald-500/20 text-emerald-800 flex items-center justify-center shrink-0">
                <BookOpen className="h-6 w-6" />
              </div>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* 2. QUICK ACTIONS SECTION (VERY IMPORTANT) */}
      <div>
        <h2 className="text-xs font-bold uppercase tracking-wider text-[#5C6E6E] mb-4 flex items-center gap-1.5">
          <Sparkles className="h-4 w-4 text-[#D4AF37]" />
          <span>Quick Admin Actions</span>
        </h2>
        <div className="grid grid-cols-1 gap-4 [overflow-wrap:anywhere] sm:grid-cols-2 xl:grid-cols-4">
          {/* Verify Payments */}
          <Link href="/admin/payments" prefetch={false}>
            <Card className="bg-white border-2 border-[#D4AF37]/50 hover:border-[#D4AF37] shadow-xs hover:shadow-md transition-all rounded-2xl cursor-pointer group">
              <CardContent className="p-5 flex items-center gap-4">
                <div className="h-11 w-11 rounded-xl bg-[#D4AF37]/20 text-[#0F3D3E] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <div>
                  <h4 className="font-serif font-bold text-sm text-[#0F3D3E]">Verify Payments</h4>
                  <p className="text-xs text-[#5C6E6E]">Approve UTR records</p>
                </div>
              </CardContent>
            </Card>
          </Link>

          {/* Add Book */}
          <Link href="/admin/books/new" prefetch={false}>
            <Card className="bg-white border border-[#E2E6DF] hover:border-[#0F3D3E] shadow-xs hover:shadow-md transition-all rounded-2xl cursor-pointer group">
              <CardContent className="p-5 flex items-center gap-4">
                <div className="h-11 w-11 rounded-xl bg-[#0F3D3E] text-[#D4AF37] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <PlusCircle className="h-6 w-6" />
                </div>
                <div>
                  <h4 className="font-serif font-bold text-sm text-[#0F3D3E]">Add Book</h4>
                  <p className="text-xs text-[#5C6E6E]">Create new listing</p>
                </div>
              </CardContent>
            </Card>
          </Link>

          {/* Review Author Requests */}
          <Link href="/admin/author-applications" prefetch={false}>
            <Card className="bg-white border border-[#E2E6DF] hover:border-[#0F3D3E] shadow-xs hover:shadow-md transition-all rounded-2xl cursor-pointer group">
              <CardContent className="p-5 flex items-center gap-4">
                <div className="h-11 w-11 rounded-xl bg-[#F0F2ED] text-[#0F3D3E] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <UserPlus className="h-6 w-6" />
                </div>
                <div>
                  <h4 className="font-serif font-bold text-sm text-[#0F3D3E]">Author Requests</h4>
                  <p className="text-xs text-[#5C6E6E]">Approve new writers</p>
                </div>
              </CardContent>
            </Card>
          </Link>

          {/* Enter Royalty */}
          <Link href="/admin/royalties" prefetch={false}>
            <Card className="bg-white border border-[#E2E6DF] hover:border-[#0F3D3E] shadow-xs hover:shadow-md transition-all rounded-2xl cursor-pointer group">
              <CardContent className="p-5 flex items-center gap-4">
                <div className="h-11 w-11 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <DollarSign className="h-6 w-6" />
                </div>
                <div>
                  <h4 className="font-serif font-bold text-sm text-[#0F3D3E]">Enter Royalty</h4>
                  <p className="text-xs text-[#5C6E6E]">Form-based entry</p>
                </div>
              </CardContent>
            </Card>
          </Link>
        </div>
      </div>

      {/* 3. RECENT ACTIVITY PREVIEWS */}
      <div className="grid gap-8 xl:grid-cols-2">
        {/* Recent Orders Overview */}
        <Card className="bg-white border border-[#E2E6DF] shadow-xs rounded-2xl overflow-hidden">
          <CardHeader className="p-5 bg-[#F8F9F7] border-b border-[#E2E6DF] flex flex-row flex-wrap items-center justify-between">
            <CardTitle className="text-base font-serif font-bold text-[#0F3D3E]">
              Recent Orders
            </CardTitle>
            <Button variant="ghost" size="sm" asChild className="text-xs font-bold text-[#0F3D3E]">
              <Link href="/admin/orders" prefetch={false} className="gap-1">
                View Orders <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="p-5">
            {recentOrders?.length ? (
              <div className="space-y-3">
                {recentOrders.map((order) => {
                  const id = order.orderNumber || order._id || order.id;
                  const isPaid = Boolean(order.isPaid || order.paymentStatus === "VERIFIED");
                  return (
                    <div
                      key={id}
                      className="flex items-center justify-between p-3 rounded-xl border border-[#E2E6DF] bg-white hover:bg-[#F8F9F7] transition-colors text-xs"
                    >
                      <div>
                        <span className="font-mono font-bold text-[#0F3D3E]">{id}</span>
                        <p className="text-muted-foreground text-[11px]">
                          {order.shippingAddress?.fullName || populated(order.user)?.name || "Customer"}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="font-serif font-bold text-[#0F3D3E]">
                          ₹{(order.totalPrice || order.totalAmount || 0).toLocaleString()}
                        </span>
                        <div className="mt-0.5">
                          <Badge
                            className={
                              isPaid
                                ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/20 text-[10px]"
                                : "bg-amber-500/10 text-amber-700 border-amber-500/20 text-[10px]"
                            }
                          >
                            {isPaid ? "Paid" : "Payment Pending"}
                          </Badge>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-[#5C6E6E] py-6 text-center">{recentOrders ? "No orders recorded yet." : "Recent orders could not load."}</p>
            )}
          </CardContent>
        </Card>

        {/* Recent Author Applications */}
        <Card className="bg-white border border-[#E2E6DF] shadow-xs rounded-2xl overflow-hidden">
          <CardHeader className="p-5 bg-[#F8F9F7] border-b border-[#E2E6DF] flex flex-row flex-wrap items-center justify-between">
            <CardTitle className="text-base font-serif font-bold text-[#0F3D3E]">
              Recent Author Requests
            </CardTitle>
            <Button variant="ghost" size="sm" asChild className="text-xs font-bold text-[#0F3D3E]">
              <Link href="/admin/author-applications" prefetch={false} className="gap-1">
                View Requests <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="p-5">
            {recentAuthors?.length ? (
              <div className="space-y-3">
                {recentAuthors.map((author) => (
                  <div
                    key={author._id || author.id}
                    className="flex items-center justify-between p-3 rounded-xl border border-[#E2E6DF] bg-white hover:bg-[#F8F9F7] transition-colors text-xs"
                  >
                    <div>
                      <span className="font-serif font-bold text-[#0F3D3E]">
                        {author.fullName || author.penName}
                      </span>
                      <p className="text-muted-foreground text-[11px]">{author.email}</p>
                    </div>
                    <Badge
                      className={
                        author.status?.toLowerCase() === "approved"
                          ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/20 text-[10px]"
                          : author.status?.toLowerCase() === "rejected"
                          ? "bg-rose-500/10 text-rose-700 border-rose-500/20 text-[10px]"
                          : "bg-amber-500/10 text-amber-700 border-amber-500/20 text-[10px]"
                      }
                    >
                      {author.status || "Pending"}
                    </Badge>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#5C6E6E] py-6 text-center">{recentAuthors ? "No author requests recorded." : "Recent author requests could not load."}</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
