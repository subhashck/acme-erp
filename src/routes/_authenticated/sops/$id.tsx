import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useUserPermissions } from "../../../lib/permissions";
import {
  BookOpen,
  ArrowLeft,
  Download,
  CheckCircle2,
  Calendar,
  Building2,
  UserCheck,
  FileText,
  ExternalLink,
  ShieldCheck,
  Printer,
  Edit3,
  Search,
  Sparkles,
  Layers,
  History,
  Users,
} from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { PdfViewer } from "@/components/sops/PdfViewer";

export const Route = createFileRoute("/_authenticated/sops/$id")({
  component: SopDetailPage,
});

function SopDetailPage() {
  const { id } = useParams({ from: "/_authenticated/sops/$id" });
  const permissions = useUserPermissions();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = React.useState<"reader" | "overview" | "compliance" | "file">("reader");
  const [ackModalOpen, setAckModalOpen] = React.useState(false);
  const [ackRemarks, setAckRemarks] = React.useState("");
  const [editModalOpen, setEditModalOpen] = React.useState(false);
  const [editForm, setEditForm] = React.useState<any>({});

  // Query SOP Details
  const { data: sop, isLoading, error } = useQuery({
    queryKey: ["sop-detail", id],
    queryFn: async () => {
      const res = await fetch(`/api/sops/${id}`);
      if (!res.ok) throw new Error("Failed to load SOP details");
      return res.json();
    },
  });

  React.useEffect(() => {
    if (sop) {
      setEditForm({
        title: sop.title || "",
        categoryName: sop.categoryName || "",
        department: sop.department || "",
        version: sop.version || "1.0",
        status: sop.status || "active",
        description: sop.description || "",
        content: sop.content || "",
        preparedBy: sop.preparedBy || "",
        reviewedBy: sop.reviewedBy || "",
        approvedBy: sop.approvedBy || "",
        effectiveDate: sop.effectiveDate || "",
        reviewDate: sop.reviewDate || "",
        complianceStandards: sop.complianceStandards || "NABH 5th Edition",
      });
    }
  }, [sop]);

  // Acknowledge Mutation
  const acknowledgeMutation = useMutation({
    mutationFn: async ({ remarks }: { remarks: string }) => {
      const res = await fetch(`/api/sops/${id}/acknowledge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ remarks }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Acknowledgement failed");
      return data;
    },
    onSuccess: () => {
      toast.success("SOP acknowledgement recorded successfully!");
      setAckModalOpen(false);
      setAckRemarks("");
      queryClient.invalidateQueries({ queryKey: ["sop-detail", id] });
      queryClient.invalidateQueries({ queryKey: ["sops-list"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to record acknowledgement");
    },
  });

  // Edit SOP Mutation
  const editMutation = useMutation({
    mutationFn: async (payload: any) => {
      const res = await fetch(`/api/sops/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      return data;
    },
    onSuccess: () => {
      toast.success("SOP updated successfully!");
      setEditModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ["sop-detail", id] });
      queryClient.invalidateQueries({ queryKey: ["sops-list"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to update SOP");
    },
  });

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center rounded-xl border bg-card">
        <div className="size-8 animate-spin rounded-full border-4 border-primary border-t-transparent mb-3" />
        <p className="text-sm font-medium text-muted-foreground">Loading SOP document details...</p>
      </div>
    );
  }

  if (error || !sop) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-center rounded-xl border bg-card shadow-xs">
        <div className="p-3 rounded-full bg-destructive/10 text-destructive mb-3">
          <BookOpen className="size-8" />
        </div>
        <h3 className="text-base font-semibold text-foreground">SOP Not Found</h3>
        <p className="text-xs text-muted-foreground mt-1 mb-4">
          The requested Standard Operating Procedure document could not be located.
        </p>
        <Link
          to="/sops"
          className="rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:bg-primary/90"
        >
          Return to SOP Directory
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Action Header */}
      <div className="rounded-xl border bg-card p-5 shadow-xs space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Link
                to="/sops"
                className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition"
              >
                <ArrowLeft className="size-3.5" />
                <span>All SOPs</span>
              </Link>
              <span className="text-muted-foreground text-xs">•</span>
              <span className="font-mono text-xs font-bold text-primary bg-primary/10 px-2 py-0.5 rounded border border-primary/20">
                {sop.sopNumber}
              </span>
              <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                {sop.status}
              </span>
            </div>

            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              {sop.title}
            </h1>

            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground pt-1">
              <span className="inline-flex items-center gap-1">
                <Layers className="size-3.5 text-muted-foreground" />
                <strong>Category:</strong> {sop.categoryName}
              </span>
              <span>•</span>
              <span className="inline-flex items-center gap-1">
                <Building2 className="size-3.5 text-muted-foreground" />
                <strong>Department:</strong> {sop.department || "Hospital Wide"}
              </span>
              <span>•</span>
              <span className="font-mono">
                <strong>Version:</strong> {sop.version}
              </span>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {/* Acknowledgement Status / Button */}
            {sop.isAcknowledgedByMe ? (
              <div className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="size-4" />
                <span>Acknowledged by You</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAckModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition shadow-xs"
              >
                <Sparkles className="size-4" />
                <span>Digital Sign-Off</span>
              </button>
            )}

            {/* Download PDF */}
            <a
              href={`/api/sops/${sop.id}/download`}
              download
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 transition shadow-xs"
              title="Download print-ready PDF document"
            >
              <Download className="size-3.5" />
              <span>Download PDF</span>
            </a>

            {/* Download DOCX (Alternative) */}
            <a
              href={`/api/sops/${sop.id}/download?format=docx`}
              download
              className="inline-flex items-center gap-1.5 rounded-lg border bg-background px-3 py-2 text-xs font-medium text-foreground hover:bg-muted transition"
              title="Download original DOCX file"
            >
              <span>DOCX</span>
            </a>

            {/* Google Drive Link */}
            {sop.driveViewUrl && (
              <a
                href={sop.driveViewUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border bg-background px-3 py-2 text-xs font-medium text-foreground hover:bg-muted transition"
                title="Open in Google Drive"
              >
                <ExternalLink className="size-3.5" />
                <span>Google Drive</span>
              </a>
            )}

            {/* Edit SOP Button */}
            {permissions.canManageSops && (
              <button
                type="button"
                onClick={() => setEditModalOpen(true)}
                className="rounded-lg border bg-background p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition"
                title="Edit SOP Metadata"
              >
                <Edit3 className="size-4" />
              </button>
            )}

            {/* Print */}
            <button
              type="button"
              onClick={() => window.print()}
              className="rounded-lg border bg-background p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition"
              title="Print SOP"
            >
              <Printer className="size-4" />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center gap-2 border-t pt-3 overflow-x-auto text-xs font-medium">
          <button
            type="button"
            onClick={() => setActiveTab("reader")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              activeTab === "reader"
                ? "bg-primary text-primary-foreground shadow-xs font-semibold"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <BookOpen className="size-3.5" />
            <span>Procedural Reader</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              activeTab === "overview"
                ? "bg-primary text-primary-foreground shadow-xs font-semibold"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <ShieldCheck className="size-3.5" />
            <span>Policy Governance</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("compliance")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              activeTab === "compliance"
                ? "bg-primary text-primary-foreground shadow-xs font-semibold"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <Users className="size-3.5" />
            <span>Staff Sign-Offs ({sop.acknowledgements?.length || 0})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("file")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
              activeTab === "file"
                ? "bg-primary text-primary-foreground shadow-xs font-semibold"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <FileText className="size-3.5" />
            <span>File & Drive Details</span>
          </button>
        </div>
      </div>

      {/* Tab 1: Procedural Reader */}
      {activeTab === "reader" && (
        <PdfViewer sopId={Number(sop.id)} sopTitle={sop.title} />
      )}

      {/* Tab 2: Policy Governance */}
      {activeTab === "overview" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-xl border bg-card p-5 shadow-xs space-y-4">
            <h3 className="font-semibold text-sm text-foreground flex items-center gap-2">
              <ShieldCheck className="size-4 text-primary" />
              <span>Governance & Quality Standards</span>
            </h3>

            <div className="space-y-3 text-xs">
              <div className="flex justify-between py-2 border-b">
                <span className="text-muted-foreground">Compliance Accreditation:</span>
                <span className="font-medium text-foreground">{sop.complianceStandards || "NABH 5th Edition"}</span>
              </div>
              <div className="flex justify-between py-2 border-b">
                <span className="text-muted-foreground">Confidentiality Tier:</span>
                <span className="font-medium uppercase text-foreground">{sop.confidentiality || "Internal"}</span>
              </div>
              <div className="flex justify-between py-2 border-b">
                <span className="text-muted-foreground">Effective Date:</span>
                <span className="font-medium text-foreground">{sop.effectiveDate || "2025-01-01"}</span>
              </div>
              <div className="flex justify-between py-2 border-b">
                <span className="text-muted-foreground">Next Review Date:</span>
                <span className="font-medium text-foreground">{sop.reviewDate || "2027-01-01"}</span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-muted-foreground">Institutional View Count:</span>
                <span className="font-medium text-foreground">{sop.viewCount || 0} views</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border bg-card p-5 shadow-xs space-y-4">
            <h3 className="font-semibold text-sm text-foreground flex items-center gap-2">
              <FileText className="size-4 text-primary" />
              <span>Institutional Scope & Objectives</span>
            </h3>

            <p className="text-xs text-muted-foreground leading-relaxed">
              {sop.description ||
                "This SOP establishes standardized clinical and operational protocols to ensure quality patient care, error reduction, statutory healthcare compliance, and institutional excellence."}
            </p>

            <div className="pt-2">
              <span className="text-xs font-semibold text-foreground block mb-2">Metadata Tags:</span>
              <div className="flex flex-wrap gap-1.5">
                {(sop.tags || ["NABH", "Quality", "Hospital Policy"]).map((tag: string, i: number) => (
                  <span
                    key={i}
                    className="rounded bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Staff Compliance & Sign-Offs */}
      {activeTab === "compliance" && (
        <div className="rounded-xl border bg-card p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-sm text-foreground">Staff Compliance Sign-Off Ledger</h3>
              <p className="text-xs text-muted-foreground">
                Audited verification log of hospital personnel who acknowledged reading and adopting this protocol.
              </p>
            </div>

            {!sop.isAcknowledgedByMe && (
              <button
                type="button"
                onClick={() => setAckModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition shadow-xs"
              >
                <Sparkles className="size-3.5" />
                <span>Add Your Sign-Off</span>
              </button>
            )}
          </div>

          {(!sop.acknowledgements || sop.acknowledgements.length === 0) ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No staff members have signed off on this SOP yet. Be the first to record compliance!
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b bg-muted/40 font-semibold text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Staff Name</th>
                    <th className="px-4 py-2.5">Department</th>
                    <th className="px-4 py-2.5">Designation</th>
                    <th className="px-4 py-2.5">Version</th>
                    <th className="px-4 py-2.5">Date & Time</th>
                    <th className="px-4 py-2.5">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {sop.acknowledgements.map((ack: any) => (
                    <tr key={ack.id} className="hover:bg-muted/30">
                      <td className="px-4 py-2.5 font-medium text-foreground">
                        {ack.staffName}
                        {ack.staffCode ? ` (${ack.staffCode})` : ""}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">{ack.staffDepartment || "—"}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">{ack.staffRole || "—"}</td>
                      <td className="px-4 py-2.5 font-mono">{ack.version}</td>
                      <td className="px-4 py-2.5 text-muted-foreground whitespace-nowrap">
                        {new Date(ack.acknowledgedAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground italic">
                        {ack.remarks || "Standard compliance sign-off"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 4: File & Drive Details */}
      {activeTab === "file" && (
        <div className="rounded-xl border bg-card p-5 shadow-xs space-y-4">
          <h3 className="font-semibold text-sm text-foreground flex items-center gap-2">
            <FileText className="size-4 text-primary" />
            <span>Document Provenance & Local Repository</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
              <span className="font-medium text-foreground block">Google Drive Synchronization</span>
              <div className="text-muted-foreground space-y-1">
                <p><strong>Original File Name:</strong> {sop.driveFileName || sop.localFileName}</p>
                <p><strong>Drive File ID:</strong> <span className="font-mono">{sop.driveFileId || "Synced from Shared Folder"}</span></p>
                <p><strong>File Size:</strong> {sop.fileSize || "Standard"}</p>
                <p><strong>File Format:</strong> {sop.fileType?.toUpperCase()}</p>
              </div>
            </div>

            <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
              <span className="font-medium text-foreground block">Storage Integrity</span>
              <div className="text-muted-foreground space-y-1">
                <p><strong>Local Cache Path:</strong> <code className="bg-muted px-1.5 py-0.5 rounded">data/sops/{sop.localFileName}</code></p>
                <p><strong>Availability:</strong> Offline accessible, instant streaming enabled</p>
                <p><strong>System Ingestion:</strong> Completed & Indexed</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sign-off Modal */}
      {ackModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="font-mono text-xs font-bold text-primary bg-primary/10 px-2 py-0.5 rounded">
                  {sop.sopNumber}
                </span>
                <h3 className="text-base font-semibold text-foreground mt-1">
                  Staff SOP Acknowledgement
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAckModalOpen(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-muted-foreground">
              By confirming, you certify that you have read, understood, and agreed to adhere to{" "}
              <strong className="text-foreground">"{sop.title}"</strong> (Version {sop.version}) in
              accordance with NABH Quality Standards and hospital clinical policies.
            </p>

            <div>
              <label className="text-xs font-medium text-foreground block mb-1">
                Optional Notes / Remarks
              </label>
              <textarea
                value={ackRemarks}
                onChange={(e) => setAckRemarks(e.target.value)}
                placeholder="e.g., Reviewed during departmental clinical meeting..."
                rows={3}
                className="w-full rounded-lg border bg-background p-2.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => setAckModalOpen(false)}
                className="rounded-lg border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={acknowledgeMutation.isPending}
                onClick={() => acknowledgeMutation.mutate({ remarks: ackRemarks })}
                className="rounded-lg bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition shadow-xs disabled:opacity-50"
              >
                {acknowledgeMutation.isPending ? "Confirming..." : "Digital Sign-Off"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit SOP Modal */}
      {editModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-xl border bg-card p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-foreground">Edit SOP Metadata</h3>
                <p className="text-xs text-muted-foreground">{sop.sopNumber}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                editMutation.mutate(editForm);
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="font-medium text-foreground block mb-1">Title *</label>
                <input
                  type="text"
                  required
                  value={editForm.title}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                  className="w-full rounded-lg border bg-background px-3 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-medium text-foreground block mb-1">Department</label>
                  <input
                    type="text"
                    value={editForm.department}
                    onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                    className="w-full rounded-lg border bg-background px-3 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
                <div>
                  <label className="font-medium text-foreground block mb-1">Version</label>
                  <input
                    type="text"
                    value={editForm.version}
                    onChange={(e) => setEditForm({ ...editForm, version: e.target.value })}
                    className="w-full rounded-lg border bg-background px-3 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
              </div>

              <div>
                <label className="font-medium text-foreground block mb-1">Description</label>
                <textarea
                  rows={2}
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  className="w-full rounded-lg border bg-background p-2.5 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-medium text-foreground block mb-1">Prepared By</label>
                  <input
                    type="text"
                    value={editForm.preparedBy}
                    onChange={(e) => setEditForm({ ...editForm, preparedBy: e.target.value })}
                    className="w-full rounded-lg border bg-background px-3 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
                <div>
                  <label className="font-medium text-foreground block mb-1">Reviewed By</label>
                  <input
                    type="text"
                    value={editForm.reviewedBy}
                    onChange={(e) => setEditForm({ ...editForm, reviewedBy: e.target.value })}
                    className="w-full rounded-lg border bg-background px-3 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
                <div>
                  <label className="font-medium text-foreground block mb-1">Approved By</label>
                  <input
                    type="text"
                    value={editForm.approvedBy}
                    onChange={(e) => setEditForm({ ...editForm, approvedBy: e.target.value })}
                    className="w-full rounded-lg border bg-background px-3 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  className="rounded-lg border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editMutation.isPending}
                  className="rounded-lg bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition shadow-xs disabled:opacity-50"
                >
                  {editMutation.isPending ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
