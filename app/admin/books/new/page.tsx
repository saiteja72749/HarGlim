"use client";

import { scheduleRequest } from "@/lib/schedule-request";
import { describeApiError, mutationErrorMessage, UnconfirmedWriteError, writeOutcomeUncertain } from "@/lib/api-error";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import api from "@/lib/api";
import { uploadImage } from "@/lib/image-upload";
import { ArrowLeft, Save, Upload, User, Plus, Search, Check, Loader2, X, RefreshCw } from "lucide-react";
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
import { createAuthorUser } from "@/lib/admin-authors";

import { createBackendCategory, fetchAllCategories } from "@/lib/categories";
import { categoryIsActive, resolveCategoryId } from "@/lib/category-data";
import { useBookCategories } from "@/hooks/use-book-categories";
import { isValidEmailAddress, normalizeEmailForStorage } from "@/lib/email";
import { hasCosts, readCosts, royaltyPercentFromCosts } from "@/lib/royalty";
import { bookLanguageApiError, bookLanguageError, normalizeBookLanguage } from "@/lib/book-language";
import { BookLanguageField } from "@/components/books/book-language-field";
import { adminBookRecord, verifyBookWrite } from "@/lib/admin-book-readback";
import { RoyaltyCostFields } from "@/components/books/royalty-cost-fields";

type AuthorType = "existing" | "new" | "external";

type AccountRef = string | { _id?: string; id?: string; name?: string; email?: string };
type AuthorAccount = {
  _id?: string; id?: string; name?: string; fullName?: string; authorName?: string; penName?: string;
  email?: string; role?: string; bio?: string; user?: AccountRef; userId?: AccountRef; authorId?: AccountRef;
  account?: AccountRef; profile?: { user?: AccountRef; userId?: AccountRef };
};
type AuthorOption = { _id: string; name: string; email: string; role: string; bio?: string };
const accountDetails = (value: AccountRef | undefined) => typeof value === "object" ? value : undefined;

const isObjectId = (value: unknown) => /^[0-9a-fA-F]{24}$/.test(String(value || ""));

const getAuthorUserId = (item: AuthorAccount) => {
  const linkedUser =
    item?.user ||
    item?.userId ||
    item?.authorId ||
    item?.account ||
    item?.profile?.user ||
    item?.profile?.userId;

  if (typeof linkedUser === "object" && linkedUser !== null) {
    return linkedUser._id || linkedUser.id || "";
  }

  return linkedUser || item?._id || item?.id || "";
};

const getAuthorName = (item: AuthorAccount) =>
  item?.name ||
  item?.fullName ||
  item?.authorName ||
  item?.penName ||
  accountDetails(item.user)?.name ||
  accountDetails(item.userId)?.name ||
  item?.email ||
  accountDetails(item.user)?.email ||
  accountDetails(item.userId)?.email ||
  "Registered Author";

const getAuthorEmail = (item: AuthorAccount) =>
  item?.email || accountDetails(item.user)?.email || accountDetails(item.userId)?.email || "";

const normalizeBookStatus = (status: string) => {
  const normalized = String(status || "").toLowerCase();
  if (normalized === "active" || normalized === "published") return "published";
  if (normalized === "archived") return "archived";
  return "draft";
};

