import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  UserCheck,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FileEdit,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/ui/input";
import { Card, CardContent } from "@/ui/card";
import { toast } from "sonner";
import { HrTenantToggle } from "@/components/hr/HrTenantToggle";

export function CollegeAttendanceMuster() {
  const queryClient = useQueryClient();
  const [selectedDate, setSelectedDate] = useState(
    new Date().toISOString().slice(0, 10)
  );

  const [reconcilingRecord, setReconcilingRecord] = useState<any | null>(null);
  const [reconcileForm, setReconcileForm] = useState({
    status: "Present",
    checkIn: "09:00",
    checkOut: "17:00",
    notes: "",
  });

  // Query daily muster
  const { data: muster, isLoading } = useQuery({
    queryKey: ["college-hr", "attendance", selectedDate],
    queryFn: async () => {
      const res = await fetch(`/api/college/hr/attendance?date=${selectedDate}`);
      if (!res.ok) throw new Error("Failed to load attendance muster");
      return res.json();
    },
  });

  // Reconcile Mutation
  const reconcileMutation = useMutation({
    mutationFn: async (payload: any) => {
      const res = await fetch("/api/college/hr/attendance/reconcile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to reconcile attendance");
      }
      return res.json();
    },
    onSuccess: () => {
      toast.success("Attendance reconciled successfully!");
      setReconcilingRecord(null);
      queryClient.invalidateQueries({ queryKey: ["college-hr", "attendance"] });
    },
    onError: (err: any) => toast.error(err.message || "Reconciliation failed"),
  });

  const musterList = muster || [];
  const presentCount = musterList.filter((m: any) => m.status === "Present").length;
  const fieldDutyCount = musterList.filter((m: any) => m.status === "On Field Duty").length;
  const leaveCount = musterList.filter((m: any) => m.status === "On Leave").length;
  const absentCount = musterList.filter((m: any) => m.status === "Absent").length;

  const handleOpenReconcile = (record: any) => {
    setReconcilingRecord(record);
    setReconcileForm({
      status: record.status || "Present",
      checkIn: record.checkIn || "09:00",
      checkOut: record.checkOut || "17:00",
      notes: record.reconciliationNotes || "",
    });
  };

  const handleSaveReconcile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reconcilingRecord) return;
    reconcileMutation.mutate({
      staffId: reconcilingRecord.staffId,
      date: selectedDate,
      status: reconcileForm.status,
      checkIn: reconcileForm.checkIn || null,
      checkOut: reconcileForm.checkOut || null,
      notes: reconcileForm.notes || null,
    });
  };

  return (
    <div className="flex-1 space-y-6 p-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <UserCheck className="h-7 w-7 text-teal-600 dark:text-teal-400" />
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Campus Attendance & Muster
            </h1>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Daily biometric logs, hospital clinical ward postings, and attendance reconciliation
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <HrTenantToggle />
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground font-medium">Select Date:</span>
            <Input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-40 text-xs h-9"
            />
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card className="border border-border/80 shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Present On-Campus</p>
              <h3 className="text-2xl font-bold tracking-tight text-foreground mt-0.5">{presentCount}</h3>
            </div>
            <div className="h-9 w-9 rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400 flex items-center justify-center">
              <CheckCircle2 size={18} />
            </div>
          </CardContent>
        </Card>

        <Card className="border border-border/80 shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Clinical Field Duty</p>
              <h3 className="text-2xl font-bold tracking-tight text-foreground mt-0.5">{fieldDutyCount}</h3>
            </div>
            <div className="h-9 w-9 rounded-full bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400 flex items-center justify-center">
              <Clock size={18} />
            </div>
          </CardContent>
        </Card>

        <Card className="border border-border/80 shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">On Approved Leave</p>
              <h3 className="text-2xl font-bold tracking-tight text-foreground mt-0.5">{leaveCount}</h3>
            </div>
            <div className="h-9 w-9 rounded-full bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400 flex items-center justify-center">
              <AlertTriangle size={18} />
            </div>
          </CardContent>
        </Card>

        <Card className="border border-border/80 shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Absent / Unmarked</p>
              <h3 className="text-2xl font-bold tracking-tight text-foreground mt-0.5">{absentCount}</h3>
            </div>
            <div className="h-9 w-9 rounded-full bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400 flex items-center justify-center">
              <XCircle size={18} />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Muster Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/60 text-xs font-semibold uppercase text-muted-foreground border-b border-border">
              <tr>
                <th className="px-4 py-3.5">Faculty Member</th>
                <th className="px-4 py-3.5">Department</th>
                <th className="px-4 py-3.5">Check-In</th>
                <th className="px-4 py-3.5">Check-Out</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5">Source</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-muted-foreground">
                    Loading daily muster...
                  </td>
                </tr>
              ) : musterList.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-muted-foreground">
                    No faculty found.
                  </td>
                </tr>
              ) : (
                musterList.map((row: any) => (
                  <tr key={row.staffId} className="hover:bg-muted/40 transition-colors">
                    {/* Member */}
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-foreground">{row.name}</div>
                      <div className="text-xs text-muted-foreground font-mono">
                        {row.employeeCode || `ID-${row.staffId}`} • {row.designation}
                      </div>
                    </td>

                    {/* Department */}
                    <td className="px-4 py-3.5 text-xs text-foreground">
                      {row.departmentName || "General Nursing"}
                    </td>

                    {/* Check In */}
                    <td className="px-4 py-3.5 font-mono text-xs text-foreground">
                      {row.checkIn || "--:--"}
                    </td>

                    {/* Check Out */}
                    <td className="px-4 py-3.5 font-mono text-xs text-foreground">
                      {row.checkOut || "--:--"}
                    </td>

                    {/* Status */}
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                          row.status === "Present"
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400"
                            : row.status === "On Field Duty"
                            ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400"
                            : row.status === "On Leave"
                            ? "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400"
                            : "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-400"
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>

                    {/* Source */}
                    <td className="px-4 py-3.5 text-xs text-muted-foreground">
                      {row.source || "None"}
                    </td>

                    {/* Actions */}
                    <td className="px-4 py-3.5 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleOpenReconcile(row)}
                        className="text-xs h-7 text-teal-600 border-teal-600/30 hover:bg-teal-50 dark:hover:bg-teal-950/40 gap-1"
                      >
                        <FileEdit size={12} />
                        Reconcile
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reconcile Modal */}
      {reconcilingRecord && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <FileEdit size={16} className="text-teal-600" />
                Reconcile Attendance — {reconcilingRecord.name}
              </h3>
              <button
                onClick={() => setReconcilingRecord(null)}
                className="text-muted-foreground hover:text-foreground text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveReconcile} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-foreground">Attendance Status</label>
                <select
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-hidden focus:ring-1 focus:ring-teal-500"
                  value={reconcileForm.status}
                  onChange={(e) => setReconcileForm({ ...reconcileForm, status: e.target.value })}
                >
                  <option value="Present">Present (Campus)</option>
                  <option value="On Field Duty">On Field Duty (Hospital Clinical Posting)</option>
                  <option value="Half Day">Half Day</option>
                  <option value="On Leave">On Approved Leave</option>
                  <option value="Absent">Absent</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">Check In Time</label>
                  <Input
                    type="time"
                    value={reconcileForm.checkIn}
                    onChange={(e) => setReconcileForm({ ...reconcileForm, checkIn: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">Check Out Time</label>
                  <Input
                    type="time"
                    value={reconcileForm.checkOut}
                    onChange={(e) => setReconcileForm({ ...reconcileForm, checkOut: e.target.value })}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-foreground">Reconciliation Reason & Notes</label>
                <Input
                  placeholder="e.g. In-charge endorsed biometric reader missed punch"
                  value={reconcileForm.notes}
                  onChange={(e) => setReconcileForm({ ...reconcileForm, notes: e.target.value })}
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setReconcilingRecord(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={reconcileMutation.isPending}
                  className="bg-teal-600 hover:bg-teal-700 text-white"
                >
                  {reconcileMutation.isPending ? "Saving..." : "Save Reconciliation"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
