import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Clock,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/ui/input";
import { Badge } from "@/ui/badge";
import { toast } from "sonner";
import { HrTenantToggle } from "@/components/hr/HrTenantToggle";

export function CollegeLeaveManagement() {
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState("all");
  const [showApplyModal, setShowApplyModal] = useState(false);
  const [reviewingLeave, setReviewingLeave] = useState<any | null>(null);
  const [reviewerNote, setReviewerNote] = useState("");

  const today = new Date().toISOString().slice(0, 10);
  const [newLeave, setNewLeave] = useState({
    staffId: "",
    leaveType: "Casual",
    startDate: today,
    endDate: today,
    isHalfDay: false,
    reason: "",
    substituteStaffId: "",
  });

  // Faculty list for dropdown
  const { data: facultyData } = useQuery({
    queryKey: ["college-hr", "faculty-all-dropdown"],
    queryFn: async () => {
      const res = await fetch("/api/college/hr/faculty?pageSize=100");
      if (!res.ok) return { data: [] };
      return res.json();
    },
  });

  // Leaves query
  const { data: leaves, isLoading } = useQuery({
    queryKey: ["college-hr", "leaves", statusFilter],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (statusFilter !== "all") params.append("status", statusFilter);
      const res = await fetch(`/api/college/hr/leaves?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to load leaves");
      return res.json();
    },
  });

  // Apply Leave Mutation
  const applyMutation = useMutation({
    mutationFn: async (payload: any) => {
      const res = await fetch("/api/college/hr/leaves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to submit leave request");
      }
      return res.json();
    },
    onSuccess: () => {
      toast.success("Leave request submitted successfully!");
      setShowApplyModal(false);
      queryClient.invalidateQueries({ queryKey: ["college-hr", "leaves"] });
    },
    onError: (err: any) => toast.error(err.message || "Failed to submit leave"),
  });

  // Review Leave Mutation (HOD / Principal)
  const reviewMutation = useMutation({
    mutationFn: async ({ id, action, reviewerNote }: any) => {
      const res = await fetch(`/api/college/hr/leaves/${id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reviewerNote }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to review leave");
      }
      return res.json();
    },
    onSuccess: () => {
      toast.success("Leave review action completed");
      setReviewingLeave(null);
      setReviewerNote("");
      queryClient.invalidateQueries({ queryKey: ["college-hr", "leaves"] });
    },
    onError: (err: any) => toast.error(err.message || "Failed to process review"),
  });

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLeave.reason.trim()) {
      toast.error("Please provide a reason for the leave");
      return;
    }
    applyMutation.mutate({
      staffId: newLeave.staffId ? Number(newLeave.staffId) : undefined,
      leaveType: newLeave.leaveType,
      startDate: newLeave.startDate,
      endDate: newLeave.endDate,
      isHalfDay: newLeave.isHalfDay,
      reason: newLeave.reason.trim(),
      substituteStaffId: newLeave.substituteStaffId ? Number(newLeave.substituteStaffId) : null,
    });
  };

  const leavesList = leaves || [];

  return (
    <div className="flex-1 space-y-6 p-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Clock className="h-7 w-7 text-teal-600 dark:text-teal-400" />
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Faculty & Staff Leave Management
            </h1>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Academic leave requests, summer/winter vacation allotments, and tiered HOD/Principal approvals
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <HrTenantToggle />
          <Button
            onClick={() => setShowApplyModal(true)}
            className="bg-teal-600 hover:bg-teal-700 text-white font-medium shadow-sm gap-2"
          >
            <Plus size={16} />
            Apply For Leave
          </Button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card p-3 rounded-xl border border-border shadow-xs">
        <div className="flex items-center gap-2">
          {["all", "Pending", "HOD Approved", "Principal Approved", "Rejected"].map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                statusFilter === s
                  ? "bg-teal-600 text-white shadow-xs"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              {s === "all" ? "All Requests" : s}
            </button>
          ))}
        </div>
        <div className="text-xs text-muted-foreground">
          {leavesList.length} leave application(s)
        </div>
      </div>

      {/* Leaves Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/60 text-xs font-semibold uppercase text-muted-foreground border-b border-border">
              <tr>
                <th className="px-4 py-3.5">Request No & Faculty</th>
                <th className="px-4 py-3.5">Leave Type</th>
                <th className="px-4 py-3.5">Duration & Dates</th>
                <th className="px-4 py-3.5">Reason & Remedial Cover</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-muted-foreground">
                    Loading leave requests...
                  </td>
                </tr>
              ) : leavesList.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-muted-foreground">
                    No leave requests found for this filter.
                  </td>
                </tr>
              ) : (
                leavesList.map((leave: any) => (
                  <tr key={leave.id} className="hover:bg-muted/40 transition-colors">
                    {/* Request & Faculty */}
                    <td className="px-4 py-3.5">
                      <div className="font-semibold text-foreground">{leave.staffName}</div>
                      <div className="text-xs text-muted-foreground font-mono">
                        {leave.requestNo} • {leave.designation}
                      </div>
                    </td>

                    {/* Leave Type */}
                    <td className="px-4 py-3.5">
                      <Badge variant="outline" className="text-xs font-medium">
                        {leave.leaveType}
                      </Badge>
                    </td>

                    {/* Duration */}
                    <td className="px-4 py-3.5 text-xs">
                      <div className="font-medium text-foreground">
                        {leave.startDate} to {leave.endDate}
                      </div>
                      <div className="text-muted-foreground">
                        {leave.isHalfDay ? "Half Day Session" : "Full Day(s)"}
                      </div>
                    </td>

                    {/* Reason */}
                    <td className="px-4 py-3.5 text-xs max-w-xs">
                      <div className="text-foreground truncate">{leave.reason}</div>
                      {leave.substituteName && (
                        <div className="text-muted-foreground text-[11px] mt-0.5">
                          Cover: {leave.substituteName}
                        </div>
                      )}
                    </td>

                    {/* Status */}
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                          leave.status === "Principal Approved"
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400"
                            : leave.status === "HOD Approved"
                            ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400"
                            : leave.status === "Rejected"
                            ? "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-400"
                            : "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400"
                        }`}
                      >
                        {leave.status}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="px-4 py-3.5 text-right">
                      {leave.status !== "Principal Approved" && leave.status !== "Rejected" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setReviewingLeave(leave);
                            setReviewerNote(leave.reviewerNote || "");
                          }}
                          className="text-xs h-7 text-teal-600 border-teal-600/30 hover:bg-teal-50 dark:hover:bg-teal-950/40"
                        >
                          Review
                        </Button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Apply Leave Modal */}
      {showApplyModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl shadow-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <Clock size={18} className="text-teal-600" />
                Apply for Academic Leave
              </h3>
              <button
                onClick={() => setShowApplyModal(false)}
                className="text-muted-foreground hover:text-foreground text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleApply} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-foreground">Faculty Member</label>
                <select
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-hidden focus:ring-1 focus:ring-teal-500"
                  value={newLeave.staffId}
                  onChange={(e) => setNewLeave({ ...newLeave, staffId: e.target.value })}
                >
                  <option value="">Current Authenticated User</option>
                  {facultyData?.data?.map((f: any) => (
                    <option key={f.staffId} value={f.staffId}>
                      {f.name} ({f.designation})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">Leave Classification</label>
                  <select
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
                    value={newLeave.leaveType}
                    onChange={(e) => setNewLeave({ ...newLeave, leaveType: e.target.value })}
                  >
                    <option value="Casual">Casual Leave</option>
                    <option value="Medical">Medical Leave</option>
                    <option value="Summer Vacation">Summer Vacation</option>
                    <option value="Winter Vacation">Winter Vacation</option>
                    <option value="Study Leave">Study Leave</option>
                    <option value="Exam Duty Leave">Exam Duty / Academic Deputation</option>
                  </select>
                </div>
                <div className="space-y-1 flex items-end pb-2">
                  <label className="flex items-center gap-2 font-medium text-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newLeave.isHalfDay}
                      onChange={(e) => setNewLeave({ ...newLeave, isHalfDay: e.target.checked })}
                      className="rounded border-input text-teal-600"
                    />
                    Half-Day Session
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">Start Date</label>
                  <Input
                    type="date"
                    value={newLeave.startDate}
                    onChange={(e) => setNewLeave({ ...newLeave, startDate: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">End Date</label>
                  <Input
                    type="date"
                    value={newLeave.endDate}
                    onChange={(e) => setNewLeave({ ...newLeave, endDate: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-foreground">Substitute Faculty (Covering Lectures)</label>
                <select
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
                  value={newLeave.substituteStaffId}
                  onChange={(e) => setNewLeave({ ...newLeave, substituteStaffId: e.target.value })}
                >
                  <option value="">None / Not Required</option>
                  {facultyData?.data?.map((f: any) => (
                    <option key={f.staffId} value={f.staffId}>
                      {f.name} ({f.departmentName || "Nursing"})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-foreground">
                  Reason for Leave <span className="text-destructive">*</span>
                </label>
                <Input
                  placeholder="e.g. Attending INC workshop / Family function / Medical recovery"
                  value={newLeave.reason}
                  onChange={(e) => setNewLeave({ ...newLeave, reason: e.target.value })}
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowApplyModal(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={applyMutation.isPending}
                  className="bg-teal-600 hover:bg-teal-700 text-white"
                >
                  {applyMutation.isPending ? "Submitting..." : "Submit Application"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Review Leave Modal */}
      {reviewingLeave && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <h3 className="text-base font-bold text-foreground">Review Leave Application</h3>
              <button
                onClick={() => setReviewingLeave(null)}
                className="text-muted-foreground hover:text-foreground text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-3 rounded-xl bg-muted/60 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Faculty:</span>
                <span className="font-bold text-foreground">{reviewingLeave.staffName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Type & Duration:</span>
                <span className="font-medium text-foreground">
                  {reviewingLeave.leaveType} ({reviewingLeave.startDate} to {reviewingLeave.endDate})
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Reason:</span>
                <p className="text-foreground mt-0.5">{reviewingLeave.reason}</p>
              </div>
            </div>

            <div className="space-y-1 text-xs">
              <label className="font-semibold text-foreground">Reviewer Note / Comments</label>
              <Input
                placeholder="Remarks or conditions..."
                value={reviewerNote}
                onChange={(e) => setReviewerNote(e.target.value)}
              />
            </div>

            <div className="flex flex-col sm:flex-row justify-end gap-2 pt-3 border-t border-border">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  reviewMutation.mutate({
                    id: reviewingLeave.id,
                    action: "REJECT",
                    reviewerNote,
                  })
                }
                disabled={reviewMutation.isPending}
                className="text-destructive hover:bg-destructive/10"
              >
                Reject Request
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  reviewMutation.mutate({
                    id: reviewingLeave.id,
                    action: "HOD_APPROVE",
                    reviewerNote,
                  })
                }
                disabled={reviewMutation.isPending}
                className="bg-blue-600 hover:bg-blue-700 text-white"
              >
                HOD Endorse
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() =>
                  reviewMutation.mutate({
                    id: reviewingLeave.id,
                    action: "PRINCIPAL_APPROVE",
                    reviewerNote,
                  })
                }
                disabled={reviewMutation.isPending}
                className="bg-teal-600 hover:bg-teal-700 text-white"
              >
                Principal Final Approve
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
