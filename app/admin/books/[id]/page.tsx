"use client";

import { scheduleRequest } from "@/lib/schedule-request";
import type { AuthorBook } from "@/types/author-api";
import { describeApiError, mutationErrorMessage, writeOutcomeUncertain } from "@/lib/api-error";

import { useState, useEffect, useRef } from "react";
import { useRouter, useParams } from "next/navigation";
import api from "@/lib/api";
import { uploadImage } from "@/lib/image-upload";
import { getBookAuthorInfo } from "@/lib/utils";
import { createAuthorUser } from "@/lib/admin-authors";
import { accountId, adminUserRecord } from "@/lib/admin-account-api";
import { ArrowLeft, Save, Upload, Plus } from "lucide-react";
import Link from "@/components/ui/navigation-link";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import toast from "react-hot-toast";

import { createBackendCategory, fetchAllCategories } from "@/lib/categories";
import { categoryIsActive, resolveCategoryId } from "@/lib/category-data";
import { useBookCategories } from "@/hooks/use-book-categories";
import { isValidEmailAddress, normalizeEmailForStorage } from "@/lib/email";
import { hasCosts, readCosts } from "@/lib/royalty";
import { bookLanguageApiError, bookLanguageError, normalizeBookLanguage } from "@/lib/book-language";
import { BookLanguageField } from "@/components/books/book-language-field";
import { adminBookRecord, verifyBookWrite } from "@/lib/admin-book-readback";
import { RoyaltyCostFields } from "@/components/books/royalty-cost-fields";

type AuthorType = "existing" | "new" | "external";

type AuthorAccount = { _id?: string; id?: string; name?: string; fullName?: string; email?: string };
type AuthorOption = { _id: string; name: string; email: string; role: string };
type AdminBook = Omit<AuthorBook, "category"> & { category?: (Exclude<AuthorBook["category"], string | undefined> & { id?: string }) | string };

