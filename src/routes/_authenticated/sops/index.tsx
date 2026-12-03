import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useUserPermissions } from "../../../lib/permissions";
import {
  BookOpen,
  Search,
  Download,
  CheckCircle2,
  Building2,
  FileText,
  Upload,
  ChevronRight,
  Layers,
  LayoutGrid,
  List,
  Sparkles,
  ShieldCheck,
} from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/sops/")({
  component: SopsIndexPage,
});

function SopsIndexPage() {
  const permissions = useUserPermissions();
  const queryClient = useQueryClient();

  const [search, setSearch] = React.useState("");
  const [selectedCategory, setSelectedCategory] = React.useState<string>("");
  const [selectedDepartment, setSelectedDepartment] = React.useState<string>("");
  const [selectedStatus, setSelectedStatus] = React.useState<string>("");
  const [viewMode, setViewMode] = React.useState<"grid" | "table">("grid");
  const [ackModalSop, setAckModalSop] = React.useState<any | null>(null);
  const [ackRemarks, setAckRemarks] = React.useState("");
  const [showAddModal, setShowAddModal] = React.useState(false);
  const [selectedDocxFile, setSelectedDocxFile] = React.useState<File | null>(null);

  const initialSopForm = {
    title: "",
    categoryId: 1,
    categoryName: "Clinical & Inpatient Care",
    department: "",
    version: "1.0",
    description: "",
    preparedBy: "",
    reviewedBy: "",
    approvedBy: "Medical Superintendent",
    complianceStandards: "NABH 5th Edition",
    confidentiality: "internal" as "public" | "internal" | "confidential",
  };

  // Form state for uploading new SOP
  const [newSopForm, setNewSopForm] = React.useState(initialSopForm);

  // Fetch Summary
  const { data: summary } = useQuery({
    queryKey: ["sops-summary"],
    queryFn: async () => {
      const res = await fetch("/api/sops/summary");
      if (!res.ok) throw new Error("Failed to fetch SOP summary");
      return res.json();
    },
  });

  // Fetch Categories
  const { data: categories = [] } = useQuery({
    queryKey: ["sops-categories"],
    queryFn: async () => {
      const res = await fetch("/api/sops/categories");
      if (!res.ok) throw new Error("Failed to fetch categories");
      return res.json();
    },
  });

  // Fetch SOPs list
  const { data: sopsData, isLoading, refetch } = useQuery({
    queryKey: ["sops-list", search, selectedCategory, selectedDepartment, selectedStatus],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (selectedCategory) params.set("category", selectedCategory);
      if (selectedDepartment) params.set("department", selectedDepartment);
      if (selectedStatus) params.set("status", selectedStatus);
      params.set("pageSize", "100");

      const res = await fetch(`/api/sops?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to fetch SOPs");
      return res.json();
    },
  });

  const sopsList = Array.isArray(sopsData) ? sopsData : sopsData?.data || [];

  // Acknowledge Mutation
  const acknowledgeMutation = useMutation({
    mutationFn: async ({ sopId, remarks }: { sopId: number; remarks: string }) => {
      const res = await fetch(`/api/sops/${sopId}/acknowledge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ remarks }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Acknowledgement failed");
      return data;
    },
    onSuccess: () => {
      toast.success("SOP acknowledgement logged successfully!");
      setAckModalSop(null);
      setAckRemarks("");
      queryClient.invalidateQueries({ queryKey: ["sops-list"] });
      queryClient.invalidateQueries({ queryKey: ["sops-summary"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to record acknowledgement");
    },
  });

  // Upload & Create SOP Mutation (.docx -> PDF saved in MinIO)
  const createSopMutation = useMutation({
    mutationFn: async ({
      payload,
      file,
    }: {
      payload: typeof newSopForm;
      file: File;
    }) => {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("title", payload.title);
      formData.append("categoryId", String(payload.categoryId));
      formData.append("categoryName", payload.categoryName);
      if (payload.department) formData.append("department", payload.department);
      if (payload.version) formData.append("version", payload.version);
      if (payload.description) formData.append("description", payload.description);
      if (payload.preparedBy) formData.append("preparedBy", payload.preparedBy);
      if (payload.reviewedBy) formData.append("reviewedBy", payload.reviewedBy);
      if (payload.approvedBy) formData.append("approvedBy", payload.approvedBy);
      if (payload.complianceStandards) {
        formData.append("complianceStandards", payload.complianceStandards);
      }
      formData.append("confidentiality", payload.confidentiality);

      const res = await fetch("/api/sops", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to upload SOP");
      return data;
    },
    onSuccess: (data) => {
      toast.success(`SOP ${data.sopNumber} converted to PDF and saved to MinIO!`);
      setShowAddModal(false);
      setSelectedDocxFile(null);
      setNewSopForm(initialSopForm);
      queryClient.invalidateQueries({ queryKey: ["sops-list"] });
      queryClient.invalidateQueries({ queryKey: ["sops-summary"] });
      queryClient.invalidateQueries({ queryKey: ["sops-categories"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to upload SOP");
    },
  });

  const handleSelectDocx = (file: File | null) => {
    if (!file) {
      setSelectedDocxFile(null);
      return;
    }
    if (!/\.docx$/i.test(file.name)) {
      toast.error("Only .docx Word documents are supported for SOP upload.");
      return;
    }
    setSelectedDocxFile(file);
    if (!newSopForm.title.trim()) {
      const derivedTitle = file.name
        .replace(/\.docx$/i, "")
        .replace(/_/g, " ")
        .trim();
      setNewSopForm((prev) => ({ ...prev, title: derivedTitle }));
    }
  };

  // Unique departments for filter
  const departments = React.useMemo(() => {
    const set = new Set<string>();
    sopsList.forEach((s: any) => {
      if (s.department) set.add(s.department);
    });
    return Array.from(set).sort();
  }, [sopsList]);

  // Color helper for categories
  const getCategoryBadgeClass = (categoryName: string) => {
    const lower = categoryName.toLowerCase();
    if (lower.includes("medication") || lower.includes("pharmacy")) {
      return "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20";
    }
    if (lower.includes("critical") || lower.includes("theatre") || lower.includes("icu")) {
      return "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20";
    }
    if (lower.includes("infection") || lower.includes("hygiene")) {
      return "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20";
    }
    if (lower.includes("safety") || lower.includes("emergency") || lower.includes("disaster")) {
      return "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20";
    }
    if (lower.includes("facility") || lower.includes("engineering")) {
      return "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-500/20";
    }
    if (lower.includes("records") || lower.includes("administration")) {
      return "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20";
    }
    if (lower.includes("diagnostic") || lower.includes("laboratory")) {
      return "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20";
    }
    return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20";
  };

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-xl border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Total SOPs</span>
            <div className="rounded-lg bg-primary/10 p-2 text-primary">
              <BookOpen className="size-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold tracking-tight text-foreground">
              {summary?.totalSops ?? sopsList.length}
            </span>
            <span className="text-xs text-muted-foreground">institutional docs</span>
          </div>
        </div>

        <div className="rounded-xl border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Active Protocols</span>
            <div className="rounded-lg bg-emerald-500/10 p-2 text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="size-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
              {summary?.activeSops ?? sopsList.filter((s: any) => s.status === "active").length}
            </span>
            <span className="text-xs text-muted-foreground">verified standards</span>
          </div>
        </div>

        <div className="rounded-xl border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Taxonomy Domains</span>
            <div className="rounded-lg bg-indigo-500/10 p-2 text-indigo-600 dark:text-indigo-400">
              <Layers className="size-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold tracking-tight text-foreground">
              {categories.length || 8}
            </span>
            <span className="text-xs text-muted-foreground">specialty categories</span>
          </div>
        </div>

        <div className="rounded-xl border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Staff Sign-Offs</span>
            <div className="rounded-lg bg-amber-500/10 p-2 text-amber-600 dark:text-amber-400">
              <CheckCircle2 className="size-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold tracking-tight text-foreground">
              {summary?.totalAcknowledgements ?? 0}
            </span>
            <span className="text-xs text-muted-foreground">compliance logs</span>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="rounded-xl border bg-card p-4 shadow-xs space-y-4">
        {/* Category Filter Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs scrollbar-thin">
          <button
            type="button"
            onClick={() => setSelectedCategory("")}
            className={`rounded-lg px-3 py-1.5 font-medium transition shrink-0 ${
              !selectedCategory
                ? "bg-primary text-primary-foreground shadow-xs"
                : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            All Categories ({sopsList.length})
          </button>
          {categories.map((cat: any) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(selectedCategory === cat.name ? "" : cat.name)}
              className={`rounded-lg px-3 py-1.5 font-medium transition shrink-0 ${
                selectedCategory === cat.name
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {cat.name} {cat.sop_count ? `(${cat.sop_count})` : ""}
            </button>
          ))}
        </div>

        {/* Search, Dept Filter, Status Filter & View Toggle */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by title, SOP number, procedure content, or department..."
              className="w-full rounded-lg border bg-background pl-9 pr-4 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Department Filter */}
            <select
              value={selectedDepartment}
              onChange={(e) => setSelectedDepartment(e.target.value)}
              className="rounded-lg border bg-background px-3 py-2 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              <option value="">All Departments</option>
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>

            {/* Status Filter */}
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="rounded-lg border bg-background px-3 py-2 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              <option value="">All Statuses</option>
              <option value="active">Active</option>
              <option value="under_review">Under Review</option>
              <option value="archived">Archived</option>
            </select>

            {/* View Mode Switch */}
            <div className="flex items-center rounded-lg border bg-muted/40 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`rounded-md p-1.5 transition ${
                  viewMode === "grid"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                title="Grid Cards View"
              >
                <LayoutGrid className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`rounded-md p-1.5 transition ${
                  viewMode === "table"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                title="Table View"
              >
                <List className="size-4" />
              </button>
            </div>

            {/* Upload SOP Button */}
            {permissions.canManageSops && (
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition-colors shadow-xs"
              >
                <Upload className="size-3.5" />
                <span>Upload SOP</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Content: Grid vs Table */}
      {isLoading ? (
        <div className="flex flex-col items-center justify-center p-12 text-center rounded-xl border bg-card">
          <div className="size-8 animate-spin rounded-full border-4 border-primary border-t-transparent mb-3" />
          <p className="text-sm font-medium text-muted-foreground">Loading Standard Operating Procedures...</p>
        </div>
      ) : sopsList.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-12 text-center rounded-xl border bg-card shadow-xs">
          <div className="p-3 rounded-full bg-muted text-muted-foreground mb-3">
            <BookOpen className="size-8" />
          </div>
          <h3 className="text-base font-semibold text-foreground">No SOPs found</h3>
          <p className="text-xs text-muted-foreground max-w-sm mt-1 mb-4">
            No Standard Operating Procedures match the active search criteria or filters.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setSelectedCategory("");
              setSelectedDepartment("");
              setSelectedStatus("");
            }}
            className="rounded-lg bg-muted px-4 py-2 text-xs font-medium text-foreground hover:bg-muted/80 transition"
          >
            Reset Filters
          </button>
        </div>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sopsList.map((sop: any) => (
            <div
              key={sop.id}
              className="group flex flex-col justify-between rounded-xl border bg-card p-5 shadow-xs transition hover:shadow-md hover:border-primary/40 relative"
            >
              <div>
                {/* Header: SOP Number & Category */}
                <div className="flex items-start justify-between gap-2 mb-2.5">
                  <span className="font-mono text-xs font-bold text-primary bg-primary/10 px-2 py-0.5 rounded border border-primary/20">
                    {sop.sopNumber}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium border ${getCategoryBadgeClass(
                      sop.categoryName
                    )}`}
                  >
                    {sop.categoryName}
                  </span>
                </div>

                {/* Title */}
                <Link
                  to="/sops/$id"
                  params={{ id: String(sop.id) }}
                  className="font-semibold text-foreground group-hover:text-primary transition line-clamp-2 text-sm sm:text-base"
                >
                  {sop.title}
                </Link>

                {/* Description */}
                <p className="mt-2 text-xs text-muted-foreground line-clamp-3 leading-relaxed">
                  {sop.description || "Hospital standard clinical procedure and quality guidelines."}
                </p>

                {/* Metadata Tags */}
                <div className="mt-3.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                  {sop.department && (
                    <span className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 font-medium text-foreground">
                      <Building2 className="size-3 text-muted-foreground" />
                      {sop.department}
                    </span>
                  )}
                  <span className="rounded bg-muted px-2 py-0.5 font-mono">
                    {sop.version || "v1.0"}
                  </span>
                  <span className="rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 px-2 py-0.5 font-bold uppercase text-[10px]">
                    PDF
                  </span>
                </div>
              </div>

              {/* Footer: Acknowledgement & Action Buttons */}
              <div className="mt-5 pt-3.5 border-t border-border flex items-center justify-between gap-2">
                <div>
                  {sop.isAcknowledgedByMe ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="size-3.5" />
                      Acknowledged
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAckModalSop(sop)}
                      className="text-[11px] font-medium text-primary hover:underline flex items-center gap-1"
                    >
                      <Sparkles className="size-3" />
                      Sign Off / Acknowledge
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <a
                    href={`/api/sops/${sop.id}/download`}
                    download
                    className="rounded-lg p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition"
                    title="Download as PDF"
                  >
                    <Download className="size-4" />
                  </a>

                  <Link
                    to="/sops/$id"
                    params={{ id: String(sop.id) }}
                    className="inline-flex items-center gap-1 rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/20 transition"
                  >
                    <span>Read</span>
                    <ChevronRight className="size-3" />
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Table View */
        <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-muted/50 text-muted-foreground font-semibold">
                <tr>
                  <th className="px-4 py-3">SOP No.</th>
                  <th className="px-4 py-3">Title & Overview</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Version</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Sign-Off</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sopsList.map((sop: any) => (
                  <tr key={sop.id} className="hover:bg-muted/30 transition">
                    <td className="px-4 py-3 font-mono font-bold text-primary whitespace-nowrap">
                      {sop.sopNumber}
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        to="/sops/$id"
                        params={{ id: String(sop.id) }}
                        className="font-medium text-foreground hover:text-primary transition line-clamp-1"
                      >
                        {sop.title}
                      </Link>
                      <span className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5">
                        {sop.description}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium border ${getCategoryBadgeClass(
                          sop.categoryName
                        )}`}
                      >
                        {sop.categoryName}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                      {sop.department || "General"}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-mono text-muted-foreground">
                      {sop.version}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                        {sop.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {sop.isAcknowledgedByMe ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600">
                          <CheckCircle2 className="size-3" />
                          Done
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setAckModalSop(sop)}
                          className="text-[11px] font-medium text-primary hover:underline"
                        >
                          Sign Off
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <a
                          href={`/api/sops/${sop.id}/download`}
                          download
                          className="rounded p-1 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition"
                          title="Download as PDF"
                        >
                          <Download className="size-3.5" />
                        </a>
                        <Link
                          to="/sops/$id"
                          params={{ id: String(sop.id) }}
                          className="rounded bg-primary/10 px-2 py-1 text-[11px] font-medium text-primary hover:bg-primary/20 transition"
                        >
                          View
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Staff Sign-Off Modal */}
      {ackModalSop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="font-mono text-xs font-bold text-primary bg-primary/10 px-2 py-0.5 rounded">
                  {ackModalSop.sopNumber}
                </span>
                <h3 className="text-base font-semibold text-foreground mt-1">
                  Staff SOP Acknowledgement
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAckModalSop(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-muted-foreground">
              By confirming, you certify that you have read, understood, and agreed to adhere to{" "}
              <strong className="text-foreground">"{ackModalSop.title}"</strong> (Version{" "}
              {ackModalSop.version}) in accordance with NABH Quality Standards and hospital clinical
              policies.
            </p>

            <div>
              <label className="text-xs font-medium text-foreground block mb-1">
                Optional Notes / Departmental Remarks
              </label>
              <textarea
                value={ackRemarks}
                onChange={(e) => setAckRemarks(e.target.value)}
                placeholder="e.g., Reviewed during departmental clinical handover..."
                rows={3}
                className="w-full rounded-lg border bg-background p-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => setAckModalSop(null)}
                className="rounded-lg border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={acknowledgeMutation.isPending}
                onClick={() =>
                  acknowledgeMutation.mutate({
                    sopId: ackModalSop.id,
                    remarks: ackRemarks,
                  })
                }
                className="rounded-lg bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition shadow-xs disabled:opacity-50"
              >
                {acknowledgeMutation.isPending ? "Confirming..." : "Digital Sign-Off"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Upload New SOP Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-xl border bg-card p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-foreground">Upload Standard Operating Procedure</h3>
                <p className="text-xs text-muted-foreground">
                  Upload a Word (.docx) document — it will be converted to PDF and saved in MinIO storage.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAddModal(false);
                  setSelectedDocxFile(null);
                }}
                className="text-muted-foreground hover:text-foreground"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!selectedDocxFile) {
                  toast.error("Please select a .docx file to upload.");
                  return;
                }
                createSopMutation.mutate({ payload: newSopForm, file: selectedDocxFile });
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="font-medium text-foreground block mb-1">
                  SOP Word Document (.docx) *
                </label>
                <label className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-border bg-muted/30 px-4 py-4 cursor-pointer hover:border-primary/50 hover:bg-muted/50 transition">
                  <Upload className="size-5 text-primary mb-1.5" />
                  {selectedDocxFile ? (
                    <div className="text-center">
                      <span className="font-medium text-foreground block">{selectedDocxFile.name}</span>
                      <span className="text-[11px] text-muted-foreground">
                        {Math.max(1, Math.round(selectedDocxFile.size / 1024))} KB • Will be converted to PDF in MinIO
                      </span>
                    </div>
                  ) : (
                    <div className="text-center">
                      <span className="font-medium text-foreground block">Click to select a .docx file</span>
                      <span className="text-[11px] text-muted-foreground">
                        Only Word .docx files up to 25 MB are accepted
                      </span>
                    </div>
                  )}
                  <input
                    type="file"
                    accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    onChange={(e) => handleSelectDocx(e.target.files?.[0] || null)}
                    className="sr-only"
                  />
                </label>
              </div>

              <div>
                <label className="font-medium text-foreground block mb-1">SOP Title *</label>
                <input
                  type="text"
                  required
                  value={newSopForm.title}
                  onChange={(e) => setNewSopForm({ ...newSopForm, title: e.target.value })}
                  placeholder="e.g., SOP - High Alert Medication Handling"
                  className="w-full rounded-lg border bg-background px-3 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-medium text-foreground block mb-1">Category *</label>
                  <select
                    value={newSopForm.categoryId}
                    onChange={(e) => {
                      const catId = Number(e.target.value);
                      const cat = categories.find((c: any) => c.id === catId);
                      setNewSopForm({
                        ...newSopForm,
                        categoryId: catId,
                        categoryName: cat?.name || "Clinical & Inpatient Care",
                      });
                    }}
                    className="w-full rounded-lg border bg-background px-3 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                  >
                    {categories.map((c: any) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-medium text-foreground block mb-1">Department</label>
                  <input
                    type="text"
                    value={newSopForm.department}
                    onChange={(e) => setNewSopForm({ ...newSopForm, department: e.target.value })}
                    placeholder="Auto-detected or e.g., Pharmacy / ICU"
                    className="w-full rounded-lg border bg-background px-3 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-medium text-foreground block mb-1">Version</label>
                  <input
                    type="text"
                    value={newSopForm.version}
                    onChange={(e) => setNewSopForm({ ...newSopForm, version: e.target.value })}
                    placeholder="1.0"
                    className="w-full rounded-lg border bg-background px-3 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
                <div>
                  <label className="font-medium text-foreground block mb-1">Confidentiality</label>
                  <select
                    value={newSopForm.confidentiality}
                    onChange={(e) =>
                      setNewSopForm({
                        ...newSopForm,
                        confidentiality: e.target.value as "public" | "internal" | "confidential",
                      })
                    }
                    className="w-full rounded-lg border bg-background px-3 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                  >
                    <option value="internal">Internal</option>
                    <option value="public">Public</option>
                    <option value="confidential">Confidential</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-medium text-foreground block mb-1">Description / Scope</label>
                <textarea
                  rows={2}
                  value={newSopForm.description}
                  onChange={(e) => setNewSopForm({ ...newSopForm, description: e.target.value })}
                  placeholder="Optional summary (auto-extracted from document if left blank)..."
                  className="w-full rounded-lg border bg-background p-2.5 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-medium text-foreground block mb-1">Prepared By</label>
                  <input
                    type="text"
                    value={newSopForm.preparedBy}
                    onChange={(e) => setNewSopForm({ ...newSopForm, preparedBy: e.target.value })}
                    placeholder="Pharmacist / Incharge"
                    className="w-full rounded-lg border bg-background px-3 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
                <div>
                  <label className="font-medium text-foreground block mb-1">Reviewed By</label>
                  <input
                    type="text"
                    value={newSopForm.reviewedBy}
                    onChange={(e) => setNewSopForm({ ...newSopForm, reviewedBy: e.target.value })}
                    placeholder="Operations Manager"
                    className="w-full rounded-lg border bg-background px-3 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
                <div>
                  <label className="font-medium text-foreground block mb-1">Approved By</label>
                  <input
                    type="text"
                    value={newSopForm.approvedBy}
                    onChange={(e) => setNewSopForm({ ...newSopForm, approvedBy: e.target.value })}
                    placeholder="Medical Superintendent"
                    className="w-full rounded-lg border bg-background px-3 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false);
                    setSelectedDocxFile(null);
                  }}
                  className="rounded-lg border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createSopMutation.isPending || !selectedDocxFile}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition shadow-xs disabled:opacity-50"
                >
                  <FileText className="size-3.5" />
                  <span>
                    {createSopMutation.isPending ? "Converting & Saving PDF..." : "Upload & Save as PDF"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
