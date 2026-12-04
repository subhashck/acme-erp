import { createFileRoute, Link, Outlet, useLocation } from "@tanstack/react-router";
import { BookOpen, FileText } from "lucide-react";

export const Route = createFileRoute("/_authenticated/sops")({
  component: SopsLayout,
});

function SopsLayout() {
  const location = useLocation();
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
                <span className="rounded-full bg-blue-500/10 px-2.5 py-0.5 text-xs font-medium text-blue-600 dark:text-blue-400 border border-blue-500/20">
                  MinIO PDF Vault
                </span>
              </div>
              <p className="mt-1 text-xs sm:text-sm text-muted-foreground max-w-2xl">
                Institutional clinical protocols, department standard procedures, safety guidelines, and staff compliance acknowledgements.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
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