export default function AddBookPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTitle = searchParams.get("title") || "";
  const initialAuthor = searchParams.get("author") || "";

  const [loading, setLoading] = useState(false);
  const submitting = useRef(false);
  const [languageError, setLanguageError] = useState<string>();
  const [unconfirmed, setUnconfirmed] = useState<string | null>(null);
  const [fetchingAuthors, setFetchingAuthors] = useState(false);
  const { categories: categoryOptions, loading: fetchingCategories, error: categoryError, reload: reloadCategories } = useBookCategories();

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
  const [imageFile, setImageFile] = useState<File | null>(null);

  // Author Selection State
  const [authorType, setAuthorType] = useState<AuthorType>("existing");
  const [authorsList, setAuthorsList] = useState<AuthorOption[]>([]);
  const [authorSearchQuery, setAuthorSearchQuery] = useState(initialAuthor);
  const [selectedAuthorId, setSelectedAuthorId] = useState<string>("");
  const [selectedAuthorName, setSelectedAuthorName] = useState<string>("");

  // Quick Create Author Modal State
  const [addAuthorModalOpen, setAddAuthorModalOpen] = useState(false);
  const [quickAuthorName, setQuickAuthorName] = useState("");
  const [quickAuthorEmail, setQuickAuthorEmail] = useState("");
  const [isCreatingQuickAuthor, setIsCreatingQuickAuthor] = useState(false);

  // New Author State
  const [newAuthorName, setNewAuthorName] = useState<string>("");
  const [newAuthorEmail, setNewAuthorEmail] = useState<string>("");

  // External Author State
  const [externalAuthorName, setExternalAuthorName] = useState<string>(initialAuthor);

  // Book Metadata State
  const [formData, setFormData] = useState({
    title: initialTitle,
    description: "",
    category: "",
    price: "",
    stock: "10",
    isbn: "",
    status: "published",
    format: "paperback",
    pages: "250",
    language: "",
    isFeatured: false,
    isBestseller: false,
    isNewRelease: false,
    printingCost: "",
    platformCharges: "",
    deliveryCharges: "",
  });

  // Fetch all registered & public authors immediately on mount
  const loadAllAuthors = useCallback(async () => {
    setFetchingAuthors(true);
    try {
      // Every author is a user with role "author": GET /admin/users (limit max 100).
      const resUsers = await api.get("/admin/users", {
        params: { role: "author", limit: 100 },
        cache: "no-store",
      });
      const list = resUsers?.data?.data?.users ?? resUsers?.data?.data;
      const combined = Array.isArray(list) ? list : [];

      const seen = new Set<string>();
      const parsed: AuthorOption[] = [];

      for (const item of combined) {
        if (!item) continue;
        const id = String(getAuthorUserId(item) || "");
        if (!id || seen.has(id)) continue;
        seen.add(id);

        parsed.push({
          _id: id,
          name: getAuthorName(item),
          email: getAuthorEmail(item),
          role: item.role || "author",
          bio: item.bio || "",
        });
      }

      parsed.sort((a, b) => a.name.localeCompare(b.name));
      setAuthorsList(parsed);

      if (initialAuthor) {
        const found = parsed.find(
          (a) =>
            a.name.toLowerCase() === initialAuthor.toLowerCase() ||
            (a.email && a.email.toLowerCase() === initialAuthor.toLowerCase())
        );
        if (found) {
          setSelectedAuthorId((current) => current || found._id);
          setSelectedAuthorName((current) => current || found.name);
        }
      }
    } catch (err) {
      console.warn("Failed to load authors:", describeApiError(err));
    } finally {
      setFetchingAuthors(false);
    }
  }, [initialAuthor, setAuthorsList, setSelectedAuthorId, setSelectedAuthorName]);

  useEffect(() => scheduleRequest(loadAllAuthors), [loadAllAuthors]);

  // Background search to pull any authors matching query not in initial page
  useEffect(() => {
    const query = authorSearchQuery.trim();
    if (authorType !== "existing" || query.length < 2) return;

    const controller = new AbortController();
    const timeoutId = window.setTimeout(async () => {
      try {
        const { data } = await api.get("/admin/users", {
          params: { role: "author", search: query, limit: 20 },
          cache: "no-store",
          signal: controller.signal,
        });
        const userList =
          data?.data?.users ||
          data?.users ||
          (Array.isArray(data?.data) ? data.data : []) ||
          (Array.isArray(data) ? data : []);

        if (Array.isArray(userList) && userList.length > 0) {
          setAuthorsList((prev) => {
            const existingIds = new Set(prev.map((a) => a._id));
            const newAuthors = userList
              .filter((u: AuthorAccount) => !existingIds.has(String(u._id || u.id)))
              .map((u: AuthorAccount) => ({
                _id: String(u._id || u.id),
                name: getAuthorName(u),
                email: getAuthorEmail(u),
                role: "author",
              }));
            if (newAuthors.length === 0) return prev;
            return [...prev, ...newAuthors].sort((a, b) => a.name.localeCompare(b.name));
          });
        }
      } catch (caughtError) {
        const err = describeApiError(caughtError);
        if (err.name !== "CanceledError" && err.name !== "AbortError") {
          console.warn("Failed to search authors:", describeApiError(err));
        }
      }
    }, 400);

    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [authorSearchQuery, authorType]);

  // Quick Create Author Handler
  const handleQuickCreateAuthor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickAuthorName.trim()) {
      toast.error("Please enter the author's name.");
      return;
    }

    setIsCreatingQuickAuthor(true);
    try {
      const normalizedEmail = quickAuthorEmail.trim() ? normalizeEmailForStorage(quickAuthorEmail) : "";
      if (!normalizedEmail || !isValidEmailAddress(normalizedEmail)) {
        toast.error("Please enter a valid author email address.");
        setIsCreatingQuickAuthor(false);
        return;
      }

      const emailToUse = normalizedEmail;

      const adminUserRes = await createAuthorUser({
        name: quickAuthorName.trim(),
        email: emailToUse,
      });

      const uData =
        adminUserRes?.data?.data?.user ||
        adminUserRes?.data?.user ||
        adminUserRes?.data?.data ||
        adminUserRes?.data;
      const newId = uData?._id || uData?.id;

      if (!newId) {
        throw new Error("Could not retrieve account ID for newly created author.");
      }

      const newAuthorObj = {
        _id: String(newId),
        name: quickAuthorName.trim(),
        email: emailToUse,
        role: "author",
      };

      setAuthorsList((prev) => [newAuthorObj, ...prev.filter((a) => a._id !== String(newId))]);
      setSelectedAuthorId(String(newId));
      setSelectedAuthorName(quickAuthorName.trim());
      setAuthorType("existing");
      setAuthorSearchQuery("");
      setAddAuthorModalOpen(false);
      setQuickAuthorName("");
      setQuickAuthorEmail("");

      toast.success(`Author "${quickAuthorName.trim()}" created and selected! ✍️`);
    } catch (caughtError) {
      const err = describeApiError(caughtError);
      console.error("Failed to create author:", describeApiError(err));
      toast.error(err.response?.data?.message || err.message || "Failed to create author.");
    } finally {
      setIsCreatingQuickAuthor(false);
    }
  };

  // Filtered authors list based on user search/filter
  const filteredAuthors = authorsList.filter((a) => {
    if (!authorSearchQuery.trim()) return true;
    const q = authorSearchQuery.toLowerCase().trim();
    return (
      a.name.toLowerCase().includes(q) ||
      (a.email && a.email.toLowerCase().includes(q))
    );
  });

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

    if (!formData.description.trim()) {
      toast.error("Please enter a book description.");
      return;
    }

    if (fetchingCategories || categoryError || !resolveCategoryId(categoryOptions, formData.category)) {
      toast.error("Load categories and select a valid book category before saving.");
      return;
    }

    if (!formData.price || Number(formData.price) <= 0) {
      toast.error("Please enter a valid price.");
      return;
    }

    if (!formData.pages || Number(formData.pages) <= 0) {
      toast.error("Number of Pages is required.");
      return;
    }

    if (!formData.format) {
      toast.error("Please select a book format.");
      return;
    }

    const invalidLanguage = bookLanguageError(formData.language);
    if (invalidLanguage) { toast.error(invalidLanguage); return; }
    setLanguageError(undefined);
    submitting.current = true;
    setLoading(true);

    try {
      // 1. RESOLVE OR CREATE AUTHOR ACCOUNT
      let finalAuthorId: string | null = null;

      if (authorType === "existing") {
        if (!selectedAuthorId) {
          toast.error("Please select an existing author from the dropdown.");
          setLoading(false);
          return;
        }
        finalAuthorId = selectedAuthorId;
      } else {
        // "new" or "external" author — create an author account under that name
        const targetName = (authorType === "new" ? newAuthorName : externalAuthorName).trim();
        if (!targetName) {
          toast.error("Please enter the author's name.");
          setLoading(false);
          return;
        }

        // Check if an existing author matches this exact name or email
        const normalizedAuthorEmail =
          newAuthorEmail.trim()
            ? normalizeEmailForStorage(newAuthorEmail)
            : "";
        if (!normalizedAuthorEmail) {
          toast.error("Please enter the author's email address.");
          setLoading(false);
          return;
        }
        if (normalizedAuthorEmail && !isValidEmailAddress(normalizedAuthorEmail)) {
          toast.error("Please enter a valid author email address.");
          setLoading(false);
          return;
        }

        const existingByNameOrEmail = authorsList.find((a) => {
          const nameMatches = a.name?.toLowerCase().trim() === targetName.toLowerCase();
          const emailMatches =
            normalizedAuthorEmail &&
            normalizeEmailForStorage(a.email || "").toLowerCase() === normalizedAuthorEmail.toLowerCase();
          return nameMatches || emailMatches;
        });

        if (existingByNameOrEmail && isObjectId(existingByNameOrEmail._id)) {
          finalAuthorId = existingByNameOrEmail._id;
          // Ensure role is author
          await api.patch(`/admin/users/${finalAuthorId}`, { role: "author" });
        } else {
          const emailToUse = normalizedAuthorEmail;

          toast.loading(`Creating author account for "${targetName}"...`, { id: "create-author" });

          try {
            // First try dedicated admin user creation API: POST /api/admin/users
            let newUserId: string | null = null;
            try {
              const adminUserRes = await createAuthorUser({
                name: targetName,
                email: emailToUse,
              });
              const uData =
                adminUserRes?.data?.data?.user ||
                adminUserRes?.data?.user ||
                adminUserRes?.data?.data ||
                adminUserRes?.data;
              newUserId = uData?._id || uData?.id;
            } catch (caughtError) {
              const adminErr = describeApiError(caughtError);
              if (adminErr?.response?.status === 409) {
                throw adminErr;
              }
              throw adminErr;
            }

            if (!newUserId) {
              throw new Error("Could not retrieve account ID for newly created author.");
            }

            finalAuthorId = newUserId;
            toast.success(`Author account created for "${targetName}"!`, { id: "create-author" });
          } catch (caughtError) {
            const regErr = describeApiError(caughtError);
            console.warn("Author registration check/fallback:", describeApiError(regErr));
            // If already registered by email, look up existing user
            const lookup = await api.get("/admin/users", {
              params: { role: "author", search: emailToUse, limit: 20 },
            }).catch(() => null);
            const foundUser = lookup?.data?.data?.users?.find(
              (u: AuthorAccount) => normalizeEmailForStorage(u.email || "").toLowerCase() === emailToUse.toLowerCase()
            );

            if (foundUser?._id) {
              finalAuthorId = foundUser._id;
              await api.patch(`/admin/users/${finalAuthorId}/role`, { role: "author" }).catch(() => null);
              toast.success(`Connected to existing author profile: ${targetName}`, { id: "create-author" });
            } else {
              toast.dismiss("create-author");
              throw new Error(
                regErr?.response?.data?.message ||
                  regErr?.message ||
                  "Failed to create author account. Please check author details."
              );
            }
          }
        }
      }

      if (!finalAuthorId || !isObjectId(finalAuthorId)) {
        toast.error("A valid author user ID could not be determined.");
        setLoading(false);
        return;
      }

      // 2. IMAGE UPLOAD HANDLING (IF COVER IMAGE FILE ATTACHED)
      let coverImageUrl: string | undefined;
      if (imageFile) {
        try {
          coverImageUrl = await uploadImage(imageFile);
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "The cover could not upload.");
          return;
        }
      }

      // 3. CONSTRUCT STRICT JSON PAYLOAD FOR BACKEND SPECIFICATIONS
      const numericPrice = Number(formData.price) || 0;
      const targetAuthorDisplayName = (
        authorType === "new"
          ? newAuthorName
          : authorType === "external"
          ? externalAuthorName
          : (authorsList.find((a) => (a._id) === finalAuthorId)?.name || "")
      ).trim();

      // Resolve category to a valid 24-character ObjectId to prevent Mongoose CastError
      const resolvedCategoryObjectId = resolveCategoryId(await fetchAllCategories(true), formData.category);

      if (!resolvedCategoryObjectId) throw new Error("The selected category is unavailable. Refresh categories and select again.");

      const jsonPayload: Record<string, unknown> & { title: string; status: string; language?: string } = {
        title: formData.title.trim(),
        authorName: targetAuthorDisplayName || undefined,
        description: formData.description.trim(),
        author: finalAuthorId, // Selected author user ID (never falls back to admin)
        mrp: numericPrice,
        price: numericPrice, // Synchronized compatibility alias matching mrp
        stock: Number(formData.stock) || 0,
        isbn: formData.isbn.trim() || undefined,
        status: normalizeBookStatus(formData.status),
        format: formData.format || "paperback",
        pages: formData.pages ? Number(formData.pages) : 250,
        language: normalizeBookLanguage(formData.language),
        isFeatured: Boolean(formData.isFeatured),
        isBestseller: Boolean(formData.isBestseller),
        isNewRelease: Boolean(formData.isNewRelease),
        // Royalty = MRP − printing − platform − delivery. The backend calculates royaltyPerCopy
        // from these charges; a percentage is only sent for a book saved without any charges.
        ...readCosts(formData),
        ...(hasCosts(readCosts(formData))
          ? {}
          : { royaltyPercentage: royaltyPercentFromCosts(numericPrice, readCosts(formData)) }),
      };

      if (resolvedCategoryObjectId) {
        jsonPayload.category = resolvedCategoryObjectId;
      }

      if (coverImageUrl) {
        jsonPayload.coverImage = coverImageUrl;
      }

      const { data } = await api.post("/admin/books", jsonPayload);
      const createdBook = adminBookRecord(data);
      const id = createdBook._id ?? createdBook.id;
      if (typeof id !== "string" || !id) throw new UnconfirmedWriteError("The API acknowledged the create request without returning a book ID. Check saved books before creating another.");
      if (jsonPayload.status === "published" && createdBook.status === "draft") {
        try {
          await api.put(`/admin/books/${encodeURIComponent(id)}`, { status: "published" });
        } catch (cause) {
          throw new UnconfirmedWriteError("The book was created, but publication could not be confirmed. Check its status in Admin.", { cause });
        }
      }
      await verifyBookWrite(id, jsonPayload);
      toast.success(jsonPayload.status === "published" ? "Book created and published." : "Book created.");
      router.push("/admin/books");
    } catch (error) {
      const invalidLanguage = bookLanguageApiError(error);
      if (invalidLanguage) { setLanguageError(invalidLanguage); toast.error(invalidLanguage); return; }
      const message = mutationErrorMessage(error, "Could not create the book. Check the form and try again.");
      if (writeOutcomeUncertain(error)) setUnconfirmed(message);
      else toast.error(message);
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto text-[#0F3D3E] font-sans">
      
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" asChild>
          <Link href="/admin/books" prefetch={false}>
            <ArrowLeft className="h-5 w-5 text-[#0F3D3E]" />
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-serif font-bold lg:text-3xl text-[#0F3D3E]">
            Add New Book
          </h1>
          <p className="text-sm text-[#5C6E6E] mt-0.5">
            Add a new publication entry with flexible author selection
          </p>
        </div>
      </div>

      {unconfirmed && <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
        <p>{unconfirmed}</p>
        <Link href="/admin/books" className="mt-2 inline-block font-semibold underline">Check saved books</Link>
      </div>}
      <form onSubmit={handleSubmit} className="space-y-6">
        
        {/* ------------------------------------------------------------------ */}
        {/* 1. AUTHOR SELECTION SECTION */}
        {/* ------------------------------------------------------------------ */}
        <Card className="bg-white border border-[#E2E6DF] shadow-xs rounded-2xl overflow-hidden">
          <CardHeader className="p-6 bg-[#F8F9F7] border-b border-[#E2E6DF]">
            <CardTitle className="font-serif font-bold text-lg text-[#0F3D3E] flex items-center gap-2">
              <User className="h-5 w-5 text-[#D4AF37]" />
              <span>Author Information</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-6 space-y-6">
            
            {/* Author Type Radio Selector */}
            <div className="space-y-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                Select Author Type *
              </Label>
              
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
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
                  <span className="font-serif font-bold text-xs text-[#0F3D3E]">
                    Existing Author
                  </span>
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
                  <span className="font-serif font-bold text-xs text-[#0F3D3E]">
                    New Author
                  </span>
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
                  <span className="font-serif font-bold text-xs text-[#0F3D3E]">
                    External Author
                  </span>
                </button>
              </div>
            </div>

            {/* Dynamic Input Views Based on Selection */}
            {authorType === "existing" && (
              <div className="space-y-4 pt-2">
                {/* Header with counter and Quick New Author action */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Label htmlFor="existingAuthorSelect" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                      Select Registered Author *
                    </Label>
                    <p className="text-[11px] text-[#5C6E6E] mt-0.5">
                      {fetchingAuthors
                        ? "Loading authors catalog..."
                        : `${authorsList.length} registered author${authorsList.length === 1 ? "" : "s"} available`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => loadAllAuthors()}
                      disabled={fetchingAuthors}
                      title="Reload authors list"
                      className="h-8 px-2 text-[#5C6E6E] hover:text-[#0F3D3E]"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${fetchingAuthors ? "animate-spin" : ""}`} />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setQuickAuthorName(authorSearchQuery.trim());
                        setAddAuthorModalOpen(true);
                      }}
                      className="h-8 border-[#0F3D3E]/30 text-[#0F3D3E] hover:bg-[#0F3D3E]/5 text-xs font-semibold rounded-lg flex items-center gap-1.5"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>+ New Author</span>
                    </Button>
                  </div>
                </div>

                {/* Search / Filter Input */}
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5C6E6E]" />
                  <Input
                    id="existingAuthorSearch"
                    placeholder="Search or filter authors by name or email..."
                    value={authorSearchQuery}
                    onChange={(e) => setAuthorSearchQuery(e.target.value)}
                    className="pl-9 pr-8 bg-[#F8F9F7] border-[#E2E6DF] rounded-xl h-10 text-xs"
                  />
                  {authorSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setAuthorSearchQuery("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#5C6E6E] hover:text-[#0F3D3E]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Author Dropdown Selector */}
                <Select
                  value={selectedAuthorId}
                  onValueChange={(val) => {
                    setSelectedAuthorId(val);
                    const found = authorsList.find((a) => (a._id) === val);
                    if (found) {
                      setSelectedAuthorName(found.name || "");
                    }
                  }}
                  disabled={fetchingAuthors && authorsList.length === 0}
                >
                  <SelectTrigger className="w-full bg-[#F8F9F7] border-[#E2E6DF] rounded-xl h-11 text-xs font-serif font-bold">
                    <SelectValue
                      placeholder={
                        fetchingAuthors && authorsList.length === 0
                          ? "Loading authors..."
                          : authorsList.length === 0
                          ? "No authors found in system"
                          : `Choose an author (${filteredAuthors.length} available)...`
                      }
                    />
                  </SelectTrigger>
                  <SelectContent className="bg-white border-[#E2E6DF] max-h-72">
                    {filteredAuthors.length === 0 ? (
                      <div className="p-3 text-center text-xs text-[#5C6E6E]">
                        No matching authors found
                      </div>
                    ) : (
                      filteredAuthors.map((a) => (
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
                      ))
                    )}
                  </SelectContent>
                </Select>

                {/* If filtered list has no matches, offer quick creation */}
                {authorSearchQuery.trim() && filteredAuthors.length === 0 && (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl flex items-center justify-between gap-3 text-xs text-amber-900">
                    <p>
                      Author &ldquo;<strong>{authorSearchQuery}</strong>&rdquo; not found.
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setQuickAuthorName(authorSearchQuery.trim());
                        setAddAuthorModalOpen(true);
                      }}
                      className="bg-[#0F3D3E] text-white hover:bg-[#0F3D3E]/90 text-xs shrink-0"
                    >
                      <Plus className="h-3.5 w-3.5 mr-1" />
                      Create &ldquo;{authorSearchQuery.trim()}&rdquo;
                    </Button>
                  </div>
                )}

                {/* Selected Author Confirmation Badge */}
                {selectedAuthorId && (
                  <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-emerald-700 shrink-0" />
                      <div>
                        <span className="text-emerald-900 font-bold">Selected Author: </span>
                        <span className="text-[#0F3D3E] font-medium font-serif font-bold">
                          {authorsList.find((a) => (a._id) === selectedAuthorId)?.name || selectedAuthorName}
                        </span>
                        {authorsList.find((a) => (a._id) === selectedAuthorId)?.email && (
                          <span className="text-[#5C6E6E] text-[11px] ml-1.5">
                            ({authorsList.find((a) => (a._id) === selectedAuthorId)?.email})
                          </span>
                        )}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSelectedAuthorId("");
                        setSelectedAuthorName("");
                      }}
                      className="h-7 text-xs text-red-600 hover:text-red-700 hover:bg-red-50 px-2"
                    >
                      Clear
                    </Button>
                  </div>
                )}

                <p className="text-[11px] text-[#5C6E6E]">
                  The book will be linked to this author profile and will display under their name in public catalogs and royalties.
                </p>
              </div>
            )}

            {authorType === "new" && (
              <div className="space-y-4 pt-2 border-t border-[#E2E6DF]">
                <div className="p-3 bg-emerald-500/5 border border-emerald-500/20 rounded-xl text-[11px] text-emerald-800">
                  💡 A new author user account will be automatically created under this name with Author role permissions, and the book will be directly assigned to their author ID.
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

            {authorType === "external" && (
              <div className="space-y-3 pt-2 border-t border-[#E2E6DF]">
                <div className="p-3 bg-blue-500/5 border border-blue-500/20 rounded-xl text-[11px] text-blue-800">
                  Provide the external author&apos;s real email address to create their account and send an invitation.
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="externalAuthorName" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                    External / Guest Author Name *
                  </Label>
                  <Input
                    id="externalAuthorName"
                    placeholder="e.g. Leo Tolstoy"
                    value={externalAuthorName}
                    onChange={(e) => setExternalAuthorName(e.target.value)}
                    className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-xs font-bold"
                    required
                  />
                  <Label htmlFor="externalAuthorEmail">Author Email *</Label>
                  <Input id="externalAuthorEmail" type="email" value={newAuthorEmail} onChange={(e) => setNewAuthorEmail(e.target.value)} required />
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ------------------------------------------------------------------ */}
        {/* 2. BOOK METADATA & DETAILS */}
        {/* ------------------------------------------------------------------ */}
        <Card className="bg-white border border-[#E2E6DF] shadow-xs rounded-2xl overflow-hidden">
          <CardHeader className="p-6 bg-[#F8F9F7] border-b border-[#E2E6DF]">
            <CardTitle className="font-serif font-bold text-lg text-[#0F3D3E]">
              Book Details & Pricing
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
                placeholder="e.g. The Art of Modern Leadership"
                value={formData.title}
                onChange={handleInputChange}
                className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-xs font-bold"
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
                rows={4}
                placeholder="Write a compelling description for the book catalog..."
                value={formData.description}
                onChange={handleInputChange}
                className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-xs"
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
                  onValueChange={(val) => setFormData((prev) => ({ ...prev, category: val }))}
                >
                  <SelectTrigger id="category" className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-xs font-bold">
                    <SelectValue placeholder={fetchingCategories ? "Loading categories..." : "Select Category"} />
                  </SelectTrigger>
                  <SelectContent className="bg-white border-[#E2E6DF] max-h-72">
                    {categoryOptions.filter(categoryIsActive).map((category) => (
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
              </div>

              <div className="space-y-2">
                <Label htmlFor="isbn" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                  ISBN
                </Label>
                <Input
                  id="isbn"
                  name="isbn"
                  placeholder="e.g. 978-3-16-148410-0"
                  value={formData.isbn}
                  onChange={handleInputChange}
                  className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-xs font-mono"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="status" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                  Status
                </Label>
                <Select
                  value={formData.status}
                  onValueChange={(val) => setFormData((prev) => ({ ...prev, status: val }))}
                >
                  <SelectTrigger className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-xs font-bold">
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
                  required
                  placeholder="e.g. 499"
                  value={formData.price}
                  onChange={handleInputChange}
                  className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-xs font-mono font-bold"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="stock" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                  Initial Stock *
                </Label>
                <Input
                  id="stock"
                  name="stock"
                  type="number"
                  min="0"
                  required
                  value={formData.stock}
                  onChange={handleInputChange}
                  className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-xs font-mono font-bold"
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
                  <SelectTrigger className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-xs font-bold">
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

            <RoyaltyCostFields
              mrp={formData.price}
              values={formData}
              onChange={(key, value) => setFormData((prev) => ({ ...prev, [key]: value }))}
            />

            <div className="grid gap-6 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="pages" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                  Number of Pages *
                </Label>
                <Input
                  id="pages"
                  name="pages"
                  type="number"
                  min="1"
                  required
                  placeholder="e.g. 250"
                  value={formData.pages}
                  onChange={handleInputChange}
                  className="bg-[#F8F9F7] border-[#E2E6DF] rounded-xl text-xs font-mono font-bold"
                />
              </div>

              <BookLanguageField value={formData.language} serverError={languageError} onChange={(event) => { setLanguageError(undefined); handleInputChange(event); }} />
            </div>

            <div className="space-y-4 border border-[#E2E6DF] rounded-2xl p-5 bg-[#F8F9F7]">
              <h3 className="font-serif font-bold text-sm text-[#0F3D3E]">
                Display & Marketing Flags
              </h3>
              <div className="grid gap-6 md:grid-cols-3">
                <div className="flex items-center justify-between space-x-2">
                  <Label htmlFor="isFeatured" className="flex flex-col space-y-1 cursor-pointer">
                    <span className="font-bold text-xs">Feature on Home</span>
                    <span className="font-normal text-[11px] text-[#5C6E6E]">Show in hero carousel</span>
                  </Label>
                  <Switch
                    id="isFeatured"
                    checked={formData.isFeatured}
                    onCheckedChange={(checked) => setFormData((prev) => ({ ...prev, isFeatured: checked }))}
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
                    onCheckedChange={(checked) => setFormData((prev) => ({ ...prev, isBestseller: checked }))}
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
                    onCheckedChange={(checked) => setFormData((prev) => ({ ...prev, isNewRelease: checked }))}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                Cover Image (Upload)
              </Label>
              <div className="flex items-center justify-center w-full">
                <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-[#E2E6DF] rounded-2xl cursor-pointer bg-[#F8F9F7] hover:bg-[#F0F2ED] transition-colors">
                  <div className="flex flex-col items-center justify-center pt-5 pb-6">
                    <Upload className="w-8 h-8 mb-2 text-[#5C6E6E]" />
                    <p className="mb-1 text-xs text-[#5C6E6E]">
                      <span className="font-bold text-[#0F3D3E]">Click to upload cover image</span> or drag and drop
                    </p>
                    <p className="text-[11px] text-[#5C6E6E]">
                      {imageFile ? imageFile.name : "JPG, PNG, WebP image formats"}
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
                className="w-full sm:w-auto bg-[#0F3D3E] hover:bg-[#174C4D] text-[#D4AF37] border border-[#D4AF37]/50 font-serif font-bold h-12 px-8 rounded-xl shadow-xs gap-2 text-xs"
              >
                {loading ? (
                  "Publishing Book..."
                ) : (
                  <>
                    <Save className="w-4 h-4 text-[#D4AF37]" />
                    Save & Publish Book
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>

      {/* Quick Create Author Modal */}
      <Dialog open={addAuthorModalOpen} onOpenChange={setAddAuthorModalOpen}>
        <DialogContent className="max-w-md bg-white border-[#E2E6DF] rounded-2xl shadow-xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-serif font-bold text-[#0F3D3E]">
              Add New Author
            </DialogTitle>
            <DialogDescription className="text-xs text-[#5C6E6E]">
              Create an author account and select it for this book. Email is optional.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleQuickCreateAuthor} className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="quickAuthorName" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                Author Name *
              </Label>
              <Input
                id="quickAuthorName"
                placeholder="e.g. Dr. A.P. Sharma"
                value={quickAuthorName}
                onChange={(e) => setQuickAuthorName(e.target.value)}
                className="border-[#E2E6DF] rounded-xl text-sm"
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="quickAuthorEmail" className="text-xs font-bold uppercase tracking-wider text-[#0F3D3E]">
                Email *
              </Label>
              <Input
                id="quickAuthorEmail"
                type="email"
                placeholder="author@example.com"
                value={quickAuthorEmail}
                onChange={(e) => setQuickAuthorEmail(e.target.value)}
                className="border-[#E2E6DF] rounded-xl text-xs"
              />
              <p className="text-[11px] text-[#5C6E6E]">
                Use the author&apos;s real email address so they can receive their account invitation.
              </p>
            </div>


            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddAuthorModalOpen(false)}
                className="border-[#E2E6DF]"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isCreatingQuickAuthor || !quickAuthorName.trim()}
                className="bg-[#0F3D3E] text-white hover:bg-[#174C4D] gap-2"
              >
                {isCreatingQuickAuthor && <Loader2 className="h-4 w-4 animate-spin" />}
                {isCreatingQuickAuthor ? "Creating..." : "Create Author"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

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
