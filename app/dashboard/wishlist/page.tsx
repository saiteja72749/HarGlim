"use client";
import { scheduleRequest } from "@/lib/schedule-request";
import { describeApiError } from "@/lib/api-error";


import { useState, useCallback, useRef } from "react";
import Image from '@/components/ui/backend-image';
import Link from "@/components/ui/navigation-link";
import { motion } from "framer-motion";
import { Heart, ShoppingCart, Trash2, Grid, List } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useCartStore } from "@/store/cart-store";
import { useAuthStore } from "@/store/auth-store";
import { ErrorState } from "@/components/ui/error-state";
import type { Book } from "@/types";
import toast from "react-hot-toast";
import api from "@/lib/api";
import { parseReaderCollection } from "@/lib/reader-collections";
import { useEffect } from "react";
type WishlistBook = Book & { cover?: string };

export default function WishlistPage() {
  const userId = useAuthStore((state) => state.user?._id || state.user?.id);
  const [items, setItems] = useState<WishlistBook[]>([]);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState<number | null>(null);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const pendingRemovals = useRef(new Set<string>());
  const [removing, setRemoving] = useState<string[]>([]);
  const { addItem } = useCartStore();

  const fetchWishlist = useCallback(async (signal: AbortSignal) => {
    if (!userId) return;
    setLoading(true);
    setError(false);
    try {
      const { data } = await api.get(`/users/${userId}/wishlist`, { params: { page, limit: 24 }, signal, cache: "no-store" });
      if (signal.aborted) return;
      const result = parseReaderCollection<WishlistBook>(data, "wishlist");
      setPages(result.pages);
      setTotal(result.total);
      if (page > result.pages) setPage(result.pages);
      else setItems(result.books);
    } catch (err) {
      if (signal.aborted) return;
      console.error("Failed to fetch wishlist:", describeApiError(err));
      setError(true);
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [userId, page]);

  useEffect(() => {
    const controller = new AbortController();
    const cancel = scheduleRequest(() => fetchWishlist(controller.signal));
    return () => { cancel(); controller.abort(); };
  }, [fetchWishlist, revision]);

  const removeFromWishlist = async (id: string) => {
    if (!userId || pendingRemovals.current.has(id)) return;
    pendingRemovals.current.add(id);
    setRemoving((current) => [...current, id]);
    try {
      const { data } = await api.delete(`/users/${userId}/wishlist/${id}`);
      if (data?.success === false) throw new Error("Wishlist change was not accepted.");
      toast.success("Removed from wishlist");
      setRevision((value) => value + 1);
    } catch {
      toast.error("Failed to remove from wishlist");
    } finally {
      pendingRemovals.current.delete(id);
      setRemoving((current) => current.filter((entry) => entry !== id));
    }
  };

  const handleAddToCart = (item: WishlistBook) => {
    const available = typeof item.stock === "number" ? item.stock - Number(item.reservedStock || 0) : 1;
    if (available <= 0) {
      toast.error("Item is out of stock");
      return;
    }
    // Keep the full book (slug, mrp, stock) so the cart links and prices stay correct.
    const bookToAdd = {
      ...item,
      _id: item._id || item.id || "",
      author: typeof item.author === "object" ? item.author : { name: item.author },
      price: item.price ?? item.mrp,
      coverImage: item.coverImage || item.cover,
    } as unknown as Book;
    addItem(bookToAdd, 1);
    toast.success("Added to cart");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold lg:text-3xl">My Wishlist</h1>
          {!loading && !error && total !== null && <p className="text-muted-foreground mt-1">
            {total} item{total !== 1 ? "s" : ""} saved
          </p>}
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant={viewMode === "grid" ? "default" : "outline"}
            size="icon"
            aria-label="Grid view"
            aria-pressed={viewMode === "grid"}
            onClick={() => setViewMode("grid")}
          >
            <Grid className="h-4 w-4" />
          </Button>
          <Button
            variant={viewMode === "list" ? "default" : "outline"}
            size="icon"
            aria-label="List view"
            aria-pressed={viewMode === "list"}
            onClick={() => setViewMode("list")}
          >
            <List className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {error ? (
        <ErrorState
          title="Could not load wishlist"
          message="We encountered an error loading your wishlist."
          onRetry={() => setRevision((value) => value + 1)}
        />
      ) : loading ? (
        <div className="flex justify-center items-center h-48">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        </div>
      ) : items.length > 0 ? (
        <div
          className={
            viewMode === "grid"
              ? "grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
              : "space-y-4"
          }
        >
          {items.map((item, index) => (
            <motion.div
              key={item._id || item.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.1 }}
            >
              {viewMode === "grid" ? (
                <Card className="overflow-hidden group">
                  <div className="relative aspect-[2/3]">
                    <Image
                      src={item.coverImage || item.cover || "/placeholder-book.svg"}
                      alt={item.title}
                      fill
                      sizes="(min-width: 1280px) 22vw, (min-width: 640px) 45vw, 90vw"
                      className="object-cover transition-transform group-hover:scale-105"
                    />
                    {typeof item.stock === "number" && item.stock <= 0 && (
                      <div className="absolute inset-0 bg-background/80 flex items-center justify-center">
                        <Badge variant="secondary">Out of Stock</Badge>
                      </div>
                    )}

                    <Button
                      variant="ghost"
                      size="icon"
                      className="absolute top-2 right-2 bg-background/80 hover:bg-background text-destructive"
                      aria-label={`Remove ${item.title} from wishlist`}
                      disabled={removing.includes(item._id || item.id || "")}
                      onClick={() => removeFromWishlist(item._id || item.id || "")}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <CardContent className="p-4">
                    <Badge variant="outline" className="mb-2">
                      {typeof item.category === 'object' ? item.category?.name : item.category}
                    </Badge>
                    <Link href={`/books/${item.slug || item._id || item.id}`}>
                      <h3 className="font-semibold hover:text-primary transition-colors line-clamp-1">
                        {item.title}
                      </h3>
                    </Link>
                    <p className="text-sm text-muted-foreground">{typeof item.author === 'object' ? item.author?.name : item.author}</p>
                    <div className="flex items-center gap-2 mt-3">
                      <span className="text-lg font-bold">₹{item.price || 0}</span>
                    </div>
                    <Button
                      className="w-full mt-3 gap-2"
                      disabled={typeof item.stock === "number" && item.stock <= 0}
                      onClick={() => handleAddToCart(item)}
                    >
                      <ShoppingCart className="h-4 w-4" />
                      Add to Cart
                    </Button>
                  </CardContent>
                </Card>
              ) : (
                <Card>
                  <CardContent className="flex gap-4 p-4">
                    <div className="relative w-20 h-28 flex-shrink-0">
                      <Image
                        src={item.coverImage || item.cover || "/placeholder-book.svg"}
                        alt={item.title}
                        fill
                        sizes="80px"
                        className="object-cover rounded"
                      />
                      {typeof item.stock === "number" && item.stock <= 0 && (
                        <div className="absolute inset-0 bg-background/80 flex items-center justify-center rounded">
                          <span className="text-xs font-medium">Out of Stock</span>
                        </div>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <Badge variant="outline" className="mb-1">
                            {typeof item.category === 'object' ? item.category?.name : item.category}
                          </Badge>
                          <Link href={`/books/${item.slug || item._id || item.id}`}>
                            <h3 className="font-semibold hover:text-primary transition-colors">
                              {item.title}
                            </h3>
                          </Link>
                          <p className="text-sm text-muted-foreground">{typeof item.author === 'object' ? item.author?.name : item.author}</p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive"
                          aria-label={`Remove ${item.title} from wishlist`}
                      disabled={removing.includes(item._id || item.id || "")}
                      onClick={() => removeFromWishlist(item._id || item.id || "")}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      <div className="flex items-center justify-between mt-3">
                        <div className="flex items-center gap-2">
                          <span className="text-lg font-bold">₹{item.price || 0}</span>
                        </div>
                        <Button
                          size="sm"
                          className="gap-2"
                          disabled={typeof item.stock === "number" && item.stock <= 0}
                          onClick={() => handleAddToCart(item)}
                        >
                          <ShoppingCart className="h-4 w-4" />
                          Add to Cart
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}
            </motion.div>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <Heart className="h-12 w-12 text-muted-foreground mb-4" />
            <h3 className="font-semibold text-lg">Your wishlist is empty</h3>
            <p className="text-muted-foreground text-center">
              Save books you&apos;re interested in for later
            </p>
            <Button asChild className="mt-4">
              <Link href="/books">Browse Books</Link>
            </Button>
          </CardContent>
        </Card>
      )}
      {!loading && !error && pages > 1 && (
        <nav aria-label="Collection pages" className="flex items-center justify-center gap-3">
          <Button variant="outline" disabled={page <= 1 || removing.length > 0} onClick={() => setPage(page - 1)}>Previous</Button>
          <span className="text-sm text-muted-foreground">Page {page} of {pages}</span>
          <Button variant="outline" disabled={page >= pages || removing.length > 0} onClick={() => setPage(page + 1)}>Next</Button>
        </nav>
      )}
    </div>
  );
}
