import { createFileRoute, Link, Outlet, useLocation } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useUserPermissions } from "../../lib/permissions";
import { BookOpen, FileText, CheckCircle2, RefreshCw, Plus, Search, FolderTree } from "lucide-react";
import { toast } from "sonner";
import * as React from "react";

export const Route = createFileRoute("/_authenticated/sops")({
  component: SopsLayout,
});

function SopsLayout() {
  const permissions = useUserPermissions();
  const location = useLocation();

  const summaryQuery = useQuery({
    queryKey: ["sops-summary"],
    queryFn: async () => {
      const res = await fetch("/api/sops/summary");
      if (!res.ok) throw new Error("Failed to load SOP summary");
      return res.json();
    },
    staleTime: 60 * 1000,
  });

  const [isSyncing, setIsSyncing] = React.useState(false);

  const handleSyncDrive = async () => {
    setIsSyncing(true);
    try {
      const res = await fetch("/api/sops/sync-drive", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Sync failed");
      toast.success(data.message || "SOPs synchronized from Google Drive successfully!");
      summaryQuery.refetch();
    } catch (err: any) {
      toast.error(err.message || "Failed to sync Google Drive folder");
    } finally {
      setIsSyncing(false);
    }
  };

  const isDetailPage = location.pathname.startsWith("/sops/") && location.pathname !== "/sops";

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-xl border bg-card p-4 sm:p-6 shadow-xs">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3 sm:gap-4">
            <div className="rounded-xl bg-primary/10 p-2.5 sm:p-3 text-primary shrink-0 mt-0.5">
              <BookOpen className="size-6 sm:size-7" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                  Standard Operating Procedures (SOP's)
                </h1>
                <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  NABH Compliant
                </span>
                <span className="rounded-full bg-blue-500/10 px-2 py-0.5 text-xs font-medium text-blue-600 dark:text-blue-400 border border-blue-500/20">
                  Google Drive Synced
                </span>
              </div>
              <p className="mt-1 text-xs sm:text-sm text-muted-foreground max-w-2xl">
                Institutional clinical protocols, department standard procedures, safety guidelines, and staff compliance acknowledgements.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {permissions.canManageSops && (
              <button
                type="button"
                onClick={handleSyncDrive}
                disabled={isSyncing}
                className="inline-flex items-center gap-1.5 rounded-lg border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors disabled:opacity-50"
                title="Sync and re-index SOP documents from Google Drive folder"
              >
                <RefreshCw className={`size-3.5 ${isSyncing ? "animate-spin text-primary" : ""}`} />
                <span>{isSyncing ? "Syncing..." : "Sync Drive"}</span>
              </button>
            )}

            {isDetailPage && (
              <Link
                to="/sops"
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition-colors shadow-xs"
              >
                <FileText className="size-3.5" />
                <span>All SOPs Directory</span>
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Main Outlet */}
      <Outlet />
    </div>
  );
}
