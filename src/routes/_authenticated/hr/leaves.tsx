import { useState, useMemo, useEffect } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { CalendarClock, AlertCircle, Calendar as CalendarIcon, Download, X, Plus, Paperclip, Search, SlidersHorizontal, ArrowUpRight, ArrowUpDown, ArrowUp, ArrowDown } from "lucide-react";
import { useForm, Controller } from "react-hook-form";
import { z } from "zod";
import { Field } from "../../../components/Field";
import { ModuleLayout } from "../../../components/ModuleLayout";
import { DataTable } from "../../../components/DataTable";
import { queryClient, useRpcQuery } from "../../../lib/query";
import { client } from "../../../services/rpc";
import type { StaffRow, LeaveTypeRow, LeaveRow } from "../../../types";
import { Button } from "../../../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../../ui/card";
import { Select } from "../../../ui/select";
import {
  Select as ShadcnSelect,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { Autocomplete } from "../../../ui/autocomplete";
import { formatDate } from "../../../utils/format";
import { cn } from "../../../utils/cn";
import { Badge } from "../../../ui/badge";
import { Label } from "../../../ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "../../../components/ui/popover";
import { Calendar } from "../../../components/ui/calendar";
import { format } from "date-fns";
import type { DateRange } from "react-day-picker";
import XLSX from "xlsx-js-style";
import { toast } from "../../../lib/toast";
import { HrTenantProvider, useHrTenant } from "../../../lib/hr-tenant-context";
import { HrTenantToggle } from "../../../components/hr/HrTenantToggle";
import { CollegeLeaveManagement } from "../../../components/hr/CollegeLeaveManagement";

export const Route = createFileRoute("/_authenticated/hr/leaves")({
  validateSearch: z.object({
    institution: z.enum(["hospital", "college"]).optional(),
  }).optional(),
  component: LeavesRoute,
});

function LeavesRoute() {
  const search = Route.useSearch() as { institution?: "hospital" | "college" } | undefined;
  return (
    <HrTenantProvider initialTenant={search?.institution}>
      <LeavesPageWrapper />
    </HrTenantProvider>
  );
}

function LeavesPageWrapper() {
  const { activeTenant } = useHrTenant();
  if (activeTenant === "college") {
    return <CollegeLeaveManagement />;
  }
  return <LeaveManagement />;
}

const leaveSchema = z.object({
  staffId: z.coerce.number().int().positive("Select an employee"),
  leaveType: z.string().min(2, "Select leave type"),
  startDate: z.string().min(1, "Select start date"),
  endDate: z.string().optional(),
  isHalfDay: z.boolean().default(false),
  reason: z.string().min(3, "Reason must be at least 3 characters")
}).refine((value) => {
  if (!value.isHalfDay && !value.endDate) return false;
  return true;
}, {
  path: ["endDate"],
  message: "Select end date"
}).refine((value) => {
  if (!value.startDate) return true;
  if (value.isHalfDay) return true;
  if (!value.endDate) return true;
  
  const startStr = value.startDate.slice(0, 10);
  const endStr = value.endDate.slice(0, 10);
  return endStr >= startStr;
}, {
  path: ["endDate"],
  message: "End date must be on or after start date."
});

function LeaveManagement() {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    setFileError(null);
    if (!selectedFile) {
      setFile(null);
      setFileName(null);
      return;
    }

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/gif",
      "image/webp",
      "application/pdf",
      "application/zip",
      "application/x-zip-compressed",
      "application/octet-stream"
    ];

    const extension = selectedFile.name.split('.').pop()?.toLowerCase();
    const isAllowedExtension = ["jpg", "jpeg", "png", "gif", "webp", "pdf", "zip"].includes(extension || "");

    if (!allowedTypes.includes(selectedFile.type) && !isAllowedExtension) {
      setFileError("Supported formats: Images, PDF, ZIP.");
      setFile(null);
      setFileName(null);
      return;
    }

    if (selectedFile.size > 5 * 1024 * 1024) {
      setFileError("File size exceeds 5MB limit.");
      setFile(null);
      setFileName(null);
      return;
    }

    setFile(selectedFile);
    setFileName(selectedFile.name);
  };

  const handleCloseForm = () => {
    leaveForm.reset({ leaveType: activeLeaveTypes[0] || "Casual Leave" });
    setFile(null);
    setFileName(null);
    setFileError(null);
    setShowForm(false);
  };
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [typeFilter, setTypeFilter] = useState("All");
  const [dateRange, setDateRange] = useState<DateRange | undefined>();
  const [sortBy, setSortBy] = useState("createdAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const changeSort = (key: string, direction: "asc" | "desc") => {
    setSortBy(key); setSortOrder(direction); setPage(1);
  };
  const limit = 10;

  const { session } = Route.useRouteContext() as { session?: any };
  const isAdmin = session.data?.user?.role === "admin";

  const staffQuery = useRpcQuery<StaffRow[]>(["staff"], () => client.hr.staff.$get());
  const leaveTypesQuery = useRpcQuery<LeaveTypeRow[]>(["masters-leave-types"], () => client.masters["leave-types"].$get());
  const leavesQuery = useRpcQuery<{ data: LeaveRow[]; total: number; page: number; limit: number }>(
    ["leaves", page, search, statusFilter, typeFilter, dateRange?.from, dateRange?.to, sortBy, sortOrder],
    () => client.hr.leaves.$get({
      query: {
        page: String(page),
        limit: String(limit),
        search,
        status: statusFilter,
        leaveType: typeFilter,
        startDate: dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : "",
        endDate: dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : "",
        sortBy,
        sortOrder
      }
    })
  );

  const activeLeaveTypes = (leaveTypesQuery.data ?? []).filter((r) => r.active).map((r) => r.name);
  const staffList = (staffQuery.data ?? []).map((staff) => [String(staff.staffId), `${staff.employeeCode} - ${staff.name}`] as [string, string]);

  const leaves = (leavesQuery.data?.data ?? []).map((leave, index) => ({
    ...leave,
    serialNo: ((leavesQuery.data?.page ?? page) - 1) * (leavesQuery.data?.limit ?? limit) + index + 1,
    dateRange: `${formatDate(leave.startDate)} to ${formatDate(leave.endDate)}`
  }));
  const hasActiveFilters = Boolean(search || statusFilter !== "All" || typeFilter !== "All" || dateRange?.from);
  const clearFilters = () => {
    setSearch(""); setStatusFilter("All"); setTypeFilter("All"); setDateRange(undefined); setPage(1);
  };
  
  const currentStaff = staffQuery.data?.find((s) => s.email === session.data?.user?.email);
  const canSelectStaff = isAdmin || session.data?.user?.role === "hr" || currentStaff?.isExecutive === true;
  // const pendingLeaves = leaves.filter((leave) => leave.status === "Pending");

  const leaveForm = useForm<z.input<typeof leaveSchema>, unknown, z.output<typeof leaveSchema>>({
    resolver: zodResolver(leaveSchema),
    defaultValues: { leaveType: activeLeaveTypes[0] || "Casual Leave" }
  });

  useEffect(() => {
    if (!canSelectStaff && currentStaff && !leaveForm.getValues("staffId")) {
      leaveForm.setValue("staffId", currentStaff.staffId);
    }
  }, [canSelectStaff, currentStaff, leaveForm]);

  const selectedStaffId = leaveForm.watch("staffId");
  const selectedLeaveType = leaveForm.watch("leaveType");

  const balanceQuery = useRpcQuery<{ leaveType: string; maxDays: number; takenDays: number; remainingDays: number }[]>(
    ["staff-leave-balance", selectedStaffId],
    () => client.hr.staff[":id"]["leave-balance"].$get({ param: { id: String(selectedStaffId) } }),
    { enabled: !!selectedStaffId }
  );

  const selectedTypeBalance = (balanceQuery.data ?? []).find(
    (b) => b.leaveType === selectedLeaveType
  );

  const startDateVal = leaveForm.watch("startDate");
  const endDateVal = leaveForm.watch("endDate");

  const isHalfDayVal = leaveForm.watch("isHalfDay");

  const requestedDays = useMemo(() => {
    if (!startDateVal) return 0;
    if (isHalfDayVal) return 0.5;
    if (!endDateVal) return 0;
    const startStr = startDateVal.slice(0, 10);
    const endStr = endDateVal.slice(0, 10);
    if (endStr < startStr) return 0;
    const start = new Date(`${startStr}T00:00:00Z`);
    const end = new Date(`${endStr}T00:00:00Z`);
    if (isNaN(start.getTime()) || isNaN(end.getTime())) return 0;
    return Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1);
  }, [startDateVal, endDateVal, isHalfDayVal]);

  const handleExportExcel = async () => {
    try {
      const params = new URLSearchParams({
        page: "1",
        limit: "100000",
        search,
        status: statusFilter,
        leaveType: typeFilter,
        startDate: dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : "",
        endDate: dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : "",
        sortBy,
        sortOrder,
      });
      const response = await fetch(`/api/hr/leaves?${params.toString()}`);
      if (!response.ok) throw new Error("Failed to fetch leave records for export");
      const result = await response.json() as { data: LeaveRow[] };

      if (!result.data.length) {
        toast.error("No leave records match the selected filters");
        return;
      }

      const exportRows = result.data.map((leave: LeaveRow & { createdAt?: string }, index: number) => {
        const start = leave.startDate.slice(0, 10);
        const end = leave.endDate.slice(0, 10);
        const duration = leave.isHalfDay
          ? 0.5
          : Math.max(1, Math.round((new Date(`${end}T00:00:00Z`).getTime() - new Date(`${start}T00:00:00Z`).getTime()) / 86400000) + 1);
        return {
          "Sl. No.": index + 1,
          "Request No": leave.requestNo,
          "Employee Code": leave.employeeCode,
          "Employee Name": leave.staffName,
          Department: leave.departmentName || "",
          "Leave Type": leave.leaveType,
          "Start Date": start,
          "End Date": end,
          "Duration (Days)": duration,
          "Half Day": leave.isHalfDay ? "Yes" : "No",
          Reason: leave.reason,
          Status: leave.status,
          "Reviewer Note": leave.reviewerNote || "",
          "Requested On": leave.createdAt ? format(new Date(leave.createdAt), "yyyy-MM-dd HH:mm") : "",
        };
      });

      const worksheet = XLSX.utils.json_to_sheet(exportRows);
      worksheet["!cols"] = [
        { wch: 9 },
        { wch: 18 }, { wch: 16 }, { wch: 24 }, { wch: 20 }, { wch: 20 },
        { wch: 13 }, { wch: 13 }, { wch: 16 }, { wch: 11 }, { wch: 36 },
        { wch: 26 }, { wch: 32 }, { wch: 19 },
      ];
      const range = XLSX.utils.decode_range(worksheet["!ref"] || "A1:A1");
      for (let column = range.s.c; column <= range.e.c; column += 1) {
        const cell = worksheet[XLSX.utils.encode_cell({ r: 0, c: column })];
        if (cell) {
          cell.s = {
            font: { bold: true, color: { rgb: "FFFFFF" } },
            fill: { fgColor: { rgb: "0F766E" } },
            alignment: { horizontal: "center", vertical: "center" },
          };
        }
      }
      worksheet["!freeze"] = { xSplit: 0, ySplit: 1 };
      worksheet["!autofilter"] = { ref: worksheet["!ref"] || "A1:N1" };

      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Leave Requests");
      const rangeLabel = dateRange?.from
        ? `${format(dateRange.from, "yyyyMMdd")}-${format(dateRange.to || dateRange.from, "yyyyMMdd")}`
        : "all-dates";
      XLSX.writeFile(workbook, `leave-requests-${rangeLabel}.xlsx`);
      toast.success(`Exported ${exportRows.length} leave records`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to export leave records");
    }
  };

  const submitLeave = leaveForm.handleSubmit(async (values) => {
    // Force end date to be equal to start date for half day leaves
    const finalEndDate = values.isHalfDay ? values.startDate : values.endDate!;
    const startStr = values.startDate.slice(0, 10);
    const endStr = finalEndDate.slice(0, 10);
    const start = new Date(`${startStr}T00:00:00Z`);
    const end = new Date(`${endStr}T00:00:00Z`);
    const days = values.isHalfDay ? 0.5 : Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000) + 1);

    const balance = (balanceQuery.data ?? []).find(b => b.leaveType === values.leaveType);
    if (balance && days > balance.remainingDays) {
      if (!confirm(`Warning: The requested leave duration (${days} days) exceeds the remaining leave balance (${balance.remainingDays} days) for ${values.leaveType}. Do you want to submit anyway?`)) {
        return;
      }
    }

    try {
      // Build multipart FormData — file goes as binary, not base64
      const formData = new FormData();
      formData.append("staffId", String(values.staffId));
      formData.append("leaveType", values.leaveType);
      formData.append("isHalfDay", String(values.isHalfDay));
      formData.append("startDate", startStr);
      formData.append("endDate", endStr);
      formData.append("reason", values.reason);
      if (file) {
        formData.append("supportingDocument", file);
      }

      const res = await fetch("/api/hr/leaves", {
        method: "POST",
        body: formData,
        // Do NOT set Content-Type — browser sets it with boundary automatically
        credentials: "include",
      });

      if (!res.ok) {
        const errData = (await res.json().catch(() => null)) as any;
        throw new Error(errData?.error || `HTTP error ${res.status}`);
      }
      leaveForm.reset({ leaveType: activeLeaveTypes[0] || "Casual Leave" });
      setFile(null);
      setFileName(null);
      setFileError(null);
      setPage(1);
      setSearch("");
      setStatusFilter("All");
      setTypeFilter("All");
      setSortBy("createdAt");
      setSortOrder("desc");
      setShowForm(false);
      queryClient.invalidateQueries({ queryKey: ["leaves"] });
      if (values.staffId) {
        queryClient.invalidateQueries({ queryKey: ["staff-leave-balance", String(values.staffId)] });
      }
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      const connectivity = !navigator.onLine || err instanceof TypeError
        ? " The request was not confirmed as saved. Keep this form open, check your connection, and submit again."
        : " Your request was not confirmed as saved. Review the leave list before retrying to avoid a duplicate.";
      alert("Failed to submit leave request: " + detail + connectivity);
    }
  });

  return (
    <ModuleLayout
      title="Leave Management"
      description="Request time off and manage employee leave approvals."
      action={
        <div className="flex flex-wrap items-center gap-2">
          <HrTenantToggle />
          <Button className="min-h-11 gap-2 rounded-lg shadow-sm" onClick={() => setShowForm(true)}>
            <Plus size={16} /> Request Leave
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Lists */}
        <div className="space-y-6">
        { /* {pendingLeaves.length > 0 && (
            <Card className="border-amber-200 bg-amber-50/10">
              <CardHeader>
                <CardTitle className="text-base text-amber-800">Pending Leave Approvals</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <LeaveApprovalTable rows={pendingLeaves} />
              </CardContent>
            </Card>
          )} */}

          <Card className="rounded-xl border-border/70 shadow-sm">
            <CardHeader className="space-y-4 border-b bg-muted/20 p-4 md:p-5 rounded-t-xl">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><CalendarClock size={20} /></div>
                  <div>
                    <CardTitle className="text-base font-semibold">Leave Request History</CardTitle>
                    <p className="mt-1 text-xs text-muted-foreground">Track requests, review status and manage time off.</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border bg-background px-3 py-1 text-xs font-medium tabular-nums">{leavesQuery.isLoading ? "Loading…" : `${leavesQuery.data?.total ?? 0} matching requests`}</span>
                  {hasActiveFilters && <Button variant="ghost" className="min-h-11 gap-1.5 text-xs" onClick={clearFilters}><X size={14} />Clear filters</Button>}
                </div>
              </div>
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"><SlidersHorizontal size={13} />Filters</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5 items-center gap-3 w-full">
                <div className="relative min-w-0">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <input
                  type="text"
                  aria-label="Search leave requests"
                  placeholder="Search requests or employees…"
                  className="h-11 w-full rounded-lg border border-input bg-background pl-9 pr-3 text-xs shadow-xs transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
                </div>
                <ShadcnSelect value={statusFilter} onValueChange={(val) => { setStatusFilter(val); setPage(1); }}>
                  <SelectTrigger aria-label="Filter by status" className="h-11 w-full min-w-0 rounded-lg bg-background text-xs">
                    <SelectValue placeholder="All Statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="All">All Statuses</SelectItem>
                    <SelectItem value="Pending">Pending</SelectItem>
                    <SelectItem value="Forwarded">Forwarded</SelectItem>
                    <SelectItem value="Pending Payroll Approval">Pending Payroll Approval</SelectItem>
                    <SelectItem value="Approved">Approved</SelectItem>
                    <SelectItem value="Rejected">Rejected</SelectItem>
                  </SelectContent>
                </ShadcnSelect>

                <ShadcnSelect value={typeFilter} onValueChange={(val) => { setTypeFilter(val); setPage(1); }}>
                  <SelectTrigger aria-label="Filter by leave type" className="h-11 w-full min-w-0 rounded-lg bg-background text-xs">
                    <SelectValue placeholder="All Leave Types" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="All">All Leave Types</SelectItem>
                    {activeLeaveTypes.map((t) => (
                      <SelectItem key={t} value={t}>{t}</SelectItem>
                    ))}
                  </SelectContent>
                </ShadcnSelect>

                <div className="flex min-w-0 items-center gap-1">
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn(
                          "h-11 min-w-0 w-full rounded-lg justify-start text-left text-xs font-normal px-3",
                          !dateRange?.from && "text-muted-foreground"
                        )}
                      >
                        <CalendarIcon className="mr-2 h-4 w-4 shrink-0" />
                        <span className="truncate">{dateRange?.from
                          ? dateRange.to
                            ? `${format(dateRange.from, "dd MMM yyyy")} - ${format(dateRange.to, "dd MMM yyyy")}`
                            : format(dateRange.from, "dd MMM yyyy")
                          : "Filter by leave dates"}</span>
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto max-w-[calc(100vw-2rem)] overflow-x-auto p-0" align="start">
                      <Calendar
                        mode="range"
                        selected={dateRange}
                        onSelect={(range) => {
                          setDateRange(range);
                          setPage(1);
                        }}
                        numberOfMonths={2}
                      />
                    </PopoverContent>
                  </Popover>
                  {dateRange?.from && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-11 shrink-0"
                      onClick={() => { setDateRange(undefined); setPage(1); }}
                      title="Clear date range"
                    >
                      <X size={14} />
                    </Button>
                  )}
                </div>



                <Button variant="outline" className="h-11 gap-2 rounded-lg border-primary/20 bg-background text-xs text-primary hover:bg-primary/5" onClick={handleExportExcel}>
                  <Download size={15} /> Export Excel
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {/* Desktop Table View */}
              <div className="hidden md:block [&_thead]:bg-muted/30 [&_th]:text-[11px] [&_th]:font-semibold [&_td]:text-xs [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-muted/20">
                <DataTable
                  rows={leaves}
                  enableSorting
                  sorting={{ key: sortBy, direction: sortOrder }}
                  onSortChange={changeSort}
                  columns={[
                    { id: "serialNo", label: "Sl. No.", sortable: false, className: "w-16 tabular-nums text-muted-foreground", headerClassName: "whitespace-nowrap", render: row => row.serialNo },
                    ["requestNo", "Request"],
                    { id: "staffName", label: "Employee", render: row => <span className="font-semibold text-foreground">{row.staffName}</span> },
                    ["departmentName", "Department"],
                    {
                      id: "leaveType",
                      label: "Type",
                      render: (row) => (
                        <div className="flex items-center gap-2">
                          <span>{row.leaveType}</span>
                          {(row as any).isHalfDay && (
                            <Badge variant="default" className="rounded-full border border-violet-200 bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-800 dark:border-violet-800 dark:bg-violet-950/50 dark:text-violet-300">Half Day</Badge>
                          )}
                        </div>
                      )
                    },
                    { id: "dateRange", label: "Dates", sortKey: "startDate", render: row => row.dateRange },
                    {
                      id: "status",
                      label: "Status",
                      render: (row) => (
                        <Badge
                          className={cn(
                            "rounded-full border px-2.5 py-1 text-[10px] font-semibold",
                            row.status === "Approved" && "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-900/30",
                            row.status === "Pending" && "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-900/30",
                            row.status === "Pending Payroll Approval" && "bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/30 dark:text-indigo-300 dark:border-indigo-900/30",
                            row.status === "Rejected" && "bg-destructive/10 text-destructive border-destructive/20 dark:bg-red-950/30 dark:text-red-300 dark:border-red-900/30",
                            row.status === "Forwarded" && "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/30 dark:text-blue-300 dark:border-blue-900/30"
                          )}
                        >
                          {row.status}
                        </Badge>
                      )
                    },
                    {
                      id: "action",
                      label: "Action",
                      render: (row) => (
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1.5 rounded-lg border-primary/20 text-xs text-primary hover:bg-primary/5"
                          asChild
                        >
                          <Link to="/hr/review-leave" search={{ leaveId: row.id }}>
                            View <ArrowUpRight size={13} aria-hidden="true" />
                          </Link>
                        </Button>
                      )
                    }
                  ]}
                  isLoading={leavesQuery.isLoading}
                />
              </div>

              {/* Mobile Card List View */}
              <div className="flex max-w-full items-center gap-1 overflow-x-auto border-b px-3 py-2 md:hidden" aria-label="Sort leave columns">
                {[["requestNo", "Request"], ["staffName", "Employee"], ["departmentName", "Department"], ["leaveType", "Type"], ["startDate", "Dates"], ["status", "Status"]].map(([key, label]) => {
                  const Icon = sortBy === key ? (sortOrder === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
                  return <Button key={key} variant={sortBy === key ? "secondary" : "ghost"} className="min-h-11 shrink-0 gap-1.5 px-2 text-xs" onClick={() => changeSort(key, sortBy === key && sortOrder === "asc" ? "desc" : "asc")} aria-label={`Sort by ${label} ${sortBy === key && sortOrder === "asc" ? "descending" : "ascending"}`}>
                    {label}<Icon size={12} aria-hidden="true" />
                  </Button>;
                })}
              </div>
              <div className="block md:hidden space-y-3 bg-muted/10 p-3">
                {leaves.length > 0 ? (
                  leaves.map((leave) => (
                    <div key={leave.id} className="rounded-xl border bg-card p-4 space-y-3 shadow-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-2 font-semibold text-xs text-foreground">
                          <span className="rounded-md bg-muted px-2 py-1 tabular-nums text-muted-foreground" aria-label={`Serial number ${leave.serialNo}`}>{leave.serialNo}</span>
                          {leave.requestNo}
                        </span>
                        <Badge
                          className={cn(
                            "rounded-full border px-2.5 py-1 text-[10px] font-semibold",
                            leave.status === "Approved" && "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-900/30",
                            leave.status === "Pending" && "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-900/30",
                            leave.status === "Pending Payroll Approval" && "bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/30 dark:text-indigo-300 dark:border-indigo-900/30",
                            leave.status === "Rejected" && "bg-destructive/10 text-destructive border-destructive/20 dark:bg-red-950/30 dark:text-red-300 dark:border-red-900/30",
                            leave.status === "Forwarded" && "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/30 dark:text-blue-300 dark:border-blue-900/30"
                          )}
                        >
                          {leave.status}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-xs">
                        <div className="col-span-2">
                          <p className="text-muted-foreground font-medium">Employee</p>
                          <p className="text-foreground font-semibold mt-0.5">{leave.staffName} <span className="text-muted-foreground font-normal">({leave.departmentName || "No Dept"})</span></p>
                        </div>
                        <div>
                          <p className="text-muted-foreground font-medium">Leave Type</p>
                          <p className="text-foreground font-semibold mt-0.5">{leave.leaveType}</p>
                        </div>
                        <div>
                          <p className="text-muted-foreground font-medium">Dates</p>
                          <p className="text-foreground font-semibold mt-0.5">{leave.dateRange}</p>
                        </div>
                      </div>

                      <div className="flex justify-end pt-1">
                        <Button
                          variant="outline"
                          className="w-full"
                          asChild
                        >
                          <Link to="/hr/review-leave" search={{ leaveId: leave.id }}>
                            View Details
                          </Link>
                        </Button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="p-8 text-center text-muted-foreground text-sm">
                    <CalendarClock size={24} className="mx-auto mb-2 text-muted-foreground/60" />
                    <p className="font-medium text-foreground">{leavesQuery.isLoading ? "Loading leave requests…" : "No leave requests found"}</p>
                    <p className="mt-1 text-xs">{hasActiveFilters ? "Try adjusting or clearing your filters." : "New leave requests will appear here."}</p>
                  </div>
                )}
              </div>

              {leavesQuery.data && (
                <div className="flex flex-col sm:flex-row items-center justify-between p-4 border-t gap-4 text-sm text-muted-foreground">
                  <div className="text-center sm:text-left">
                    Showing {leaves.length > 0 ? (page - 1) * limit + 1 : 0} to{" "}
                    {Math.min(leavesQuery.data.total, page * limit)} of {leavesQuery.data.total} requests
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
                    <Button
                      variant="outline"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page === 1}
                      className="flex-1 sm:flex-none"
                    >
                      Previous
                    </Button>
                    <div className="font-medium min-w-[70px] text-center text-xs">
                      Page {page} of {Math.max(1, Math.ceil(leavesQuery.data.total / limit))}
                    </div>
                    <Button
                      variant="outline"
                      onClick={() => setPage((p) => Math.min(Math.max(1, Math.ceil(leavesQuery.data.total / limit)), p + 1))}
                      disabled={page >= Math.ceil(leavesQuery.data.total / limit)}
                      className="flex-1 sm:flex-none"
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Leave Request Left-side Panel */}
      {showForm && (
        <>
          <div 
            className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs transition-opacity animate-in fade-in duration-200"
          />
          <div 
            className="fixed inset-y-0 left-0 z-50 w-full sm:w-96 bg-background border-r border-border shadow-2xl flex flex-col animate-in slide-in-from-left duration-300"
          >
            <div className="p-6 border-b border-border flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarClock className="text-primary" size={18} />
                <h3 className="font-semibold text-lg text-foreground">New Leave Request</h3>
              </div>
              <button 
                onClick={handleCloseForm}
                className="text-muted-foreground hover:text-foreground p-1.5 rounded-lg hover:bg-muted transition-colors cursor-pointer animate-in duration-100"
                type="button"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6">
              <form onSubmit={submitLeave} className="relative">
                {leaveForm.formState.isSubmitting && (
                  <div className="absolute inset-0 z-50 flex items-center justify-center bg-background/50 backdrop-blur-sm rounded-lg">
                    <div className="flex flex-col items-center gap-2">
                      <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
                      <p className="text-sm font-medium">Submitting...</p>
                    </div>
                  </div>
                )}
                <fieldset disabled={leaveForm.formState.isSubmitting} className="space-y-4">
                  {canSelectStaff ? (
                    <Autocomplete 
                      label="Employee" 
                      value={leaveForm.watch("staffId")?.toString() ?? ""}
                      onChange={(val) => leaveForm.setValue("staffId", val ? Number(val) : 0, { shouldValidate: true })}
                      options={staffList} 
                      placeholder="Search employee by name or code..."
                      error={leaveForm.formState.errors.staffId?.message}
                    />
                  ) : (
                    <>
                      <input type="hidden" {...leaveForm.register("staffId")} />
                      <Field label="Employee" value={currentStaff ? `${currentStaff.employeeCode} - ${currentStaff.name}` : "Loading..."} disabled />
                    </>
                  )}

                  {!!selectedStaffId && selectedTypeBalance && (
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1">
                      <p className="font-semibold text-slate-700 flex justify-between">
                        <span>{selectedLeaveType} Balance:</span>
                        <span className={cn(
                          selectedTypeBalance.remainingDays > 0 ? "text-emerald-600 font-bold" : "text-destructive font-bold"
                        )}>
                          {selectedTypeBalance.remainingDays} days remaining
                        </span>
                      </p>
                      <div className="flex justify-between text-muted-foreground">
                        <span>Allocated: {selectedTypeBalance.maxDays} days</span>
                        <span>Taken: {selectedTypeBalance.takenDays} days</span>
                      </div>
                    </div>
                  )}

                  <Select 
                    label="Type" 
                    {...leaveForm.register("leaveType")} 
                    options={activeLeaveTypes} 
                    error={leaveForm.formState.errors.leaveType?.message}
                  />

                  <div className="flex items-center gap-2">
                    <input type="checkbox" id="isHalfDay" {...leaveForm.register("isHalfDay")} />
                    <label htmlFor="isHalfDay" className="text-sm font-medium">Half Day Leave</label>
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label>Start Date</Label>
                    <Controller
                      control={leaveForm.control}
                      name="startDate"
                      render={({ field }) => (
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button
                              variant="outline"
                              className={cn(
                                "w-full justify-start text-left font-normal border border-input h-10 px-3 py-2 bg-background hover:bg-muted/30 text-sm rounded-lg cursor-pointer",
                                !field.value && "text-muted-foreground"
                              )}
                            >
                              <CalendarIcon className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
                              {field.value ? format(new Date(`${field.value.slice(0, 10)}T00:00:00`), "PPP") : <span>Pick a date</span>}
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                              mode="single"
                              selected={field.value ? new Date(`${field.value.slice(0, 10)}T00:00:00`) : undefined}
                              onSelect={(date) => field.onChange(date ? format(date, "yyyy-MM-dd") : "")}
                            />
                          </PopoverContent>
                        </Popover>
                      )}
                    />
                    {leaveForm.formState.errors.startDate?.message && (
                      <p className="text-xs text-red-500 mt-1">{leaveForm.formState.errors.startDate.message}</p>
                    )}
                  </div>

                  <div className="flex flex-col gap-1">
                    <Label>End Date</Label>
                    <Controller
                      control={leaveForm.control}
                      name="endDate"
                      render={({ field }) => (
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button
                              variant="outline"
                              disabled={isHalfDayVal}
                              className={cn(
                                "w-full justify-start text-left font-normal border border-input h-10 px-3 py-2 bg-background hover:bg-muted/30 text-sm rounded-lg cursor-pointer",
                                !field.value && "text-muted-foreground",
                                isHalfDayVal && "opacity-50 cursor-not-allowed"
                              )}
                            >
                              <CalendarIcon className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
                              {isHalfDayVal && startDateVal
                                ? format(new Date(`${startDateVal.slice(0, 10)}T00:00:00`), "PPP")
                                : field.value ? format(new Date(`${field.value.slice(0, 10)}T00:00:00`), "PPP") : <span>Pick a date</span>}
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                              mode="single"
                              selected={field.value ? new Date(`${field.value.slice(0, 10)}T00:00:00`) : undefined}
                              onSelect={(date) => field.onChange(date ? format(date, "yyyy-MM-dd") : "")}
                            />
                          </PopoverContent>
                        </Popover>
                      )}
                    />
                    {leaveForm.formState.errors.endDate?.message && (
                      <p className="text-xs text-red-500 mt-1">{leaveForm.formState.errors.endDate.message}</p>
                    )}
                  </div>

                  {requestedDays > 0 && selectedTypeBalance && (
                    <div className={cn(
                      "p-3 rounded-lg border text-xs flex gap-2 items-start",
                      requestedDays > selectedTypeBalance.remainingDays
                        ? "bg-red-50 border-red-200 text-red-800"
                        : "bg-emerald-50 border-emerald-200 text-emerald-800"
                    )}>
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <p className="font-semibold">
                          Requested duration: {requestedDays} {requestedDays === 1 ? "day" : "days"}
                        </p>
                        {requestedDays > selectedTypeBalance.remainingDays ? (
                          <p className="mt-0.5">
                            Warning: Exceeds remaining balance by {requestedDays - selectedTypeBalance.remainingDays} {requestedDays - selectedTypeBalance.remainingDays === 1 ? "day" : "days"}.
                          </p>
                        ) : (
                          <p className="mt-0.5">
                            Within remaining balance. New remaining: {selectedTypeBalance.remainingDays - requestedDays} days.
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  <Field 
                    label="Reason" 
                    {...leaveForm.register("reason")} 
                    error={leaveForm.formState.errors.reason?.message}
                  />

                  {/* Supporting Document file upload input */}
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="supporting-doc" className="text-xs font-semibold text-slate-700 dark:text-slate-350">Supporting Document (Optional)</Label>
                    <input
                      id="supporting-doc"
                      type="file"
                      accept="image/*,application/pdf,application/zip,application/x-zip-compressed"
                      onChange={handleFileChange}
                      className="w-full text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-primary/10 file:text-primary hover:file:bg-primary/20 file:cursor-pointer cursor-pointer border border-input rounded-lg p-1"
                    />
                    <p className="text-[10px] text-muted-foreground mt-0.5">Images, PDF, and ZIP formats up to 5MB are supported.</p>
                    {fileName && !fileError && (
                      <p className="text-xs text-emerald-650 dark:text-emerald-400 font-semibold flex items-center gap-1 mt-1">
                        <Paperclip size={12} /> Selected: {fileName}
                      </p>
                    )}
                    {fileError && (
                      <p className="text-xs text-red-500 font-semibold mt-1">{fileError}</p>
                    )}
                  </div>

                  <div className="flex gap-2 pt-2">
                    <Button type="button" variant="outline" className="flex-1" onClick={handleCloseForm}>
                      Cancel
                    </Button>
                    <Button type="submit" className="flex-1">
                      Submit Request
                    </Button>
                  </div>
                </fieldset>
              </form>
            </div>
          </div>
        </>
      )}
    </ModuleLayout>
  );
}
