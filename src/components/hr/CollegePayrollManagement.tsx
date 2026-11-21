import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  IndianRupee,
  RefreshCw,
  CheckCircle2,
  ShieldCheck,
  Eye,
  Printer,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/ui/input";
import { Card, CardContent } from "@/ui/card";
import { Badge } from "@/ui/badge";
import { toast } from "sonner";
import { HrTenantToggle } from "@/components/hr/HrTenantToggle";

export function CollegePayrollManagement() {
  const queryClient = useQueryClient();

  const currentYearMonth = new Date().toISOString().slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState(currentYearMonth);
  const [statusFilter, setStatusFilter] = useState("all");
  const [viewingSlip, setViewingSlip] = useState<any | null>(null);

  // Query payslips
  const { data: payslips, isLoading } = useQuery({
    queryKey: ["college-hr", "payroll", selectedMonth, statusFilter],
    queryFn: async () => {
      const params = new URLSearchParams({ month: selectedMonth });
      if (statusFilter !== "all") params.append("status", statusFilter);
      const res = await fetch(`/api/college/hr/payroll/payslips?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to load college payslips");
      return res.json();
    },
  });

  // Generate Batch Mutation
  const generateMutation = useMutation({
    mutationFn: async (month: string) => {
      const res = await fetch("/api/college/hr/payroll/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to generate payroll batch");
      }
      return res.json();
    },
    onSuccess: (data) => {
      toast.success(
        `Generated ${data.createdCount} draft payslips for month ${data.month} (${data.totalActiveFaculty} active faculty)`
      );
      queryClient.invalidateQueries({ queryKey: ["college-hr", "payroll"] });
    },
    onError: (err: any) => toast.error(err.message || "Failed to generate payroll"),
  });

  // Bulk Approve Mutation
  const bulkApproveMutation = useMutation({
    mutationFn: async ({ ids, stage }: { ids: number[]; stage: "PRINCIPAL" | "MANAGEMENT" }) => {
      const res = await fetch("/api/college/hr/payroll/payslips/bulk-approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, stage }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to approve payslips");
      }
      return res.json();
    },
    onSuccess: (data) => {
      toast.success(`Approved ${data.count} payslips successfully!`);
      queryClient.invalidateQueries({ queryKey: ["college-hr", "payroll"] });
    },
    onError: (err: any) => toast.error(err.message || "Failed to approve payslips"),
  });

  const slipList = payslips || [];

  // Summary aggregates
  const totalNet = slipList.reduce((acc: number, s: any) => acc + Number(s.netSalary || 0), 0);
  const totalBasic = slipList.reduce((acc: number, s: any) => acc + Number(s.basicSalary || 0), 0);
  const totalAcademicAllow = slipList.reduce(
    (acc: number, s: any) => acc + Number(s.academicAllowance || 0),
    0
  );
  const totalExamHonorarium = slipList.reduce(
    (acc: number, s: any) => acc + Number(s.examDutyHonorarium || 0),
    0
  );
  const totalDeductions = slipList.reduce(
    (acc: number, s: any) =>
      acc +
      Number(s.epf || 0) +
      Number(s.esi || 0) +
      Number(s.professionalTax || 0) +
      Number(s.tds || 0) +
      Number(s.leaveDeductions || 0) +
      Number(s.otherDeductions || 0),
    0
  );

  const draftSlipIds = slipList.filter((s: any) => s.status === "Draft").map((s: any) => s.id);
  const principalApprovedIds = slipList
    .filter((s: any) => s.status === "Approved by Principal")
    .map((s: any) => s.id);

  return (
    <div className="flex-1 space-y-6 p-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <IndianRupee className="h-7 w-7 text-teal-600 dark:text-teal-400" />
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              College Payroll & Salary Disbursals
            </h1>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Apex College of Nursing (ACON) — Monthly faculty compensation, academic allowances, and statutory EPF/ESI
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <HrTenantToggle />
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-40 text-xs h-9 font-medium"
            />
            <Button
              onClick={() => generateMutation.mutate(selectedMonth)}
              disabled={generateMutation.isPending}
              className="bg-teal-600 hover:bg-teal-700 text-white font-medium shadow-sm gap-2 text-xs"
            >
              <RefreshCw size={14} className={generateMutation.isPending ? "animate-spin" : ""} />
              Generate Payroll Batch
            </Button>
          </div>
        </div>
      </div>

      {/* KPI Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <Card className="border border-border/80 shadow-xs">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Total Net Payout</p>
            <h3 className="text-xl font-bold tracking-tight text-teal-600 dark:text-teal-400 mt-0.5">
              ₹{totalNet.toLocaleString("en-IN")}
            </h3>
            <span className="text-[11px] text-muted-foreground">{slipList.length} faculty slips</span>
          </CardContent>
        </Card>

        <Card className="border border-border/80 shadow-xs">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Basic Salaries</p>
            <h3 className="text-xl font-bold tracking-tight text-foreground mt-0.5">
              ₹{totalBasic.toLocaleString("en-IN")}
            </h3>
            <span className="text-[11px] text-muted-foreground">Base compensation</span>
          </CardContent>
        </Card>

        <Card className="border border-border/80 shadow-xs">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Academic Allowances</p>
            <h3 className="text-xl font-bold tracking-tight text-foreground mt-0.5">
              ₹{totalAcademicAllow.toLocaleString("en-IN")}
            </h3>
            <span className="text-[11px] text-muted-foreground">Faculty perks</span>
          </CardContent>
        </Card>

        <Card className="border border-border/80 shadow-xs">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Exam Duty Honorarium</p>
            <h3 className="text-xl font-bold tracking-tight text-foreground mt-0.5">
              ₹{totalExamHonorarium.toLocaleString("en-IN")}
            </h3>
            <span className="text-[11px] text-muted-foreground">Invigilation fees</span>
          </CardContent>
        </Card>

        <Card className="border border-border/80 shadow-xs">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-muted-foreground">Statutory Deductions</p>
            <h3 className="text-xl font-bold tracking-tight text-destructive mt-0.5">
              ₹{totalDeductions.toLocaleString("en-IN")}
            </h3>
            <span className="text-[11px] text-muted-foreground">EPF, ESI, TDS</span>
          </CardContent>
        </Card>
      </div>

      {/* Multi-tier Approval Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card p-3 rounded-xl border border-border shadow-xs">
        <div className="flex items-center gap-2">
          {[
            "all",
            "Draft",
            "Approved by Principal",
            "Approved by Management",
            "Disbursed",
          ].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                statusFilter === st
                  ? "bg-teal-600 text-white shadow-xs"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              {st === "all" ? "All Payslips" : st}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {draftSlipIds.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              disabled={bulkApproveMutation.isPending}
              onClick={() =>
                bulkApproveMutation.mutate({ ids: draftSlipIds, stage: "PRINCIPAL" })
              }
              className="text-xs gap-1.5 text-blue-600 border-blue-600/30 hover:bg-blue-50 dark:hover:bg-blue-950/40"
            >
              <CheckCircle2 size={13} />
              Approve All ({draftSlipIds.length}) — Principal
            </Button>
          )}

          {principalApprovedIds.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              disabled={bulkApproveMutation.isPending}
              onClick={() =>
                bulkApproveMutation.mutate({ ids: principalApprovedIds, stage: "MANAGEMENT" })
              }
              className="text-xs gap-1.5 text-teal-600 border-teal-600/30 hover:bg-teal-50 dark:hover:bg-teal-950/40"
            >
              <ShieldCheck size={13} />
              Approve All ({principalApprovedIds.length}) — Management
            </Button>
          )}
        </div>
      </div>

      {/* Payslips Table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/60 text-xs font-semibold uppercase text-muted-foreground border-b border-border">
              <tr>
                <th className="px-4 py-3.5">Payslip & Faculty</th>
                <th className="px-4 py-3.5">Department</th>
                <th className="px-4 py-3.5">Basic + Allowances</th>
                <th className="px-4 py-3.5">Exam Honorarium</th>
                <th className="px-4 py-3.5">Deductions</th>
                <th className="px-4 py-3.5">Net Salary</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-muted-foreground">
                    Loading payslips...
                  </td>
                </tr>
              ) : slipList.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-muted-foreground">
                    No payslips found for {selectedMonth}. Click "Generate Payroll Batch" to create.
                  </td>
                </tr>
              ) : (
                slipList.map((slip: any) => {
                  const slipDeductions =
                    Number(slip.epf || 0) +
                    Number(slip.esi || 0) +
                    Number(slip.professionalTax || 0) +
                    Number(slip.tds || 0) +
                    Number(slip.leaveDeductions || 0) +
                    Number(slip.otherDeductions || 0);

                  return (
                    <tr key={slip.id} className="hover:bg-muted/40 transition-colors">
                      {/* Payslip & Faculty */}
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-foreground">{slip.staffName}</div>
                        <div className="text-xs text-muted-foreground font-mono">
                          {slip.payslipNo} • {slip.employeeCode}
                        </div>
                      </td>

                      {/* Department */}
                      <td className="px-4 py-3.5 text-xs text-foreground">
                        {slip.departmentName || "General Nursing"}
                      </td>

                      {/* Basic + Allow */}
                      <td className="px-4 py-3.5 text-xs">
                        <div className="font-medium text-foreground">
                          ₹
                          {(
                            Number(slip.basicSalary || 0) +
                            Number(slip.hra || 0) +
                            Number(slip.conveyance || 0) +
                            Number(slip.academicAllowance || 0)
                          ).toLocaleString("en-IN")}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          Basic: ₹{Number(slip.basicSalary).toLocaleString("en-IN")}
                        </div>
                      </td>

                      {/* Honorarium */}
                      <td className="px-4 py-3.5 text-xs font-mono">
                        {Number(slip.examDutyHonorarium) > 0 ? (
                          <span className="text-teal-600 dark:text-teal-400 font-semibold">
                            ₹{Number(slip.examDutyHonorarium).toLocaleString("en-IN")}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">--</span>
                        )}
                      </td>

                      {/* Deductions */}
                      <td className="px-4 py-3.5 text-xs text-destructive font-mono">
                        ₹{slipDeductions.toLocaleString("en-IN")}
                      </td>

                      {/* Net Salary */}
                      <td className="px-4 py-3.5">
                        <div className="font-bold text-sm text-foreground">
                          ₹{Number(slip.netSalary).toLocaleString("en-IN")}
                        </div>
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                            slip.status === "Disbursed" || slip.status === "Paid"
                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400"
                              : slip.status.includes("Management")
                              ? "bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-400"
                              : slip.status.includes("Principal")
                              ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400"
                              : "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400"
                          }`}
                        >
                          {slip.status}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-3.5 text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setViewingSlip(slip)}
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                          title="View Payslip"
                        >
                          <Eye size={15} />
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Printable Payslip Modal */}
      {viewingSlip && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl shadow-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div>
                <h3 className="text-base font-bold text-foreground">
                  Salary Slip — {viewingSlip.month}
                </h3>
                <p className="text-xs text-muted-foreground font-mono">{viewingSlip.payslipNo}</p>
              </div>
              <button
                onClick={() => setViewingSlip(null)}
                className="text-muted-foreground hover:text-foreground text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Slip Card Details */}
            <div className="p-4 rounded-xl border border-border/80 bg-muted/20 space-y-3 text-xs">
              <div className="flex justify-between border-b border-border/40 pb-2">
                <div>
                  <div className="font-bold text-foreground">{viewingSlip.staffName}</div>
                  <div className="text-muted-foreground">
                    {viewingSlip.designation} • {viewingSlip.departmentName || "Nursing"}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-muted-foreground">{viewingSlip.employeeCode}</div>
                  <Badge variant="outline" className="text-[10px]">
                    {viewingSlip.status}
                  </Badge>
                </div>
              </div>

              {/* Earnings & Deductions Breakdown */}
              <div className="grid grid-cols-2 gap-4">
                {/* Earnings */}
                <div className="space-y-1.5">
                  <span className="font-semibold text-foreground uppercase text-[10px] tracking-wider">
                    Earnings
                  </span>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Basic:</span>
                    <span className="font-mono text-foreground">
                      ₹{Number(viewingSlip.basicSalary).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">HRA:</span>
                    <span className="font-mono text-foreground">
                      ₹{Number(viewingSlip.hra).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Conveyance:</span>
                    <span className="font-mono text-foreground">
                      ₹{Number(viewingSlip.conveyance).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Academic Allow:</span>
                    <span className="font-mono text-foreground">
                      ₹{Number(viewingSlip.academicAllowance).toLocaleString("en-IN")}
                    </span>
                  </div>
                  {Number(viewingSlip.examDutyHonorarium) > 0 && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Exam Duty:</span>
                      <span className="font-mono text-teal-600 font-semibold">
                        ₹{Number(viewingSlip.examDutyHonorarium).toLocaleString("en-IN")}
                      </span>
                    </div>
                  )}
                </div>

                {/* Deductions */}
                <div className="space-y-1.5">
                  <span className="font-semibold text-foreground uppercase text-[10px] tracking-wider">
                    Deductions
                  </span>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">EPF (12%):</span>
                    <span className="font-mono text-foreground">
                      ₹{Number(viewingSlip.epf).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">ESI:</span>
                    <span className="font-mono text-foreground">
                      ₹{Number(viewingSlip.esi).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Prof Tax:</span>
                    <span className="font-mono text-foreground">
                      ₹{Number(viewingSlip.professionalTax).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">TDS:</span>
                    <span className="font-mono text-foreground">
                      ₹{Number(viewingSlip.tds).toLocaleString("en-IN")}
                    </span>
                  </div>
                </div>
              </div>

              {/* Net Payout Summary */}
              <div className="pt-2 border-t border-border/60 flex justify-between items-center">
                <span className="font-bold text-foreground text-sm">Net Salary Disbursable:</span>
                <span className="font-bold text-base text-teal-600 dark:text-teal-400">
                  ₹{Number(viewingSlip.netSalary).toLocaleString("en-IN")}
                </span>
              </div>

              {/* Bank Account */}
              <div className="text-[11px] text-muted-foreground pt-1 border-t border-border/40">
                Credit to: {viewingSlip.bankName || "SBI"} • A/C: {viewingSlip.accountNumber || "N/A"}{" "}
                • IFSC: {viewingSlip.ifscCode || "N/A"}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.print()}
                className="gap-1.5 text-xs"
              >
                <Printer size={13} />
                Print Slip
              </Button>
              <Button
                size="sm"
                onClick={() => setViewingSlip(null)}
                className="bg-teal-600 hover:bg-teal-700 text-white text-xs"
              >
                Done
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
