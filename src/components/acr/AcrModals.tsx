import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckSquare, FastForward, History, ListChecks, Pencil, Plus, RotateCcw, Save, Search, Settings2, ShieldAlert, Square, Trash2, Users, UserX, X } from "lucide-react";
import { toast } from "sonner";
import { Label } from "@/ui/label";
import { Textarea, type TextareaProps } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Autocomplete, type Option as AutocompleteOption } from "../../ui/autocomplete";

function AutoSizeTextarea({ value, className, ...props }: TextareaProps) {
  const innerRef = React.useRef<HTMLTextAreaElement>(null);

  React.useLayoutEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(el.scrollHeight, 38)}px`;
  }, [value]);

  return (
    <Textarea
      ref={innerRef}
      rows={1}
      value={value}
      className={`overflow-hidden resize-none ${className || ""}`}
      {...props}
    />
  );
}
import {
  CATEGORY_LABELS,
  WORKFLOW_STAGES,
  getNextStageClient,
  rebalanceWeightsTo100,
  type AcrCriterion,
  type AcrCycle,
  type AcrExemptionRow,
  type AcrReport,
  type AcrStaffCategory,
  type AcrWorkflowTrack,
} from "./AcrTypes";

export function AuditTrailDrawer({
  open,
  onClose,
  report,
}: {
  open: boolean;
  onClose: () => void;
  report: AcrReport | null;
}) {
  if (!open || !report) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex justify-end">
      <div className="w-full max-w-md bg-background border-l h-full shadow-2xl flex flex-col">
        <div className="p-5 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <h3 className="font-bold text-base flex items-center gap-2">
              <History className="w-4 h-4 text-teal-400" />
              Confidential ACR Audit Trail
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {report.employeeName} ({report.acrNumber})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex-1 overflow-y-auto space-y-4">
          {report.auditLogs.length === 0 ? (
            <p className="text-xs text-muted-foreground">No audit events recorded yet.</p>
          ) : (
            report.auditLogs.map((log) => (
              <div
                key={log.id}
                className="relative pl-5 border-l-2 border-teal-500 pb-2"
              >
                <span className="w-2.5 h-2.5 rounded-full bg-teal-600 absolute -left-[6px] top-1" />
                <div className="text-[11px] font-mono text-muted-foreground">
                  {new Date(log.createdAt).toLocaleString("en-IN", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </div>
                <div className="text-xs font-bold text-foreground mt-0.5">
                  {log.action.replaceAll("_", " ")}
                </div>
                <div className="text-xs font-medium text-teal-700 dark:text-teal-400">
                  By: {log.actorName} ({log.actorRole})
                </div>
                <p className="text-xs text-muted-foreground mt-1 bg-muted/60 p-2 rounded-lg border">
                  {log.note}
                </p>
              </div>
            ))
          )}
        </div>

        <div className="p-4 border-t bg-muted/40 text-xs text-muted-foreground flex items-center justify-between">
          <span>Immutable RBAC Log • ACME ERP</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export function InitializeCycleDialog({
  open,
  onClose,
  activeCycle,
  cycles,
  onCreatedCycle,
}: {
  open: boolean;
  onClose: () => void;
  activeCycle: AcrCycle | null;
  cycles: AcrCycle[];
  onCreatedCycle: (cycleId: number) => void;
}) {
  const queryClient = useQueryClient();
  const [mode, setMode] = React.useState<"enroll" | "new_cycle">("enroll");
  const [selectedCycleId, setSelectedCycleId] = React.useState<number>(
    activeCycle?.id || 0
  );
  const [enrollEntity, setEnrollEntity] = React.useState<string>("ALL");
  const [releaseImmediately, setReleaseImmediately] = React.useState(true);

  const [newCycleForm, setNewCycleForm] = React.useState({
    code: "FY-2027-28",
    title: "FY 2027–2028 Annual Confidential Report",
    entity: "ALL",
    startDate: "2027-04-01",
    endDate: "2028-03-31",
    selfAppraisalDeadline: "2028-04-15",
    deptReviewDeadline: "2028-04-30",
    gmReviewDeadline: "2028-05-15",
    mdApprovalDeadline: "2028-05-31",
    description: "",
  });

  React.useEffect(() => {
    if (activeCycle?.id) setSelectedCycleId(activeCycle.id);
  }, [activeCycle?.id]);

  const enrollMutation = useMutation({
    mutationFn: async () => {
      const targetCycleId = selectedCycleId || activeCycle?.id;
      if (!targetCycleId) throw new Error("Select a cycle first");
      const res = await fetch(`/api/acr/cycles/${targetCycleId}/initialize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity: enrollEntity,
          releaseImmediately,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to initialize ACR dossiers");
      return data;
    },
    onSuccess: (data) => {
      toast.success(
        `Enrolled ${data.createdCount} staff into ACR cycle (${data.skippedCount} already enrolled, ${data.exemptedCount ?? 0} exempted).`
      );
      queryClient.invalidateQueries({ queryKey: ["acr-reports"] });
      queryClient.invalidateQueries({ queryKey: ["acr-me"] });
      onClose();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const createCycleMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/acr/cycles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...newCycleForm, status: "active" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create cycle");
      return data;
    },
    onSuccess: (data) => {
      toast.success(`Created ACR cycle ${data.title}`);
      queryClient.invalidateQueries({ queryKey: ["acr-cycles"] });
      onCreatedCycle(data.id);
      setSelectedCycleId(data.id);
      setMode("enroll");
    },
    onError: (err: any) => toast.error(err.message),
  });

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-card border rounded-2xl shadow-xl w-full max-w-lg overflow-hidden">
        <div className="p-4 sm:p-5 border-b flex items-center justify-between">
          <div>
            <h3 className="font-bold text-base flex items-center gap-2">
              <Users className="w-4 h-4 text-teal-600" />
              ACR Cycle & Staff Enrollment
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Enroll all active Hospital & Nursing College staff or start a new appraisal cycle.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          <div className="flex gap-2 bg-muted p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setMode("enroll")}
              className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                mode === "enroll"
                  ? "bg-background shadow-xs text-foreground"
                  : "text-muted-foreground"
              }`}
            >
              Enroll Staff into Cycle
            </button>
            <button
              type="button"
              onClick={() => setMode("new_cycle")}
              className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                mode === "new_cycle"
                  ? "bg-background shadow-xs text-foreground"
                  : "text-muted-foreground"
              }`}
            >
              Create New Cycle
            </button>
          </div>

          {mode === "enroll" ? (
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Target Appraisal Cycle</label>
                <select
                  value={selectedCycleId}
                  onChange={(e) => setSelectedCycleId(Number(e.target.value))}
                  className="w-full rounded-xl border bg-background px-3 py-2 text-xs"
                >
                  {cycles.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title} ({c.code}) — {c.status}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold mb-1">Entity Scope</label>
                <select
                  value={enrollEntity}
                  onChange={(e) => setEnrollEntity(e.target.value)}
                  className="w-full rounded-xl border bg-background px-3 py-2 text-xs"
                >
                  <option value="ALL">
                    Both Entities (Hospital + Acme College of Nursing)
                  </option>
                  <option value="ACME Fertility & HealthCare Centre">
                    ACME Fertility & HealthCare Centre Only
                  </option>
                  <option value="Acme College of Nursing">
                    Acme College of Nursing Only
                  </option>
                </select>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border bg-muted/40 cursor-pointer">
                <input
                  type="checkbox"
                  checked={releaseImmediately}
                  onChange={(e) => setReleaseImmediately(e.target.checked)}
                  className="mt-0.5 rounded"
                />
                <div>
                  <div className="font-semibold text-foreground">
                    Release immediately for Employee Self-Appraisal
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    If checked, dossiers start in Self-Appraisal Pending and notify staff. Uncheck to generate in Draft mode first.
                  </div>
                </div>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-xl border text-xs font-semibold hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={enrollMutation.isPending}
                  onClick={() => enrollMutation.mutate()}
                  className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {enrollMutation.isPending ? "Enrolling & Syncing..." : "Enroll Active Staff"}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Cycle Code</label>
                  <input
                    value={newCycleForm.code}
                    onChange={(e) =>
                      setNewCycleForm((f) => ({ ...f, code: e.target.value }))
                    }
                    className="w-full rounded-xl border bg-background px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Entity</label>
                  <select
                    value={newCycleForm.entity}
                    onChange={(e) =>
                      setNewCycleForm((f) => ({ ...f, entity: e.target.value }))
                    }
                    className="w-full rounded-xl border bg-background px-3 py-2"
                  >
                    <option value="ALL">All Entities</option>
                    <option value="ACME Fertility & HealthCare Centre">Hospital Only</option>
                    <option value="Acme College of Nursing">Nursing College Only</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Title</label>
                <input
                  value={newCycleForm.title}
                  onChange={(e) =>
                    setNewCycleForm((f) => ({ ...f, title: e.target.value }))
                  }
                  className="w-full rounded-xl border bg-background px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Period Start</label>
                  <input
                    type="date"
                    value={newCycleForm.startDate}
                    onChange={(e) =>
                      setNewCycleForm((f) => ({ ...f, startDate: e.target.value }))
                    }
                    className="w-full rounded-xl border bg-background px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Period End</label>
                  <input
                    type="date"
                    value={newCycleForm.endDate}
                    onChange={(e) =>
                      setNewCycleForm((f) => ({ ...f, endDate: e.target.value }))
                    }
                    className="w-full rounded-xl border bg-background px-3 py-2"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-xl border text-xs font-semibold hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={createCycleMutation.isPending}
                  onClick={() => createCycleMutation.mutate()}
                  className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {createCycleMutation.isPending ? "Creating..." : "Create Cycle"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function AddSingleAcrDialog({
  open,
  onClose,
  cycleId,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  cycleId: number | null;
  onCreated: (report: AcrReport) => void;
}) {
  const queryClient = useQueryClient();
  const [staffSource, setStaffSource] = React.useState<"hospital" | "acon">("hospital");
  const [staffId, setStaffId] = React.useState<string>("");
  const [reportingStaffId, setReportingStaffId] = React.useState<string>("");
  const [staffCategory, setStaffCategory] = React.useState<string>("");
  const [releaseImmediately, setReleaseImmediately] = React.useState(true);

  const staffOptionsQuery = useQuery({
    queryKey: ["acr-staff-options"],
    enabled: open,
    queryFn: async () => {
      const res = await fetch("/api/acr/staff-options");
      if (!res.ok) throw new Error("Failed to load staff options");
      return res.json() as Promise<{
        hospital: Array<{
          staffId: number;
          employeeCode: string;
          name: string;
          designation: string;
          departmentName: string | null;
          isExempted?: boolean;
          exemptionReason?: string | null;
        }>;
        acon: Array<{
          staffId: number;
          employeeCode: string;
          name: string;
          designation: string;
          departmentName: string | null;
          isExempted?: boolean;
          exemptionReason?: string | null;
        }>;
      }>;
    },
  });

  const list =
    staffSource === "hospital"
      ? staffOptionsQuery.data?.hospital ?? []
      : staffOptionsQuery.data?.acon ?? [];

  const staffAutocompleteOptions: AutocompleteOption[] = React.useMemo(
    () =>
      list.map((s) => [
        String(s.staffId),
        `${s.name} (${s.employeeCode})`,
        `${s.designation}${s.departmentName ? ` • ${s.departmentName}` : ""}${
          s.isExempted ? " • [Exempted from ACR]" : ""
        }`,
      ]),
    [list]
  );

  const reportingAutocompleteOptions: AutocompleteOption[] = React.useMemo(
    () =>
      list.map((s) => [
        String(s.staffId),
        `${s.name} (${s.employeeCode})`,
        `${s.designation}${s.departmentName ? ` • ${s.departmentName}` : ""}`,
      ]),
    [list]
  );

  const selectedEmp = list.find((s) => String(s.staffId) === staffId);

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!cycleId) throw new Error("No active cycle");
      if (!staffId) throw new Error("Please select an employee");
      const repObj = list.find((s) => String(s.staffId) === reportingStaffId);
      const res = await fetch("/api/acr/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cycleId,
          staffSource,
          staffId: Number(staffId),
          ...(staffCategory ? { staffCategory } : {}),
          ...(reportingStaffId ? { reportingStaffId: Number(reportingStaffId) } : {}),
          ...(repObj ? { reportingOfficerName: repObj.name, reportingTitle: repObj.designation } : {}),
          releaseImmediately,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create ACR");
      return data as AcrReport;
    },
    onSuccess: (report) => {
      toast.success(`Created ACR ${report.acrNumber} for ${report.employeeName}`);
      queryClient.invalidateQueries({ queryKey: ["acr-reports"] });
      onCreated(report);
      onClose();
    },
    onError: (err: any) => toast.error(err.message),
  });

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-card border rounded-2xl shadow-xl w-full max-w-md overflow-visible">
        <div className="p-4 border-b flex items-center justify-between rounded-t-2xl">
          <h3 className="font-bold text-sm flex items-center gap-2">
            <Plus className="w-4 h-4 text-teal-600" />
            Create Individual ACR Dossier
          </h3>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Entity</label>
            <select
              value={staffSource}
              onChange={(e) => {
                setStaffSource(e.target.value as "hospital" | "acon");
                setStaffId("");
                setReportingStaffId("");
              }}
              className="w-full rounded-xl border bg-background px-3 py-2"
            >
              <option value="hospital">ACME Fertility & HealthCare Centre</option>
              <option value="acon">Acme College of Nursing</option>
            </select>
          </div>

          <Autocomplete
            label="Employee / Faculty"
            value={staffId}
            onChange={setStaffId}
            options={staffAutocompleteOptions}
            placeholder="Search staff by name, code, or role..."
            error={
              selectedEmp?.isExempted
                ? "This employee is currently exempted from the ACR process."
                : undefined
            }
          />

          <div>
            <Label className="mb-1 text-xs font-semibold normal-case text-foreground">
              KPI Rubric Category (Optional — Auto-detected)
            </Label>
            <Select
              value={staffCategory || "AUTO"}
              onValueChange={(v) => setStaffCategory(v === "AUTO" ? "" : v)}
            >
              <SelectTrigger className="w-full rounded-xl text-xs bg-background">
                <SelectValue placeholder="Auto-detect from department & role" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="AUTO">Auto-detect from department & role</SelectItem>
                {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                  <SelectItem key={k} value={k}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Autocomplete
            label="Dept. In-Charge / Reporting Officer (Optional)"
            value={reportingStaffId}
            onChange={setReportingStaffId}
            options={reportingAutocompleteOptions}
            placeholder="Auto-resolve from hierarchy (or search officer)..."
          />

          <label className="flex items-center gap-2 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={releaseImmediately}
              onChange={(e) => setReleaseImmediately(e.target.checked)}
              className="rounded"
            />
            <span>Release immediately for Employee Self-Appraisal</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border font-semibold hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={createMutation.isPending || Boolean(selectedEmp?.isExempted)}
              onClick={() => createMutation.mutate()}
              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold disabled:opacity-50"
            >
              {createMutation.isPending ? "Creating..." : "Create ACR"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AcrSettingsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [selectedEntity, setSelectedEntity] = React.useState<
    "ACME Fertility & HealthCare Centre" | "Acme College of Nursing"
  >("ACME Fertility & HealthCare Centre");
  const [executiveStaffId, setExecutiveStaffId] = React.useState<string>("");
  const [executiveName, setExecutiveName] = React.useState("Management Executive (MGT)");
  const [agmStaffId, setAgmStaffId] = React.useState<string>("");
  const [agmName, setAgmName] = React.useState("Assistant General Manager (AGM)");
  const [gmStaffId, setGmStaffId] = React.useState<string>("");
  const [gmName, setGmName] = React.useState("Subhash (General Manager)");
  const [msStaffId, setMsStaffId] = React.useState<string>("");
  const [msName, setMsName] = React.useState("MS / COO");
  const [mdStaffId, setMdStaffId] = React.useState<string>("");
  const [mdName, setMdName] = React.useState("Managing Director");
  const [deptWeightPct, setDeptWeightPct] = React.useState<number>(40);
  const [nursingSuperWeightPct, setNursingSuperWeightPct] = React.useState<number>(40);
  const [hrWeightPct, setHrWeightPct] = React.useState<number>(20);

  const totalBlendWeight = deptWeightPct + nursingSuperWeightPct + hrWeightPct;

  const settingsQuery = useQuery({
    queryKey: ["acr-settings"],
    enabled: open,
    queryFn: async () => {
      const res = await fetch("/api/acr/settings");
      if (!res.ok) throw new Error("Failed to load ACR settings");
      return res.json() as Promise<
        Array<{
          entity: string;
          executiveStaffId: number | null;
          executiveName: string;
          agmStaffId: number | null;
          agmName: string;
          gmStaffId: number | null;
          gmName: string;
          msStaffId: number | null;
          msName: string;
          mdStaffId: number | null;
          mdName: string;
          deptWeightPct?: number | null;
          nursingSuperWeightPct?: number | null;
          hrWeightPct?: number | null;
        }>
      >;
    },
  });

  const staffOptionsQuery = useQuery({
    queryKey: ["acr-staff-options"],
    enabled: open,
    queryFn: async () => {
      const res = await fetch("/api/acr/staff-options");
      if (!res.ok) throw new Error("Failed to load staff");
      return res.json() as Promise<{
        hospital: Array<{
          staffId: number;
          name: string;
          designation: string;
          departmentName: string | null;
        }>;
      }>;
    },
  });

  React.useEffect(() => {
    const row = settingsQuery.data?.find((s) => s.entity === selectedEntity);
    if (row) {
      setExecutiveStaffId(row.executiveStaffId ? String(row.executiveStaffId) : "");
      setExecutiveName(row.executiveName || "Management Executive (MGT)");
      setAgmStaffId(row.agmStaffId ? String(row.agmStaffId) : "");
      setAgmName(row.agmName || "Assistant General Manager (AGM)");
      setGmStaffId(row.gmStaffId ? String(row.gmStaffId) : "");
      setGmName(row.gmName || "Subhash (General Manager)");
      setMsStaffId(row.msStaffId ? String(row.msStaffId) : "");
      setMsName(row.msName || "MS / COO");
      setMdStaffId(row.mdStaffId ? String(row.mdStaffId) : "");
      setMdName(row.mdName || "Managing Director");
      setDeptWeightPct(row.deptWeightPct ?? 40);
      setNursingSuperWeightPct(row.nursingSuperWeightPct ?? 40);
      setHrWeightPct(row.hrWeightPct ?? 20);
    }
  }, [settingsQuery.data, selectedEntity]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/acr/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entity: selectedEntity,
          executiveStaffId: executiveStaffId ? Number(executiveStaffId) : null,
          executiveName,
          agmStaffId: agmStaffId ? Number(agmStaffId) : null,
          agmName,
          gmStaffId: gmStaffId ? Number(gmStaffId) : null,
          gmName,
          msStaffId: msStaffId ? Number(msStaffId) : null,
          msName,
          mdStaffId: mdStaffId ? Number(mdStaffId) : null,
          mdName,
          deptWeightPct,
          nursingSuperWeightPct,
          hrWeightPct,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save settings");
      return data;
    },
    onSuccess: () => {
      toast.success("Saved Executive, AGM, GM, MS/COO & MD officer configuration.");
      queryClient.invalidateQueries({ queryKey: ["acr-settings"] });
      queryClient.invalidateQueries({ queryKey: ["acr-me"] });
      onClose();
    },
    onError: (err: any) => toast.error(err.message),
  });

  if (!open) return null;

  const staffList = staffOptionsQuery.data?.hospital ?? [];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-card border rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="p-4 border-b flex items-center justify-between sticky top-0 bg-card z-10">
          <h3 className="font-bold text-sm flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-teal-600" />
            ACR Officer Chain Configuration
          </h3>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Entity</label>
            <select
              value={selectedEntity}
              onChange={(e) => setSelectedEntity(e.target.value as any)}
              className="w-full rounded-xl border bg-background px-3 py-2"
            >
              <option value="ACME Fertility & HealthCare Centre">
                ACME Fertility & HealthCare Centre
              </option>
              <option value="Acme College of Nursing">Acme College of Nursing</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-semibold mb-1">
                Default Executive (MGT Dept — for Non-Clinical Staff)
              </label>
              <select
                value={executiveStaffId}
                onChange={(e) => {
                  setExecutiveStaffId(e.target.value);
                  const found = staffList.find((s) => String(s.staffId) === e.target.value);
                  if (found) setExecutiveName(`${found.name} (MGT Executive)`);
                }}
                className="w-full rounded-xl border bg-background px-3 py-2 mb-1.5"
              >
                <option value="">Any MGT / Management Executive...</option>
                {staffList.map((s) => (
                  <option key={s.staffId} value={s.staffId}>
                    {s.name} — {s.designation} ({s.departmentName || "General"})
                  </option>
                ))}
              </select>
              <input
                value={executiveName}
                onChange={(e) => setExecutiveName(e.target.value)}
                placeholder="Executive display title"
                className="w-full rounded-xl border bg-background px-3 py-2"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">
                Assistant General Manager (AGM)
              </label>
              <select
                value={agmStaffId}
                onChange={(e) => {
                  setAgmStaffId(e.target.value);
                  const found = staffList.find((s) => String(s.staffId) === e.target.value);
                  if (found) setAgmName(`${found.name} (AGM)`);
                }}
                className="w-full rounded-xl border bg-background px-3 py-2 mb-1.5"
              >
                <option value="">Select staff login for AGM...</option>
                {staffList.map((s) => (
                  <option key={s.staffId} value={s.staffId}>
                    {s.name} — {s.designation}
                  </option>
                ))}
              </select>
              <input
                value={agmName}
                onChange={(e) => setAgmName(e.target.value)}
                placeholder="AGM display title"
                className="w-full rounded-xl border bg-background px-3 py-2"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">
                General Manager (GM)
              </label>
              <select
                value={gmStaffId}
                onChange={(e) => {
                  setGmStaffId(e.target.value);
                  const found = staffList.find((s) => String(s.staffId) === e.target.value);
                  if (found) setGmName(`${found.name} (General Manager)`);
                }}
                className="w-full rounded-xl border bg-background px-3 py-2 mb-1.5"
              >
                <option value="">Select staff login for GM...</option>
                {staffList.map((s) => (
                  <option key={s.staffId} value={s.staffId}>
                    {s.name} — {s.designation}
                  </option>
                ))}
              </select>
              <input
                value={gmName}
                onChange={(e) => setGmName(e.target.value)}
                placeholder="Display title (e.g. Subhash (General Manager))"
                className="w-full rounded-xl border bg-background px-3 py-2"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">
                MS / COO (Med. Supt. / Chief Operating Officer)
              </label>
              <select
                value={msStaffId}
                onChange={(e) => {
                  setMsStaffId(e.target.value);
                  const found = staffList.find((s) => String(s.staffId) === e.target.value);
                  if (found) setMsName(`${found.name} (MS / COO)`);
                }}
                className="w-full rounded-xl border bg-background px-3 py-2 mb-1.5"
              >
                <option value="">Select staff login for MS / COO...</option>
                {staffList.map((s) => (
                  <option key={s.staffId} value={s.staffId}>
                    {s.name} — {s.designation}
                  </option>
                ))}
              </select>
              <input
                value={msName}
                onChange={(e) => setMsName(e.target.value)}
                placeholder="MS display title"
                className="w-full rounded-xl border bg-background px-3 py-2"
              />
            </div>

            <div>
              <label className="block font-semibold mb-1">
                Managing Director (MD)
              </label>
              <select
                value={mdStaffId}
                onChange={(e) => {
                  setMdStaffId(e.target.value);
                  const found = staffList.find((s) => String(s.staffId) === e.target.value);
                  if (found) setMdName(`${found.name} (Managing Director)`);
                }}
                className="w-full rounded-xl border bg-background px-3 py-2 mb-1.5"
              >
                <option value="">Select staff login for MD...</option>
                {staffList.map((s) => (
                  <option key={s.staffId} value={s.staffId}>
                    {s.name} — {s.designation}
                  </option>
                ))}
              </select>
              <input
                value={mdName}
                onChange={(e) => setMdName(e.target.value)}
                placeholder="Display title (e.g. Managing Director)"
                className="w-full rounded-xl border bg-background px-3 py-2"
              />
            </div>
          </div>

          <div className="rounded-xl border bg-muted/30 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-bold text-foreground">
                  Composite Score Blend Weights (Organization-Level)
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Blends Dept. In-Charge, Nursing Supervisor (Clinical), and HR KPI scores into the composite score (must total 100%).
                </p>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                  totalBlendWeight === 100
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                    : "bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
                }`}
              >
                Total: {totalBlendWeight}%
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                  Dept. In-Charge (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={deptWeightPct}
                  onChange={(e) =>
                    setDeptWeightPct(Math.max(0, Math.min(100, Number(e.target.value) || 0)))
                  }
                  className="w-full rounded-lg border bg-background px-2 py-1.5 text-center font-bold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                  Nursing Super (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={nursingSuperWeightPct}
                  onChange={(e) =>
                    setNursingSuperWeightPct(Math.max(0, Math.min(100, Number(e.target.value) || 0)))
                  }
                  className="w-full rounded-lg border bg-background px-2 py-1.5 text-center font-bold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                  HR KPI (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={hrWeightPct}
                  onChange={(e) =>
                    setHrWeightPct(Math.max(0, Math.min(100, Number(e.target.value) || 0)))
                  }
                  className="w-full rounded-lg border bg-background px-2 py-1.5 text-center font-bold"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border font-semibold hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saveMutation.isPending || totalBlendWeight !== 100}
              onClick={() => saveMutation.mutate()}
              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold disabled:opacity-50"
            >
              {saveMutation.isPending
                ? "Saving..."
                : totalBlendWeight === 100
                  ? "Save Configuration"
                  : `Total Must Be 100% (${totalBlendWeight}%)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ReassignOfficerModal({
  open,
  onClose,
  report,
}: {
  open: boolean;
  onClose: () => void;
  report: AcrReport | null;
}) {
  const queryClient = useQueryClient();
  const [reportingStaffId, setReportingStaffId] = React.useState("");
  const [reportingOfficerName, setReportingOfficerName] = React.useState("");
  const [reportingTitle, setReportingTitle] = React.useState("");
  const [staffCategory, setStaffCategory] = React.useState<AcrStaffCategory>("NURSING");
  const [workflowTrack, setWorkflowTrack] = React.useState<AcrWorkflowTrack>("GENERAL");

  const staffOptionsQuery = useQuery({
    queryKey: ["acr-staff-options"],
    enabled: open,
    queryFn: async () => {
      const res = await fetch("/api/acr/staff-options");
      if (!res.ok) throw new Error("Failed to load staff");
      return res.json() as Promise<{
        hospital: Array<{ staffId: number; name: string; designation: string }>;
        acon: Array<{ staffId: number; name: string; designation: string }>;
      }>;
    },
  });

  React.useEffect(() => {
    if (report) {
      setReportingStaffId(report.reportingStaffId ? String(report.reportingStaffId) : "");
      setReportingOfficerName(report.reportingOfficerName);
      setReportingTitle(report.reportingTitle);
      setStaffCategory(report.staffCategory);
      setWorkflowTrack(report.workflowTrack || "GENERAL");
    }
  }, [report]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!report) return;
      const res = await fetch(`/api/acr/reports/${report.id}/officers`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportingStaffId: reportingStaffId ? Number(reportingStaffId) : null,
          reportingOfficerName,
          reportingTitle,
          staffCategory,
          workflowTrack,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update dossier mapping");
      return data;
    },
    onSuccess: () => {
      toast.success("Updated reporting officer, workflow track, and KPI category.");
      queryClient.invalidateQueries({ queryKey: ["acr-reports"] });
      onClose();
    },
    onError: (err: any) => toast.error(err.message),
  });

  if (!open || !report) return null;

  const list =
    report.staffSource === "acon"
      ? staffOptionsQuery.data?.acon ?? []
      : staffOptionsQuery.data?.hospital ?? [];

  const reportingAutocompleteOptions: AutocompleteOption[] = list.map((s) => [
    String(s.staffId),
    `${s.name} (${s.employeeCode})`,
    `${s.designation}${s.departmentName ? ` • ${s.departmentName}` : ""}`,
  ]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-card border rounded-2xl shadow-xl w-full max-w-md overflow-visible">
        <div className="p-4 border-b flex items-center justify-between rounded-t-2xl">
          <h3 className="font-bold text-sm">
            Edit Officer, Track & Rubric ({report.acrNumber})
          </h3>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Approval Workflow Track</label>
            <select
              value={workflowTrack}
              onChange={(e) => setWorkflowTrack(e.target.value as AcrWorkflowTrack)}
              className="w-full rounded-xl border bg-background px-3 py-2"
            >
              <option value="CLINICAL">
                Clinical (Staff → Dept In-Charge → Nursing Super → HR → AGM → GM → MS → MD)
              </option>
              <option value="GENERAL">
                Non-Clinical (Staff → Dept In-Charge → Executive (MGT) → AGM → GM → MS/COO → MD)
              </option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">KPI Category</label>
            <select
              value={staffCategory}
              onChange={(e) => setStaffCategory(e.target.value as AcrStaffCategory)}
              className="w-full rounded-xl border bg-background px-3 py-2"
            >
              {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Autocomplete
              label="Dept. In-Charge (Reporting Officer)"
              value={reportingStaffId}
              onChange={(val) => {
                setReportingStaffId(val);
                const found = list.find((s) => String(s.staffId) === val);
                if (found) {
                  setReportingOfficerName(found.name);
                  setReportingTitle(found.designation);
                }
              }}
              options={reportingAutocompleteOptions}
              placeholder="Search reporting officer by name or designation..."
            />
            <input
              value={reportingOfficerName}
              onChange={(e) => setReportingOfficerName(e.target.value)}
              placeholder="Reporting officer name"
              className="w-full rounded-xl border bg-background px-3 py-2"
            />
            <input
              value={reportingTitle}
              onChange={(e) => setReportingTitle(e.target.value)}
              placeholder="Reporting officer title"
              className="w-full rounded-xl border bg-background px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border font-semibold hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate()}
              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold"
            >
              {mutation.isPending ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ReturnReasonModal({
  open,
  onClose,
  onConfirm,
  isPending,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
  isPending: boolean;
}) {
  const [reason, setReason] = React.useState("");
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-card border rounded-2xl shadow-xl w-full max-w-md overflow-visible">
        <div className="p-4 border-b flex items-center justify-between rounded-t-2xl">
          <h3 className="font-bold text-sm flex items-center gap-2 text-amber-600">
            <ShieldAlert className="w-4 h-4" />
            Return ACR for Revision
          </h3>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 space-y-3 text-xs">
          <p className="text-muted-foreground">
            Returning this dossier sends it one stage back and records your note in the confidential audit trail.
          </p>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Specify what needs clarification or correction..."
            className="w-full rounded-xl border bg-background px-3 py-2"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border font-semibold hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isPending || reason.trim().length < 3}
              onClick={() => onConfirm(reason.trim())}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold disabled:opacity-50"
            >
              {isPending ? "Returning..." : "Confirm Return"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SkipStageModal({
  open,
  onClose,
  report,
  onConfirm,
  isPending,
}: {
  open: boolean;
  onClose: () => void;
  report: AcrReport | null;
  onConfirm: (reason: string) => void;
  isPending: boolean;
}) {
  const [reason, setReason] = React.useState("");
  React.useEffect(() => {
    if (!open) setReason("");
  }, [open]);

  if (!open || !report) return null;

  const currentStageMeta = WORKFLOW_STAGES.find((s) => s.id === report.status);
  const nextStageId = getNextStageClient(report.status, report.workflowTrack);
  const nextStageMeta = nextStageId
    ? WORKFLOW_STAGES.find((s) => s.id === nextStageId)
    : null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-card border rounded-2xl shadow-xl w-full max-w-md overflow-visible">
        <div className="p-4 border-b flex items-center justify-between rounded-t-2xl">
          <h3 className="font-bold text-sm flex items-center gap-2 text-sky-700 dark:text-sky-400">
            <FastForward className="w-4 h-4" />
            HR Skip Workflow Stage ({report.acrNumber})
          </h3>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 space-y-3 text-xs">
          <div className="rounded-xl border bg-muted/40 p-3 space-y-1">
            <div>
              Employee: <strong>{report.employeeName}</strong>
            </div>
            <div>
              Current Stage:{" "}
              <strong className="text-amber-700 dark:text-amber-400">
                {currentStageMeta?.label || report.status}
              </strong>
            </div>
            <div>
              Next Stage:{" "}
              <strong className="text-emerald-700 dark:text-emerald-400">
                {nextStageMeta?.label || nextStageId || "None"}
              </strong>
            </div>
          </div>
          <p className="text-muted-foreground">
            Skipping advances this ACR forward by one stage and logs an immutable HR override in the Confidential Audit Trail.
          </p>
          <textarea
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason for skipping this stage (e.g., Officer on leave, cycle deadline closure)..."
            className="w-full rounded-xl border bg-background px-3 py-2"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border font-semibold hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isPending || !nextStageId || reason.trim().length < 3}
              onClick={() => onConfirm(reason.trim())}
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold disabled:opacity-50"
            >
              {isPending ? "Skipping..." : "Confirm Skip Stage"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function StaffExemptionsModal({
  open,
  onClose,
  initialTarget,
}: {
  open: boolean;
  onClose: () => void;
  initialTarget?: {
    staffSource: "hospital" | "acon";
    staffId: number;
    employeeName: string;
  } | null;
}) {
  const queryClient = useQueryClient();
  const [search, setSearch] = React.useState("");
  const [entityFilter, setEntityFilter] = React.useState<"ALL" | "hospital" | "acon">("ALL");
  const [selectedKeys, setSelectedKeys] = React.useState<string[]>([]);
  const [reason, setReason] = React.useState("Exempted from ACR process by HR");
  const [removeOpenDossiers, setRemoveOpenDossiers] = React.useState(true);

  React.useEffect(() => {
    if (open && initialTarget) {
      setSelectedKeys([`${initialTarget.staffSource}:${initialTarget.staffId}`]);
      setSearch(initialTarget.employeeName);
      setEntityFilter(initialTarget.staffSource);
    } else if (!open) {
      setSelectedKeys([]);
      setSearch("");
      setEntityFilter("ALL");
      setReason("Exempted from ACR process by HR");
      setRemoveOpenDossiers(true);
    }
  }, [open, initialTarget]);

  const exemptionsQuery = useQuery({
    queryKey: ["acr-exemptions"],
    enabled: open,
    queryFn: async () => {
      const res = await fetch("/api/acr/exemptions");
      if (!res.ok) throw new Error("Failed to load ACR exemptions");
      return res.json() as Promise<AcrExemptionRow[]>;
    },
  });

  const staffOptionsQuery = useQuery({
    queryKey: ["acr-staff-options"],
    enabled: open,
    queryFn: async () => {
      const res = await fetch("/api/acr/staff-options");
      if (!res.ok) throw new Error("Failed to load staff list");
      return res.json() as Promise<{
        hospital: Array<{
          staffId: number;
          employeeCode: string;
          name: string;
          designation: string;
          departmentName: string | null;
          staffSource: "hospital";
          entity: string;
          isExempted?: boolean;
        }>;
        acon: Array<{
          staffId: number;
          employeeCode: string;
          name: string;
          designation: string;
          departmentName: string | null;
          staffSource: "acon";
          entity: string;
          isExempted?: boolean;
        }>;
      }>;
    },
  });

  const bulkExemptMutation = useMutation({
    mutationFn: async () => {
      const items = selectedKeys.map((k) => {
        const [src, idStr] = k.split(":");
        return {
          staffSource: (src === "acon" ? "acon" : "hospital") as "hospital" | "acon",
          staffId: Number(idStr),
        };
      });
      const res = await fetch("/api/acr/exemptions/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items,
          reason: reason.trim(),
          removeOpenDossiers,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to exempt selected staff");
      return data as { exemptedCount: number; removedDossierCount: number };
    },
    onSuccess: (data) => {
      toast.success(
        `Exempted ${data.exemptedCount} staff from ACR process${
          data.removedDossierCount > 0
            ? ` and removed ${data.removedDossierCount} open dossier(s).`
            : "."
        }`
      );
      setSelectedKeys([]);
      setSearch("");
      queryClient.invalidateQueries({ queryKey: ["acr-exemptions"] });
      queryClient.invalidateQueries({ queryKey: ["acr-staff-options"] });
      queryClient.invalidateQueries({ queryKey: ["acr-reports"] });
      queryClient.invalidateQueries({ queryKey: ["acr-me"] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const restoreMutation = useMutation({
    mutationFn: async (exemptionId: number) => {
      const res = await fetch(`/api/acr/exemptions/${exemptionId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to remove ACR exemption");
      return data;
    },
    onSuccess: () => {
      toast.success("Staff member restored to ACR process.");
      queryClient.invalidateQueries({ queryKey: ["acr-exemptions"] });
      queryClient.invalidateQueries({ queryKey: ["acr-staff-options"] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  if (!open) return null;

  const exemptions = exemptionsQuery.data ?? [];
  const exemptedKeySet = new Set(exemptions.map((e) => `${e.staffSource}:${e.staffId}`));

  const allStaff = [
    ...(staffOptionsQuery.data?.hospital ?? []),
    ...(staffOptionsQuery.data?.acon ?? []),
  ].filter((s) => {
    const key = `${s.staffSource}:${s.staffId}`;
    if (exemptedKeySet.has(key)) return false;
    if (entityFilter !== "ALL" && s.staffSource !== entityFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = `${s.name} ${s.employeeCode} ${s.designation} ${s.departmentName || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const toggleKey = (key: string) => {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-card border rounded-2xl shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="p-4 sm:p-5 border-b flex items-center justify-between">
          <div>
            <h3 className="font-bold text-sm sm:text-base flex items-center gap-2 text-rose-700 dark:text-rose-400">
              <UserX className="w-4 h-4" />
              Staff Exempted from Entire ACR Process
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Exempted staff are skipped during cycle enrollment and do not require self-appraisal or evaluation.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-5 text-xs flex-1">
          {/* Add Staff to Exemption List */}
          <div className="rounded-xl border bg-muted/30 p-4 space-y-3">
            <div className="font-bold text-foreground flex items-center justify-between">
              <span>Add Staff to ACR Skip / Exemption List</span>
              {selectedKeys.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 font-semibold">
                  {selectedKeys.length} selected
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="relative sm:col-span-2">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search staff by name, code, designation, or department..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border bg-background"
                />
              </div>
              <select
                value={entityFilter}
                onChange={(e) => setEntityFilter(e.target.value as any)}
                className="rounded-lg border bg-background px-3 py-1.5"
              >
                <option value="ALL">All Entities</option>
                <option value="hospital">Hospital Only</option>
                <option value="acon">Nursing College Only</option>
              </select>
            </div>

            <div className="max-h-40 overflow-y-auto rounded-lg border bg-background divide-y">
              {staffOptionsQuery.isLoading ? (
                <div className="p-3 text-center text-muted-foreground">Loading active staff...</div>
              ) : allStaff.length === 0 ? (
                <div className="p-3 text-center text-muted-foreground">
                  No matching non-exempted staff found.
                </div>
              ) : (
                allStaff.slice(0, 80).map((s) => {
                  const key = `${s.staffSource}:${s.staffId}`;
                  const checked = selectedKeys.includes(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => toggleKey(key)}
                      className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 hover:bg-muted/50 ${
                        checked ? "bg-rose-50/60 dark:bg-rose-950/30" : ""
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-rose-600 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-muted-foreground shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="font-semibold truncate">
                            {s.name} <span className="text-muted-foreground font-mono">({s.employeeCode})</span>
                          </div>
                          <div className="text-[11px] text-muted-foreground truncate">
                            {s.designation} • {s.departmentName || "General"}
                          </div>
                        </div>
                      </div>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground shrink-0">
                        {s.staffSource === "acon" ? "ACON" : "Hospital"}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
              <div>
                <label className="block font-semibold mb-1">Exemption Reason</label>
                <input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g., Executive Management / Visiting Consultant / On Probation"
                  className="w-full rounded-lg border bg-background px-3 py-1.5"
                />
              </div>
              <label className="flex items-start gap-2 pt-5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={removeOpenDossiers}
                  onChange={(e) => setRemoveOpenDossiers(e.target.checked)}
                  className="mt-0.5 rounded"
                />
                <span className="text-[11px] text-muted-foreground">
                  Remove existing open (non-locked) ACR dossiers in active cycles for selected staff
                </span>
              </label>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={
                  bulkExemptMutation.isPending ||
                  selectedKeys.length === 0 ||
                  reason.trim().length < 3
                }
                onClick={() => bulkExemptMutation.mutate()}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold disabled:opacity-50 flex items-center gap-1.5"
              >
                <UserX className="w-3.5 h-3.5" />
                {bulkExemptMutation.isPending
                  ? "Exempting..."
                  : `Skip Full ACR for Selected (${selectedKeys.length})`}
              </button>
            </div>
          </div>

          {/* Currently Exempted List */}
          <div className="space-y-2">
            <div className="font-bold text-foreground flex items-center justify-between">
              <span>Currently Exempted Staff ({exemptions.length})</span>
              <span className="text-[11px] text-muted-foreground">
                Completed/locked historical dossiers are preserved
              </span>
            </div>

            {exemptionsQuery.isLoading ? (
              <div className="p-4 text-center text-muted-foreground border rounded-xl">
                Loading exemption list...
              </div>
            ) : exemptions.length === 0 ? (
              <div className="p-5 text-center text-muted-foreground border rounded-xl bg-muted/20">
                No staff members are currently exempted from the ACR process.
              </div>
            ) : (
              <div className="border rounded-xl overflow-hidden divide-y">
                {exemptions.map((ex) => (
                  <div
                    key={ex.id}
                    className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-muted/30"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-foreground">
                        {ex.employeeName}{" "}
                        <span className="font-mono text-muted-foreground">({ex.employeeCode})</span>
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {ex.designation} • {ex.departmentName || "General"} •{" "}
                        {ex.staffSource === "acon" ? "ACON" : "Hospital"}
                      </div>
                      <div className="text-[11px] text-rose-700 dark:text-rose-400 mt-0.5">
                        Reason: {ex.reason} <span className="text-muted-foreground">(by {ex.exemptedByName})</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={restoreMutation.isPending}
                      onClick={() => restoreMutation.mutate(ex.id)}
                      className="px-3 py-1.5 rounded-lg border text-xs font-semibold hover:bg-muted flex items-center gap-1.5 shrink-0 self-start sm:self-center"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-teal-600" />
                      Restore to ACR
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function DepartmentKpiModal({
  open,
  onClose,
  activeCycleId,
}: {
  open: boolean;
  onClose: () => void;
  activeCycleId: number | null;
}) {
  const queryClient = useQueryClient();
  const [scopeMode, setScopeMode] = React.useState<"department" | "category">("department");
  const [selectedDeptKey, setSelectedDeptKey] = React.useState<string>("");
  const [selectedCategory, setSelectedCategory] = React.useState<AcrStaffCategory>("NURSING");
  const [draftItems, setDraftItems] = React.useState<
    Array<{
      id?: number;
      section: string;
      title: string;
      description: string;
      weightage: number;
    }>
  >([]);
  const [newKpi, setNewKpi] = React.useState({
    section: "",
    title: "",
    description: "",
    weightage: 25,
  });

  const departmentsQuery = useQuery({
    queryKey: ["acr-departments"],
    enabled: open,
    queryFn: async () => {
      const res = await fetch("/api/acr/departments");
      if (!res.ok) throw new Error("Failed to load departments");
      return res.json() as Promise<{
        hospital: Array<{ id: number; name: string; staffSource: "hospital"; isClinical: boolean }>;
        acon: Array<{ id: number; name: string; staffSource: "acon"; isClinical: boolean }>;
      }>;
    },
  });

  const deptList = React.useMemo(() => {
    return [
      ...(departmentsQuery.data?.hospital ?? []),
      ...(departmentsQuery.data?.acon ?? []),
    ];
  }, [departmentsQuery.data]);

  React.useEffect(() => {
    if (open && !selectedDeptKey && deptList.length > 0) {
      setSelectedDeptKey(`${deptList[0].staffSource}:${deptList[0].id}`);
    }
  }, [open, selectedDeptKey, deptList]);

  const selectedDept = React.useMemo(() => {
    if (!selectedDeptKey) return null;
    const [src, idStr] = selectedDeptKey.split(":");
    return deptList.find((d) => d.staffSource === src && d.id === Number(idStr)) ?? null;
  }, [selectedDeptKey, deptList]);

  const criteriaQuery = useQuery({
    queryKey: ["acr-criteria", scopeMode, selectedDeptKey, selectedCategory],
    enabled: open && (scopeMode === "category" || Boolean(selectedDept)),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (scopeMode === "department" && selectedDept) {
        params.set("departmentId", String(selectedDept.id));
        params.set("staffSource", selectedDept.staffSource);
      } else {
        params.set("category", selectedCategory);
      }
      const res = await fetch(`/api/acr/criteria?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to load KPI criteria");
      return res.json() as Promise<AcrCriterion[]>;
    },
  });

  React.useEffect(() => {
    if (criteriaQuery.data) {
      setDraftItems(
        criteriaQuery.data.map((c) => ({
          id: c.id,
          section: c.section,
          title: c.title,
          description: c.description,
          weightage: Number(c.weightage || 0),
        }))
      );
    } else {
      setDraftItems([]);
    }
  }, [criteriaQuery.data, scopeMode, selectedDeptKey, selectedCategory]);

  const saveSetMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/acr/criteria/set", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: scopeMode,
          staffCategory: scopeMode === "category" ? selectedCategory : "ADMIN_FRONT_OFFICE",
          departmentId: scopeMode === "department" && selectedDept ? selectedDept.id : null,
          departmentName: scopeMode === "department" && selectedDept ? selectedDept.name : null,
          staffSource: scopeMode === "department" && selectedDept ? selectedDept.staffSource : null,
          kpis: draftItems.map((item) => ({
            ...(item.id ? { id: item.id } : {}),
            section: item.section.trim(),
            title: item.title.trim(),
            description: item.description.trim(),
            weightage: Number(item.weightage || 0),
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save KPI template");
      return data;
    },
    onSuccess: () => {
      toast.success("Saved KPI template (100% weightage validated).");
      queryClient.invalidateQueries({ queryKey: ["acr-criteria"] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const applyDeptMutation = useMutation({
    mutationFn: async () => {
      if (!selectedDept) throw new Error("Select a department first");
      const res = await fetch("/api/acr/criteria/apply-department", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          departmentId: selectedDept.id,
          staffSource: selectedDept.staffSource,
          ...(activeCycleId ? { cycleId: activeCycleId } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to apply department KPIs");
      return data as { updatedCount: number };
    },
    onSuccess: (data) => {
      toast.success(
        `Applied ${selectedDept?.name} KPIs to ${data.updatedCount} open dossier(s).`
      );
      queryClient.invalidateQueries({ queryKey: ["acr-reports"] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  if (!open) return null;

  const totalWeight = draftItems.reduce((acc, item) => acc + Number(item.weightage || 0), 0);
  const hasInvalidDraftRow = draftItems.some(
    (item) =>
      item.section.trim().length < 2 ||
      item.title.trim().length < 3 ||
      Number(item.weightage) < 1
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-card border rounded-2xl shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="p-4 sm:p-5 border-b flex items-center justify-between">
          <div>
            <h3 className="font-bold text-sm sm:text-base flex items-center gap-2">
              <ListChecks className="w-4 h-4 text-teal-600" />
              Department & Category KPI Templates
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Set custom KPIs per department (overrides category defaults) or edit default category templates. Individual staff KPIs can also be customized inside each dossier.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs flex-1">
          {/* Scope Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex gap-2 bg-muted p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setScopeMode("department")}
                className={`px-3 py-1.5 rounded-lg font-semibold ${
                  scopeMode === "department"
                    ? "bg-background shadow-xs text-foreground"
                    : "text-muted-foreground"
                }`}
              >
                Per Department KPIs
              </button>
              <button
                type="button"
                onClick={() => setScopeMode("category")}
                className={`px-3 py-1.5 rounded-lg font-semibold ${
                  scopeMode === "category"
                    ? "bg-background shadow-xs text-foreground"
                    : "text-muted-foreground"
                }`}
              >
                Category Defaults
              </button>
            </div>

            {scopeMode === "department" ? (
              <Select
                value={selectedDeptKey || undefined}
                onValueChange={setSelectedDeptKey}
              >
                <SelectTrigger className="w-full sm:w-72 rounded-xl text-xs bg-background">
                  <SelectValue placeholder="Select department..." />
                </SelectTrigger>
                <SelectContent>
                  {deptList.map((d) => (
                    <SelectItem key={`${d.staffSource}:${d.id}`} value={`${d.staffSource}:${d.id}`}>
                      {d.name} ({d.staffSource === "acon" ? "ACON" : d.isClinical ? "Clinical" : "Hospital"})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Select
                value={selectedCategory}
                onValueChange={(v) => setSelectedCategory(v as AcrStaffCategory)}
              >
                <SelectTrigger className="w-full sm:w-72 rounded-xl text-xs bg-background">
                  <SelectValue placeholder="Select category..." />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          {/* Existing / Draft KPIs List */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-foreground">
                Configured KPIs ({draftItems.length})
              </span>
              <div className="flex items-center gap-2">
                {draftItems.length > 0 && totalWeight !== 100 && (
                  <button
                    type="button"
                    onClick={() => {
                      const balanced = rebalanceWeightsTo100(
                        draftItems.map((d) => Number(d.weightage || 1))
                      );
                      setDraftItems((prev) =>
                        prev.map((d, i) => ({ ...d, weightage: balanced[i] }))
                      );
                    }}
                    className="px-2.5 py-0.5 rounded-full border border-indigo-300 bg-indigo-50 text-indigo-700 font-semibold hover:bg-indigo-100"
                  >
                    Auto-Balance 100%
                  </button>
                )}
                <span
                  className={`px-2.5 py-0.5 rounded-full font-bold ${
                    totalWeight === 100
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                      : "bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
                  }`}
                >
                  Total Weightage: {totalWeight}% {totalWeight === 100 ? "✓" : "(Must equal 100%)"}
                </span>
              </div>
            </div>

            {criteriaQuery.isLoading ? (
              <div className="p-4 text-center text-muted-foreground border rounded-xl">
                Loading KPIs...
              </div>
            ) : draftItems.length === 0 ? (
              <div className="p-4 text-center text-muted-foreground border rounded-xl bg-muted/20">
                {scopeMode === "department"
                  ? "No custom KPIs set for this department yet — it currently uses its Staff Category default template. Add KPIs below to customize this department."
                  : "No active KPIs for this category."}
              </div>
            ) : (
              <div className="space-y-2">
                {draftItems.map((item, idx) => (
                  <div
                    key={item.id ?? `draft-${idx}`}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded-xl border bg-muted/20 items-start"
                  >
                    <div className="sm:col-span-4">
                      <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                        Section
                      </label>
                      <input
                        value={item.section}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraftItems((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, section: val } : r))
                          );
                        }}
                        placeholder="Section"
                        className="w-full rounded-lg border bg-background px-2 py-1.5"
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                        KPI Title
                      </label>
                      <input
                        value={item.title}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraftItems((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, title: val } : r))
                          );
                        }}
                        placeholder="KPI Title"
                        className="w-full rounded-lg border bg-background px-2 py-1.5"
                      />
                    </div>
                    <div className="sm:col-span-1">
                      <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                        Wt %
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={item.weightage}
                        onChange={(e) => {
                          const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                          setDraftItems((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, weightage: val } : r))
                          );
                        }}
                        className="w-full rounded-lg border bg-background px-2 py-1.5 text-center font-bold"
                      />
                    </div>
                    <div className="sm:col-span-1 flex justify-end pt-4">
                      <button
                        type="button"
                        onClick={() =>
                          setDraftItems((prev) => prev.filter((_, i) => i !== idx))
                        }
                        title="Remove KPI"
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="sm:col-span-12">
                      <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                        Description
                      </label>
                      <AutoSizeTextarea
                        value={item.description}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraftItems((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, description: val } : r))
                          );
                        }}
                        placeholder="Measurement / target"
                        className="w-full min-h-[38px] rounded-lg bg-background px-2.5 py-1.5 text-xs text-foreground"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Add New KPI Row to Draft */}
          <div className="rounded-xl border bg-muted/30 p-3.5 space-y-2.5">
            <div className="font-bold text-foreground">
              Add KPI to {scopeMode === "department" ? selectedDept?.name : CATEGORY_LABELS[selectedCategory]}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-start">
              <div className="sm:col-span-4">
                <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                  Section
                </label>
                <input
                  value={newKpi.section}
                  onChange={(e) => setNewKpi((k) => ({ ...k, section: e.target.value }))}
                  placeholder="Section (e.g., Clinical Safety)"
                  className="w-full rounded-lg border bg-background px-2.5 py-1.5"
                />
              </div>
              <div className="sm:col-span-6">
                <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                  KPI Title
                </label>
                <input
                  value={newKpi.title}
                  onChange={(e) => setNewKpi((k) => ({ ...k, title: e.target.value }))}
                  placeholder="KPI Title"
                  className="w-full rounded-lg border bg-background px-2.5 py-1.5"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                  Wt %
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={newKpi.weightage}
                  onChange={(e) =>
                    setNewKpi((k) => ({ ...k, weightage: Number(e.target.value) || 0 }))
                  }
                  placeholder="Weight %"
                  className="w-full rounded-lg border bg-background px-2.5 py-1.5 text-center font-bold"
                />
              </div>
              <div className="sm:col-span-12">
                <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                  Description
                </label>
                <AutoSizeTextarea
                  value={newKpi.description}
                  onChange={(e) => setNewKpi((k) => ({ ...k, description: e.target.value }))}
                  placeholder="Description / measurement criteria (optional)"
                  className="w-full min-h-[38px] rounded-lg bg-background px-2.5 py-1.5 text-xs text-foreground"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={
                  newKpi.section.trim().length < 2 ||
                  newKpi.title.trim().length < 3 ||
                  newKpi.weightage < 1
                }
                onClick={() => {
                  setDraftItems((prev) => [
                    ...prev,
                    {
                      section: newKpi.section.trim(),
                      title: newKpi.title.trim(),
                      description: newKpi.description.trim(),
                      weightage: Number(newKpi.weightage),
                    },
                  ]);
                  setNewKpi({
                    section: "",
                    title: "",
                    description: "",
                    weightage: Math.max(1, 100 - (totalWeight + Number(newKpi.weightage))),
                  });
                }}
                className="px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold disabled:opacity-50 flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> Add KPI Row
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
            <div>
              {scopeMode === "department" && draftItems.length > 0 && (
                <button
                  type="button"
                  disabled={applyDeptMutation.isPending || totalWeight !== 100}
                  onClick={() => applyDeptMutation.mutate()}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-50"
                >
                  {applyDeptMutation.isPending
                    ? "Applying..."
                    : "Apply Saved Dept KPIs to Open Dossiers"}
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl border font-semibold hover:bg-muted"
              >
                Close
              </button>
              <button
                type="button"
                disabled={
                  saveSetMutation.isPending ||
                  draftItems.length === 0 ||
                  totalWeight !== 100 ||
                  hasInvalidDraftRow
                }
                onClick={() => saveSetMutation.mutate()}
                className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saveSetMutation.isPending
                  ? "Saving..."
                  : totalWeight === 100
                    ? "Save Template (100%)"
                    : `Save Blocked (${totalWeight}% / 100%)`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function StaffKpiModal({
  open,
  onClose,
  report,
}: {
  open: boolean;
  onClose: () => void;
  report: AcrReport | null;
}) {
  const queryClient = useQueryClient();
  const [rows, setRows] = React.useState<
    Array<{
      criterionCode: string;
      criterionSection: string;
      criterionTitle: string;
      criterionDescription: string;
      weightage: number;
    }>
  >([]);
  const [newKpi, setNewKpi] = React.useState({
    section: "",
    title: "",
    description: "",
    weightage: 10,
  });

  React.useEffect(() => {
    if (open && report) {
      setRows(
        report.scores.map((s) => ({
          criterionCode: s.criterionCode,
          criterionSection: s.criterionSection,
          criterionTitle: s.criterionTitle,
          criterionDescription: s.criterionDescription,
          weightage: Number(s.weightage || 0),
        }))
      );
      setNewKpi({ section: "", title: "", description: "", weightage: 10 });
    }
  }, [open, report]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!report) throw new Error("No dossier selected");
      const res = await fetch(`/api/acr/reports/${report.id}/kpis`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kpis: rows }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save staff KPIs");
      return data as AcrReport;
    },
    onSuccess: (updated) => {
      toast.success(`Saved ${updated.scores.length} KPI(s) for ${updated.employeeName}.`);
      queryClient.invalidateQueries({ queryKey: ["acr-reports"] });
      onClose();
    },
    onError: (err: any) => toast.error(err.message),
  });

  if (!open || !report) return null;

  const totalWeight = rows.reduce((acc, r) => acc + Number(r.weightage || 0), 0);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-card border rounded-2xl shadow-xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="p-4 sm:p-5 border-b flex items-center justify-between">
          <div>
            <h3 className="font-bold text-sm sm:text-base flex items-center gap-2">
              <ListChecks className="w-4 h-4 text-teal-600" />
              Individual Staff KPIs — {report.employeeName} ({report.acrNumber})
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {report.designation} • {report.departmentName} • Weights must total 100%.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-muted">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-3 text-xs flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-foreground">KPI Items ({rows.length})</span>
            <div className="flex items-center gap-2">
              {rows.length > 0 && totalWeight !== 100 && (
                <button
                  type="button"
                  onClick={() => {
                    const balanced = rebalanceWeightsTo100(
                      rows.map((r) => Number(r.weightage || 1))
                    );
                    setRows((prev) =>
                      prev.map((r, i) => ({ ...r, weightage: balanced[i] }))
                    );
                  }}
                  className="px-2.5 py-0.5 rounded-full border border-indigo-300 bg-indigo-50 text-indigo-700 font-semibold hover:bg-indigo-100"
                >
                  Auto-Balance 100%
                </button>
              )}
              <span
                className={`px-2.5 py-0.5 rounded-full font-bold ${
                  totalWeight === 100
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                    : "bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
                }`}
              >
                Total Weightage: {totalWeight}% {totalWeight === 100 ? "✓" : "(Must equal 100%)"}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            {rows.map((row, idx) => (
              <div
                key={row.criterionCode || idx}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded-xl border bg-muted/20 items-start"
              >
                <div className="sm:col-span-4">
                  <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                    Section
                  </label>
                  <input
                    value={row.criterionSection}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, criterionSection: val } : r))
                      );
                    }}
                    placeholder="Section"
                    className="w-full rounded-lg border bg-background px-2 py-1.5"
                  />
                </div>
                <div className="sm:col-span-6">
                  <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                    KPI Title
                  </label>
                  <input
                    value={row.criterionTitle}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, criterionTitle: val } : r))
                      );
                    }}
                    placeholder="KPI Title"
                    className="w-full rounded-lg border bg-background px-2 py-1.5"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                    Wt %
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={row.weightage}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                      setRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, weightage: val } : r))
                      );
                    }}
                    className="w-full rounded-lg border bg-background px-2 py-1.5 text-center font-bold"
                  />
                </div>
                <div className="sm:col-span-1 flex justify-end pt-4">
                  <button
                    type="button"
                    disabled={rows.length <= 1}
                    onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                    title="Remove KPI"
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="sm:col-span-12">
                  <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                    Description
                  </label>
                  <AutoSizeTextarea
                    value={row.criterionDescription}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, criterionDescription: val } : r))
                      );
                    }}
                    placeholder="Measurement / target criteria"
                    className="w-full min-h-[38px] rounded-lg bg-background px-2.5 py-1.5 text-xs text-foreground"
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Add New KPI Row to Staff Dossier */}
          <div className="rounded-xl border bg-muted/30 p-3.5 space-y-2.5">
            <div className="font-bold text-foreground">
              Add KPI to {report.employeeName}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-start">
              <div className="sm:col-span-4">
                <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                  Section
                </label>
                <input
                  value={newKpi.section}
                  onChange={(e) => setNewKpi((k) => ({ ...k, section: e.target.value }))}
                  placeholder="Section (e.g., Key Deliverable)"
                  className="w-full rounded-lg border bg-background px-2.5 py-1.5"
                />
              </div>
              <div className="sm:col-span-6">
                <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                  KPI Title
                </label>
                <input
                  value={newKpi.title}
                  onChange={(e) => setNewKpi((k) => ({ ...k, title: e.target.value }))}
                  placeholder="KPI Title"
                  className="w-full rounded-lg border bg-background px-2.5 py-1.5"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                  Wt %
                </label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={newKpi.weightage}
                  onChange={(e) =>
                    setNewKpi((k) => ({ ...k, weightage: Number(e.target.value) || 0 }))
                  }
                  placeholder="Weight %"
                  className="w-full rounded-lg border bg-background px-2.5 py-1.5 text-center font-bold"
                />
              </div>
              <div className="sm:col-span-12">
                <label className="block text-[10px] font-semibold text-muted-foreground mb-0.5">
                  Description
                </label>
                <AutoSizeTextarea
                  value={newKpi.description}
                  onChange={(e) => setNewKpi((k) => ({ ...k, description: e.target.value }))}
                  placeholder="Description / measurement criteria (optional)"
                  className="w-full min-h-[38px] rounded-lg bg-background px-2.5 py-1.5 text-xs text-foreground"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={
                  newKpi.section.trim().length < 2 ||
                  newKpi.title.trim().length < 2 ||
                  newKpi.weightage < 1
                }
                onClick={() => {
                  setRows((prev) => [
                    ...prev,
                    {
                      criterionCode: `custom_${report.id}_${Date.now().toString(36)}`,
                      criterionSection: newKpi.section.trim(),
                      criterionTitle: newKpi.title.trim(),
                      criterionDescription: newKpi.description.trim(),
                      weightage: Number(newKpi.weightage),
                    },
                  ]);
                  setNewKpi({
                    section: "",
                    title: "",
                    description: "",
                    weightage: Math.max(1, 100 - (totalWeight + Number(newKpi.weightage))),
                  });
                }}
                className="px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-bold disabled:opacity-50 flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" /> Add KPI Row
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border font-semibold hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={
                saveMutation.isPending ||
                totalWeight !== 100 ||
                rows.some(
                  (r) =>
                    r.criterionSection.trim().length < 2 ||
                    r.criterionTitle.trim().length < 2
                )
              }
              onClick={() => saveMutation.mutate()}
              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saveMutation.isPending
                ? "Saving..."
                : totalWeight === 100
                  ? "Save Staff KPIs (100%)"
                  : `Save Blocked (${totalWeight}% / 100%)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