export default function EditBookPage() {
  const router = useRouter();
  const routeParams = useParams();
  const bookId = (routeParams?.id as string) || "";

  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);
  const [languageError, setLanguageError] = useState<string>();
  const savedLanguage = useRef("");
  const [unconfirmed, setUnconfirmed] = useState<string | null>(null);
  const [fetching, setFetching] = useState(true);
  const [fetchingAuthors, setFetchingAuthors] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);

  // Author Mode & Details
  const [authorType, setAuthorType] = useState<AuthorType>("existing");
  const [authorsList, setAuthorsList] = useState<AuthorOption[]>([]);
  const [authorSearchQuery, setAuthorSearchQuery] = useState<string>("");
  const [selectedAuthorId, setSelectedAuthorId] = useState<string>("");
  const [selectedAuthorName, setSelectedAuthorName] = useState<string>("");
  const [externalAuthorName, setExternalAuthorName] = useState<string>("");
  const [newAuthorName, setNewAuthorName] = useState<string>("");
  const [newAuthorEmail, setNewAuthorEmail] = useState<string>("");

  const { categories: categoryOptions, loading: fetchingCategories, error: categoryError, reload: reloadCategories } = useBookCategories();

  const [formData, setFormData] = useState({
    title: "",
    authorName: "",
    description: "",
    category: "",
    price: "",
    stock: "0",
    reservedStock: "",
    discountPrice: "",
    isbn: "",
    status: "published",
    format: "paperback",
    pages: "250",
    language: "",
    coverImage: "",
    isFeatured: false,
    isBestseller: false,
    isNewRelease: false,
    royaltyPercentage: "",
    printingCost: "",
    platformCharges: "",
    deliveryCharges: "",
  });
  const savedInventoryFields = useRef({ reservedStock: "", discountPrice: "" });
  const [savedRoyaltyPerCopy, setSavedRoyaltyPerCopy] = useState<number | null>(null);

  const [originalCategoryName, setOriginalCategoryName] = useState("");

  // New Category Creation Modal State
  const [addCategoryModalOpen, setAddCategoryModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryDescription, setNewCategoryDescription] = useState("");
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) {
      toast.error("Please enter a category name.");
      return;
    }
    setIsCreatingCategory(true);
    try {
      const created = await createBackendCategory(newCategoryName, newCategoryDescription);
      const catName = created.name;
      await reloadCategories();
      setFormData((prev) => ({ ...prev, category: created._id }));
      setNewCategoryName("");
      setNewCategoryDescription("");
      setAddCategoryModalOpen(false);
      toast.success(`Category "${catName}" created and saved to database! 🏷️`);
    } catch (caughtError) {
      const err = describeApiError(caughtError);
      console.error("Failed to create category:", describeApiError(err));
      toast.error(err.response?.data?.message || err.message || "Failed to create category.");
    } finally {
      setIsCreatingCategory(false);
    }
  };

  useEffect(() => {
    const query = authorSearchQuery.trim();
    if (authorType !== "existing" || query.length < 2) {
      return scheduleRequest(() => { setFetchingAuthors(false); setAuthorsList([]); });
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(async () => {
      setFetchingAuthors(true);
      try {
        const { data } = await api.get("/admin/users", {
          params: { role: "author", search: query, limit: 20 },
          signal: controller.signal,
        });
        const userList =
          data?.data?.users ||
          data?.users ||
          (Array.isArray(data?.data) ? data.data : []) ||
          (Array.isArray(data) ? data : []);
        const authors = Array.isArray(userList)
          ? userList.map((u: AuthorAccount) => ({
              _id: String(u._id || u.id),
              name: u.name || u.fullName || u.email || "Registered Author",
              email: u.email || "",
              role: "author",
            }))
          : [];
        if (!controller.signal.aborted) setAuthorsList(authors);
      } catch (caughtError) {
        const err = describeApiError(caughtError);
        if (err.name !== "CanceledError" && err.name !== "AbortError") {
          console.warn("Failed to search authors:", describeApiError(err));
        }
      } finally {
        if (!controller.signal.aborted) setFetchingAuthors(false);
      }
    }, 400);

    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [authorSearchQuery, authorType]);

  useEffect(() => {
    if (!bookId) return;

    const fetchBook = async () => {
      setFetching(true);
      try {
        // GET /admin/books/{id} returns any status (draft, archived, published).
        const { data } = await api.get(`/admin/books/${bookId}`, { cache: "no-store" });
        const bookData = adminBookRecord(data) as AdminBook;

        if ((bookData._id ?? bookData.id) === bookId) {
          const authorInfo = getBookAuthorInfo(bookData);
          const resolvedAuthorName = authorInfo.name;

          const extractedAuthorId =
            typeof bookData.author === "object" && bookData.author !== null
              ? bookData.author._id || bookData.author.id || ""
              : typeof bookData.author === "string" && /^[0-9a-fA-F]{24}$/.test(bookData.author)
              ? bookData.author
              : "";

          if (extractedAuthorId) {
            setSelectedAuthorId(extractedAuthorId);
          }

          // Determine initial author mode
          if (!authorInfo.hasProfile || !extractedAuthorId) {
            setAuthorType("external");
            setExternalAuthorName(resolvedAuthorName);
          } else {
            setAuthorType("existing");
            setSelectedAuthorName(resolvedAuthorName);
          }

          let initialCatName = "";
          let initialCatId = "";
          if (typeof bookData.category === "object" && bookData.category !== null) {
            initialCatId = bookData.category._id || bookData.category.id || "";
            initialCatName = bookData.category.name || bookData.category.slug || "";
          } else if (typeof bookData.category === "string") {
            if (/^[0-9a-fA-F]{24}$/.test(bookData.category)) {
              initialCatId = bookData.category;

            } else {
              initialCatName = bookData.category;
            }
          }
          setOriginalCategoryName(initialCatName);

          savedLanguage.current = bookData.language ?? "";
          savedInventoryFields.current = {
            reservedStock: bookData.reservedStock?.toString() ?? "",
            discountPrice: bookData.discountPrice?.toString() ?? "",
          };
          setSavedRoyaltyPerCopy(bookData.royaltyPerCopy ?? null);
          setFormData({
            title: bookData.title || "",
            authorName: resolvedAuthorName,
            description: bookData.description || "",
            category: initialCatId || initialCatName,
            price: (bookData.mrp ?? bookData.price)?.toString() ?? "",
            stock: bookData.stock?.toString() || "0",
            ...savedInventoryFields.current,
            isbn: bookData.isbn || "",
            status: bookData.status === "Active" ? "published" : (bookData.status || "published"),
            format: bookData.format || "paperback",
            pages: bookData.pages?.toString() ?? "",
            language: bookData.language ?? "",
            coverImage: bookData.coverImage || "",
            isFeatured: Boolean(bookData.isFeatured),
            isBestseller: Boolean(bookData.isBestseller),
            isNewRelease: Boolean(bookData.isNewRelease),
            royaltyPercentage: bookData.royaltyPercentage?.toString() || "",
            printingCost: bookData.printingCost?.toString() || "",
            platformCharges: bookData.platformCharges?.toString() || "",
            deliveryCharges: bookData.deliveryCharges?.toString() || "",
          });
        } else {
          toast.error("Book not found in database.");
        }
      } catch (caughtError) {
        const err = describeApiError(caughtError);
        console.error("Failed to fetch book details:", describeApiError(err));
        toast.error("Could not load book data.");
      } finally {
        setFetching(false);
      }
    };

    fetchBook();
  }, [bookId]);

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setImageFile(e.target.files[0]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting.current || unconfirmed) return;

    if (!formData.title.trim()) {
      toast.error("Please enter a book title.");
      return;
    }

    if (fetchingCategories || categoryError || !resolveCategoryId(categoryOptions, formData.category)) {
      toast.error("Load categories and select a valid book category before saving.");
      return;
    }

    if (!formData.price || !Number.isFinite(Number(formData.price)) || Number(formData.price) < 0) {
      toast.error("Please enter a valid price.");
      return;
    }

    if (formData.pages && (!Number.isSafeInteger(Number(formData.pages)) || Number(formData.pages) <= 0)) {
      toast.error("Enter a positive whole number of pages.");
      return;
    }

    if (!formData.format) {
      toast.error("Please select a book format.");
      return;
    }

    const changedLanguage = formData.language !== savedLanguage.current ? normalizeBookLanguage(formData.language) : undefined;
    const invalidLanguage = changedLanguage && bookLanguageError(changedLanguage);
    if (invalidLanguage) { toast.error(invalidLanguage); return; }
    setLanguageError(undefined);
    submitting.current = true;
    setLoading(true);

    try {
      // 1. RESOLVE AUTHOR
      let finalAuthorId: string | null = null;
      let targetAuthorDisplayName = "";

      if (authorType === "existing") {
        if (!selectedAuthorId) {
          toast.error("Please select an existing author from the dropdown.");
          setLoading(false);
          return;
        }
        finalAuthorId = selectedAuthorId;
        const found = authorsList.find((a) => (a._id) === selectedAuthorId);
        targetAuthorDisplayName = found?.name || selectedAuthorName || formData.authorName;
      } else if (authorType === "new") {
        targetAuthorDisplayName = newAuthorName.trim();
        if (!targetAuthorDisplayName) {
          toast.error("Please enter the new author's name.");
          setLoading(false);
          return;
        }

        // Try creating author profile via dedicated admin user endpoint (never use public register)
        const normalizedAuthorEmail = newAuthorEmail.trim() ? normalizeEmailForStorage(newAuthorEmail) : "";
        if (!normalizedAuthorEmail) {
          toast.error("Please enter the new author's email address.");
          setLoading(false);
          return;
        }
        if (!isValidEmailAddress(normalizedAuthorEmail)) {
          toast.error("Please enter a valid author email address.");
          setLoading(false);
          return;
        }

        const existingByEmail = authorsList.find(
          (a) => normalizeEmailForStorage(a.email || "").toLowerCase() === normalizedAuthorEmail.toLowerCase()
        );
        if (existingByEmail && /^[0-9a-fA-F]{24}$/.test(existingByEmail._id)) {
          finalAuthorId = existingByEmail._id;
          targetAuthorDisplayName = existingByEmail.name || targetAuthorDisplayName;
        }

        if (!finalAuthorId) {
          const { data } = await createAuthorUser({ name: targetAuthorDisplayName, email: normalizedAuthorEmail });
          finalAuthorId = accountId(adminUserRecord(data));
        }
      } else {
        // External or Guest author - never call registration to prevent session disruption
        targetAuthorDisplayName = (externalAuthorName || formData.authorName || "").trim();
        if (!targetAuthorDisplayName) {
          toast.error("Please enter the author's name.");
          setLoading(false);
          return;
        }
        const existingByName = authorsList.find(
          (a) => a.name?.toLowerCase().trim() === targetAuthorDisplayName.toLowerCase()
        );
        if (existingByName && /^[0-9a-fA-F]{24}$/.test(existingByName._id)) {
          finalAuthorId = existingByName._id;
        } else if (selectedAuthorId && selectedAuthorName.trim().toLowerCase() === targetAuthorDisplayName.toLowerCase()) {
          finalAuthorId = selectedAuthorId;
        }
      }
      if (!finalAuthorId || !/^[0-9a-fA-F]{24}$/i.test(finalAuthorId)) {
        toast.error("Select or create a matching author account to save the author on this book.");
        return;
      }

      // 2. COVER IMAGE UPLOAD (IF NEW IMAGE ATTACHED)
      let coverImageUrl: string | undefined;
      if (imageFile) {
        try {
          coverImageUrl = await uploadImage(imageFile);
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "The cover could not upload.");
          return;
        }
      }

      // 3. CONSTRUCT STRICT CLEAN JSON PAYLOAD
      const numericPrice = Number(formData.price) || 0;
      const statusValue = formData.status === "Active" ? "published" : formData.status;

      // Resolve category to a valid 24-character ObjectId to prevent Mongoose CastError
      const resolvedCategoryObjectId = resolveCategoryId(await fetchAllCategories(true), formData.category);

      if (!resolvedCategoryObjectId) throw new Error("The selected category is unavailable. Refresh categories and select again.");

      const jsonPayload = {
        title: formData.title.trim(),
        description: formData.description.trim(),
        mrp: numericPrice,
        price: numericPrice,
        stock: Number(formData.stock) || 0,
        reservedStock: formData.reservedStock && formData.reservedStock !== savedInventoryFields.current.reservedStock
          ? Number(formData.reservedStock) : undefined,
        discountPrice: formData.discountPrice && formData.discountPrice !== savedInventoryFields.current.discountPrice
          ? Number(formData.discountPrice) : undefined,
        isbn: formData.isbn.trim() || undefined,
        status: statusValue,
        format: formData.format || "paperback",
        pages: formData.pages ? Number(formData.pages) : undefined,
        language: changedLanguage,
        isFeatured: Boolean(formData.isFeatured),
        isBestseller: Boolean(formData.isBestseller),
        isNewRelease: Boolean(formData.isNewRelease),
        royaltyPercentage: formData.royaltyPercentage
          ? Number(formData.royaltyPercentage)
          : undefined,
        category: resolvedCategoryObjectId,
        author: finalAuthorId,
        coverImage: coverImageUrl || formData.coverImage.trim() || undefined,
      };

      // Royalty = MRP − printing − platform − delivery, calculated by the backend (royaltyPerCopy).
      // Books saved before these charges existed keep their stored percentage until they are filled in.
      const costs = readCosts(formData);
      if (hasCosts(costs)) {
        Object.assign(jsonPayload, costs);
      }

      await api.put(`/admin/books/${bookId}`, jsonPayload);
      await verifyBookWrite(bookId, jsonPayload);
      toast.success("Book updated successfully.");
      router.push("/admin/books");
    } catch (error) {
      const invalidLanguage = bookLanguageApiError(error);
      if (invalidLanguage) { setLanguageError(invalidLanguage); toast.error(invalidLanguage); return; }
      const message = mutationErrorMessage(error, "Could not update the book. Check the form and try again.");
      if (writeOutcomeUncertain(error)) setUnconfirmed(message);
      else toast.error(message);
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  if (fetching) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-[#0F3D3E]"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto text-[#0F3D3E]">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" asChild>
          <Link href="/admin/books" prefetch={false}>
            <ArrowLeft className="h-5 w-5 text-[#0F3D3E]" />
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-serif font-bold lg:text-3xl text-[#0F3D3E]">Edit Book</h1>
          <p className="text-sm text-[#5C6E6E] mt-1 font-sans">
            Update author attribution, details, pricing, stock, and marketing flags
          </p>
        </div>
      </div>

      {unconfirmed && <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
        <p>{unconfirmed}</p>
        <Link href="/admin/books" className="mt-2 inline-block font-semibold underline">Check saved books</Link>
      </div>}
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* AUTHOR ATTRIBUTION CARD */}
        <Card className="bg-white border border-[#E2E6DF] shadow-xs rounded-2xl overflow-hidden">
          <CardHeader className="p-6 bg-[#F8F9F7] border-b border-[#E2E6DF]">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="font-serif font-bold text-lg text-[#0F3D3E]">
                  Author Attribution & Details
                </CardTitle>
                <p className="text-xs text-[#5C6E6E] mt-0.5">
                  Specify whether this book is by a registered author, an external guest writer, or a new author profile.
                </p>
              </div>
              <span className="text-[10px] font-bold tracking-wider px-2 py-1 rounded bg-[#0F3D3E]/10 text-[#0F3D3E] uppercase">
                Required
              </span>
            </div>
          </CardHeader>
          <CardContent className="p-6 space-y-5">
            {/* Author Mode Switcher */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => setAuthorType("existing")}
                className={`flex items-center space-x-3 p-4 rounded-xl border-2 text-left transition-all cursor-pointer select-none ${
                  authorType === "existing"
                    ? "border-[#0F3D3E] bg-[#0F3D3E]/5 shadow-xs"
                    : "border-[#E2E6DF] bg-[#F8F9F7] hover:bg-white hover:border-[#0F3D3E]/40"
                }`}
              >
                <div
                  className={`h-4 w-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                    authorType === "existing" ? "border-[#0F3D3E]" : "border-[#5C6E6E]"
                  }`}
                >
                  {authorType === "existing" && <div className="h-2 w-2 rounded-full bg-[#0F3D3E]" />}
                </div>
                <div>
                  <span className="font-serif font-bold text-xs text-[#0F3D3E] block">
                    Existing Author
                  </span>
                  <span className="text-[10px] text-[#5C6E6E] block mt-0.5">
                    Select registered author
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setAuthorType("external")}
                className={`flex items-center space-x-3 p-4 rounded-xl border-2 text-left transition-all cursor-pointer select-none ${
                  authorType === "external"
                    ? "border-[#0F3D3E] bg-[#0F3D3E]/5 shadow-xs"
                    : "border-[#E2E6DF] bg-[#F8F9F7] hover:bg-white hover:border-[#0F3D3E]/40"
                }`}
              >
                <div
                  className={`h-4 w-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                    authorType === "external" ? "border-[#0F3D3E]" : "border-[#5C6E6E]"
                  }`}
                >
                  {authorType === "external" && <div className="h-2 w-2 rounded-full bg-[#0F3D3E]" />}
                </div>
                <div>
                  <span className="font-serif font-bold text-xs text-[#0F3D3E] block">
                    External / Guest Author
                  </span>
                  <span className="text-[10px] text-[#5C6E6E] block mt-0.5">
                    Unregistered or co-authors
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setAuthorType("new")}
                className={`flex items-center space-x-3 p-4 rounded-xl border-2 text-left transition-all cursor-pointer select-none ${
                  authorType === "new"
                    ? "border-[#0F3D3E] bg-[#0F3D3E]/5 shadow-xs"
                    : "border-[#E2E6DF] bg-[#F8F9F7] hover:bg-white hover:border-[#0F3D3E]/40"
                }`}
              >
                <div
                  className={`h-4 w-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                    authorType === "new" ? "border-[#0F3D3E]" : "border-[#5C6E6E]"
                  }`}
                >
                  {authorType === "new" && <div className="h-2 w-2 rounded-full bg-[#0F3D3E]" />}
                </div>
                <div>
                  <span className="font-serif font-bold text-xs text-[#0F3D3E] block">
                    New Author Account
                  </span>
                  <span className="text-[10px] text-[#5C6E6E] block mt-0.5">
                    Create new profile
                  </span>
                </div>
              </button>
            </div>

            {/* Dynamic Author Inputs */}
            {authorType === "existing" && (
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="existingAuthorSelect" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                    Select Registered Author *
                  </Label>
                  <span className="text-[11px] text-[#5C6E6E]">
                    {authorSearchQuery.trim().length < 2 ? "Type 2+ characters" : `${authorsList.length} matches`}
                  </span>
                </div>
                <Input
                  id="existingAuthorSearch"
                  placeholder="Search author name or email..."
                  value={authorSearchQuery}
                  onChange={(e) => {
                    setAuthorSearchQuery(e.target.value);
                    setSelectedAuthorId("");
                    setSelectedAuthorName("");
                  }}
                  className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl h-11 text-xs"
                />
                <Select
                  value={selectedAuthorId}
                  onValueChange={(val) => {
                    setSelectedAuthorId(val);
                    const found = authorsList.find((a) => (a._id) === val);
                    if (found) {
                      setSelectedAuthorName(found.name || "");
                      setFormData((prev) => ({ ...prev, authorName: found.name || "" }));
                    }
                  }}
                  disabled={authorSearchQuery.trim().length < 2 || fetchingAuthors || authorsList.length === 0}
                >
                  <SelectTrigger className="w-full bg-[#F8F9F7] border-[#E2E6DF] rounded-xl h-11 text-xs font-serif font-bold">
                    <SelectValue
                      placeholder={
                        authorSearchQuery.trim().length < 2
                          ? "Search before choosing an author"
                          : fetchingAuthors
                          ? "Searching authors..."
                          : authorsList.length === 0
                          ? "No matching authors found"
                          : "Choose an author..."
                      }
                    />
                  </SelectTrigger>
                  <SelectContent className="bg-white border-[#E2E6DF] max-h-72">
                    {authorsList.map((a) => (
                      <SelectItem key={a._id} value={a._id} className="text-xs py-2">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#0F3D3E]">{a.name}</span>
                          {a.email && <span className="text-[#5C6E6E] text-[11px]">({a.email})</span>}
                          {a.role === "author" ? (
                            <span className="px-1.5 py-0.5 text-[10px] bg-emerald-500/10 text-emerald-700 rounded-md font-semibold">
                              Author
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 text-[10px] bg-slate-500/10 text-slate-600 rounded-md">
                              {a.role || "User"}
                            </span>
                          )}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedAuthorId && selectedAuthorName && <p className="text-xs font-medium">Selected author: {selectedAuthorName}</p>}
                <p className="text-[11px] text-[#5C6E6E] pt-1">
                  The book will be linked to this registered author profile and show in their public author page.
                </p>
              </div>
            )}

            {authorType === "external" && (
              <div className="space-y-3 pt-2 border-t border-[#E2E6DF]">
                <div className="p-3 bg-blue-500/5 border border-blue-500/20 rounded-xl text-[11px] text-blue-800">
                  💡 External or guest authors will appear on the book cover and catalog without broken links to 404 pages.
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="externalAuthorName" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                    External / Guest Author Name *
                  </Label>
                  <Input
                    id="externalAuthorName"
                    placeholder="e.g. Dr Arjita Biswas and Pretesh Biswas"
                    value={externalAuthorName}
                    onChange={(e) => {
                      setExternalAuthorName(e.target.value);
                      setFormData((prev) => ({ ...prev, authorName: e.target.value }));
                    }}
                    className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-xs font-bold"
                    required
                  />
                </div>
              </div>
            )}

            {authorType === "new" && (
              <div className="space-y-4 pt-2 border-t border-[#E2E6DF]">
                <div className="p-3 bg-emerald-500/5 border border-emerald-500/20 rounded-xl text-[11px] text-emerald-800">
                  💡 A dedicated author profile and account will be created under this name with Author permissions.
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="newAuthorName" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                      Author Name *
                    </Label>
                    <Input
                      id="newAuthorName"
                      placeholder="e.g. Dr. A.P. Sharma"
                      value={newAuthorName}
                      onChange={(e) => setNewAuthorName(e.target.value)}
                      className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-xs font-bold"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="newAuthorEmail" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                      Author Email *
                    </Label>
                    <Input
                      id="newAuthorEmail"
                      type="email"
                      placeholder="e.g. author@example.com"
                      value={newAuthorEmail}
                      onChange={(e) => setNewAuthorEmail(e.target.value)}
                      className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-xs"
                      required
                    />
                  </div>
                </div>

              </div>
            )}
          </CardContent>
        </Card>

        {/* BOOK METADATA & DETAILS CARD */}
        <Card className="bg-white border border-[#E2E6DF] shadow-sm rounded-2xl">
          <CardHeader className="border-b border-[#E2E6DF] bg-[#F8F9F7]">
            <CardTitle className="font-serif font-bold text-lg text-[#0F3D3E]">
              Book Details & Metadata
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 space-y-6">
            <div className="space-y-2">
              <Label htmlFor="title" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                Book Title *
              </Label>
              <Input
                id="title"
                name="title"
                required
                value={formData.title}
                onChange={handleInputChange}
                className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-sm"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="description" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                Description *
              </Label>
              <Textarea
                id="description"
                name="description"
                required
                rows={5}
                value={formData.description}
                onChange={handleInputChange}
                className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-sm"
              />
            </div>

            <div className="grid gap-6 md:grid-cols-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="category" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                    Category *
                  </Label>
                  <button
                    type="button"
                    onClick={() => setAddCategoryModalOpen(true)}
                    className="text-[11px] font-bold text-[#8A6D1E] hover:text-[#0F3D3E] underline flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    <span>+ New Category</span>
                  </button>
                </div>
                <Select
                  value={resolveCategoryId(categoryOptions, formData.category) || formData.category}
                  disabled={fetchingCategories || categoryError}
                  onValueChange={(val) =>
                    setFormData((prev) => ({ ...prev, category: val }))
                  }
                >
                  <SelectTrigger id="category" className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-sm">
                    <SelectValue placeholder="Select Category" />
                  </SelectTrigger>
                  <SelectContent className="bg-white border-[#E2E6DF] max-h-72">
                    {categoryOptions.filter((category) => categoryIsActive(category) || category._id === formData.category).map((category) => (
                      <SelectItem key={category._id} value={category._id}>
                        {category.name}{!categoryIsActive(category) ? " (inactive)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {categoryError ? (
                  <p role="alert" className="text-xs text-rose-700">Could not load categories. <button type="button" className="underline" onClick={() => void reloadCategories()}>Retry</button></p>
                ) : !fetchingCategories && categoryOptions.filter(categoryIsActive).length === 0 ? (
                  <p className="text-xs text-[#5C6E6E]">No active categories. Create a category before publishing a book.</p>
                ) : null}
                {!fetchingCategories && formData.category && !resolveCategoryId(categoryOptions, formData.category) && (
                  <p role="alert" className="text-xs text-rose-700">Saved category {originalCategoryName || formData.category} is unavailable. Choose a category before saving.</p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="isbn" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                  ISBN
                </Label>
                <Input
                  id="isbn"
                  name="isbn"
                  value={formData.isbn}
                  onChange={handleInputChange}
                  className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-sm font-mono"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="status" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                  Status
                </Label>
                <Select
                  value={formData.status}
                  onValueChange={(val) =>
                    setFormData((prev) => ({ ...prev, status: val }))
                  }
                >
                  <SelectTrigger className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-sm font-bold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-white border-[#E2E6DF]">
                    <SelectItem value="published">Published (Active)</SelectItem>
                    <SelectItem value="draft">Draft</SelectItem>
                    <SelectItem value="archived">Archived</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-6 md:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="price" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                  Price (₹) *
                </Label>
                <Input
                  id="price"
                  name="price"
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={formData.price}
                  onChange={handleInputChange}
                  className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-sm font-bold font-mono"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="stock" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                  Stock *
                </Label>
                <Input
                  id="stock"
                  name="stock"
                  type="number"
                  min="0"
                  required
                  value={formData.stock}
                  onChange={handleInputChange}
                  className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-sm font-bold font-mono"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="format" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                  Format *
                </Label>
                <Select
                  value={formData.format}
                  onValueChange={(val) => setFormData((prev) => ({ ...prev, format: val }))}
                >
                  <SelectTrigger className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-sm font-bold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-white border-[#E2E6DF]">
                    <SelectItem value="paperback">Paperback</SelectItem>
                    <SelectItem value="hardcover">Hardcover</SelectItem>
                    <SelectItem value="ebook">E-book</SelectItem>
                    <SelectItem value="audiobook">Audiobook</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-6 md:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="discountPrice">Discount price (₹)</Label>
                <Input id="discountPrice" name="discountPrice" type="number" min="0" step="0.01"
                  value={formData.discountPrice} onChange={handleInputChange} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="reservedStock">Reserved stock</Label>
                <Input id="reservedStock" name="reservedStock" type="number" min="0" step="1"
                  value={formData.reservedStock} onChange={handleInputChange} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="royaltyPercentage">Legacy royalty percentage</Label>
                <Input id="royaltyPercentage" name="royaltyPercentage" type="number" min="0" max="100" step="0.01"
                  value={formData.royaltyPercentage} onChange={handleInputChange} />
              </div>
            </div>

            <RoyaltyCostFields
              mrp={formData.price}
              values={formData}
              currentPerCopy={savedRoyaltyPerCopy}
              onChange={(key, value) => setFormData((prev) => ({ ...prev, [key]: value }))}
            />

            <div className="grid gap-6 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="pages" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                  Number of Pages
                </Label>
                <Input
                  id="pages"
                  name="pages"
                  type="number"
                  min="1"
                  value={formData.pages}
                  onChange={handleInputChange}
                  placeholder="e.g. 250"
                  className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-sm font-bold font-mono"
                />
              </div>

              <BookLanguageField value={formData.language} serverError={languageError} onChange={(event) => { setLanguageError(undefined); handleInputChange(event); }} />
            </div>

            <div className="space-y-4 border border-[#E2E6DF] rounded-2xl p-5 bg-[#F8F9F7]">
              <h3 className="font-serif font-bold text-base text-[#0F3D3E]">
                Display & Marketing Badges
              </h3>
              <div className="grid gap-6 md:grid-cols-3">
                <div className="flex items-center justify-between space-x-2">
                  <Label htmlFor="isFeatured" className="flex flex-col space-y-1 cursor-pointer">
                    <span className="font-bold text-xs">Feature on Home</span>
                    <span className="font-normal text-[11px] text-[#5C6E6E]">Show in featured releases</span>
                  </Label>
                  <Switch
                    id="isFeatured"
                    checked={formData.isFeatured}
                    onCheckedChange={(checked) =>
                      setFormData((prev) => ({ ...prev, isFeatured: checked }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between space-x-2">
                  <Label htmlFor="isBestseller" className="flex flex-col space-y-1 cursor-pointer">
                    <span className="font-bold text-xs text-[#D4AF37]">Bestseller</span>
                    <span className="font-normal text-[11px] text-[#5C6E6E]">Add bestseller badge</span>
                  </Label>
                  <Switch
                    id="isBestseller"
                    checked={formData.isBestseller}
                    onCheckedChange={(checked) =>
                      setFormData((prev) => ({ ...prev, isBestseller: checked }))
                    }
                  />
                </div>

                <div className="flex items-center justify-between space-x-2">
                  <Label htmlFor="isNewRelease" className="flex flex-col space-y-1 cursor-pointer">
                    <span className="font-bold text-xs text-emerald-700">New Release</span>
                    <span className="font-normal text-[11px] text-[#5C6E6E]">Add new release badge</span>
                  </Label>
                  <Switch
                    id="isNewRelease"
                    checked={formData.isNewRelease}
                    onCheckedChange={(checked) =>
                      setFormData((prev) => ({ ...prev, isNewRelease: checked }))
                    }
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="coverImage" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                Cover Image URL
              </Label>
              <Input
                id="coverImage"
                name="coverImage"
                value={formData.coverImage}
                onChange={handleInputChange}
                placeholder="https://res.cloudinary.com/..."
                className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-sm font-mono"
              />
              <p className="text-[11px] text-[#5C6E6E]">
                Paste a direct cover image URL, or upload a new cover below to override it.
              </p>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                Cover Image (Upload New)
              </Label>
              <div className="flex items-center justify-center w-full">
                <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-[#E2E6DF] rounded-2xl cursor-pointer bg-[#F8F9F7] hover:bg-[#F0F2ED] transition-colors">
                  <div className="flex flex-col items-center justify-center pt-5 pb-6">
                    <Upload className="w-8 h-8 mb-2 text-[#5C6E6E]" />
                    <p className="mb-1 text-xs text-[#5C6E6E]">
                      <span className="font-bold text-[#0F3D3E]">Click to upload new cover</span> or drag and drop
                    </p>
                    <p className="text-[11px] text-[#5C6E6E]">
                      {imageFile ? imageFile.name : "Leave empty to retain current book cover"}
                    </p>
                  </div>
                  <input
                    type="file"
                    className="hidden"
                    accept="image/*"
                    onChange={handleImageChange}
                  />
                </label>
              </div>
            </div>

            <div className="flex justify-end pt-4">
              <Button
                type="submit"
                disabled={loading || Boolean(unconfirmed)}
                className="w-full sm:w-auto bg-[#0F3D3E] hover:bg-[#174C4D] text-[#D4AF37] border border-[#D4AF37]/50 font-serif font-bold h-12 px-8 rounded-xl shadow-xs"
              >
                {loading ? (
                  "Updating Book..."
                ) : (
                  <>
                    <Save className="w-4 h-4 mr-2 text-[#D4AF37]" />
                    Update Book Details
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>

      {/* Create Category Modal */}
      <Dialog open={addCategoryModalOpen} onOpenChange={setAddCategoryModalOpen}>
        <DialogContent className="max-w-md bg-white border-[#E2E6DF] rounded-2xl shadow-xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-serif font-bold text-[#0F3D3E]">
              Add New Category
            </DialogTitle>
            <DialogDescription className="text-xs text-[#5C6E6E]">
              Create a new book category. It will be permanently stored in your backend database.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateCategory} className="space-y-4 py-2">
            <div className="space-y-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                Category Name *
              </Label>
              <Input
                placeholder="e.g. Self-Help, Mythology, Science Fiction"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                className="border-[#E2E6DF] rounded-xl text-sm"
                required
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                Description (Optional)
              </Label>
              <Input
                placeholder="Short description of this category"
                value={newCategoryDescription}
                onChange={(e) => setNewCategoryDescription(e.target.value)}
                className="border-[#E2E6DF] rounded-xl text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddCategoryModalOpen(false)}
                className="border-[#E2E6DF]"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isCreatingCategory || !newCategoryName.trim()}
                className="bg-[#0F3D3E] text-white hover:bg-[#174C4D]"
              >
                {isCreatingCategory ? "Creating..." : "Save Category"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
