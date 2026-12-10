import { createFileRoute, Link } from "@tanstack/react-router";
import { Edit2, Plus, Eye, Landmark, User, GraduationCap, Award, Users, BookOpen, Stethoscope, ArrowRightLeft } from "lucide-react";
import * as React from "react";
import { DataTable, type ColumnDef } from "../../../components/DataTable";
import { ModuleLayout } from "../../../components/ModuleLayout";
import { useRpcQuery } from "../../../lib/query";
import { useQuery } from "@tanstack/react-query";
import { client } from "../../../services/rpc";
import type { StaffRow } from "../../../types";
import { Button } from "../../../ui/button";
import { Card, CardContent } from "../../../ui/card";
import { cn } from "@/utils/cn";
import { Badge } from "@/ui/badge";
import { useUserPermissions } from "../../../lib/permissions";
import { HrTenantProvider, useHrTenant } from "../../../lib/hr-tenant-context";
import { HrTenantToggle } from "../../../components/hr/HrTenantToggle";
import { StaffTransferDialog, type StaffTransferInitialData } from "../../../components/hr/StaffTransferDialog";

export const Route = createFileRoute("/_authenticated/hr/staff-list")({
  component: StaffListRoute,
});

function StaffListRoute() {
  return (
    <HrTenantProvider>
      <StaffListContent />
    </HrTenantProvider>
  );
}

function StaffListContent() {
  const { currentStaff, isAdmin, isHr, isManagementApprover } = useUserPermissions();
  const { activeTenant, canManageHospitalStaff } = useHrTenant();
  const isAdminOrHr = isAdmin || isHr;
  const canViewAllHospital = isAdminOrHr || isManagementApprover;

  const [transferOpen, setTransferOpen] = React.useState(false);
  const [transferStaff, setTransferStaff] = React.useState<StaffTransferInitialData | null>(null);

  // -------------------------------------------------------------------------
  // 1. HOSPITAL DATA QUERY (public.staff)
  // -------------------------------------------------------------------------
  const staffQuery = useRpcQuery<StaffRow[]>(
    ["staff"],
    () => client.hr.staff.$get(),
    { enabled: activeTenant === "hospital" && canManageHospitalStaff }
  );
  const deptsQuery = useRpcQuery<any[]>(
    ["masters-departments"],
    () => client.masters.departments.$get(),
    { enabled: activeTenant === "hospital" && canManageHospitalStaff }
  );

  const staffData = staffQuery.data ?? [];
  const deptsData = deptsQuery.data ?? [];

  const headOfDeptIds = deptsData
    .filter((d) => currentStaff && (d.headStaffId === currentStaff.staffId || d.subheadStaffId === currentStaff.staffId))
    .map((d) => d.id);

  const accessibleHospitalStaff = canViewAllHospital
    ? staffData
    : staffData.filter((s) => {
        if (currentStaff && s.staffId === currentStaff.staffId) return true;
        if (s.departmentId && headOfDeptIds.includes(s.departmentId)) return true;
        return false;
      });

  const [hospitalStatusFilter, setHospitalStatusFilter] = React.useState<"Active" | "ALL" | "Non-Active">("Active");

  const activeHospitalCount = accessibleHospitalStaff.filter((s) => (s.status || "Active").toLowerCase() === "active").length;
  const nonActiveHospitalCount = accessibleHospitalStaff.filter((s) => (s.status || "Active").toLowerCase() !== "active").length;
  const totalHospitalCount = accessibleHospitalStaff.length;

  const filteredHospitalStaff = accessibleHospitalStaff.filter((s) => {
    const isAct = (s.status || "Active").toLowerCase() === "active";
    if (hospitalStatusFilter === "Active") return isAct;
    if (hospitalStatusFilter === "Non-Active") return !isAct;
    return true; // "ALL"
  });

  // -------------------------------------------------------------------------
  // 2. COLLEGE DATA QUERY (acon.staff)
  // -------------------------------------------------------------------------
  const [collegeSearch, setCollegeSearch] = React.useState("");
  const [selectedCollegeDept, setSelectedCollegeDept] = React.useState<string>("all");

  const { data: collegeDepts = [] } = useQuery({
    queryKey: ["college-hr", "departments"],
    queryFn: async () => {
      const res = await fetch("/api/college/hr/departments");
      if (!res.ok) return [];
      return res.json();
    },
    enabled: activeTenant === "college",
  });

  const { data: collegeFacultyData, isLoading: isLoadingCollege } = useQuery({
    queryKey: ["college-hr", "faculty-unified", collegeSearch, selectedCollegeDept],
    queryFn: async () => {
      const params = new URLSearchParams({ pageSize: "100" });
      if (collegeSearch.trim()) params.append("search", collegeSearch.trim());
      if (selectedCollegeDept !== "all") params.append("departmentId", selectedCollegeDept);

      const res = await fetch(`/api/college/hr/faculty?${params.toString()}`);
      if (!res.ok) return { data: [] };
      return res.json();
    },
    enabled: activeTenant === "college",
  });

  const [collegeFacultyFilter, setCollegeFacultyFilter] = React.useState<"ALL" | "Teaching" | "Non-Teaching">("ALL");

  const collegeFacultyList = collegeFacultyData?.data || [];

  // College quick KPIs
  const totalFacultyCount = collegeFacultyList.length;
  const teachingFacultyCount = collegeFacultyList.filter((f: any) => f.facultyType === "Teaching").length;
  const nonTeachingCount = collegeFacultyList.filter((f: any) => f.facultyType !== "Teaching").length;
  const incQualifiedCount = collegeFacultyList.filter((f: any) => Boolean(f.rnNumber || f.incTeacherCode)).length;

  const filteredCollegeFacultyList = collegeFacultyList.filter((f: any) => {
    if (collegeFacultyFilter === "ALL") return true;
    if (collegeFacultyFilter === "Teaching") return f.facultyType === "Teaching";
    if (collegeFacultyFilter === "Non-Teaching") return f.facultyType !== "Teaching";
    return true;
  });

  // -------------------------------------------------------------------------
  // COLUMNS: HOSPITAL STAFF
  // -------------------------------------------------------------------------
  const hospitalStaffColumns: ColumnDef<StaffRow>[] = [
    ["employeeCode", "Code"],
    ["name", "Name"],
    ["role", "Role"],
    ["departmentName", "Department"],
    {
      id: "aadhar",
      label: "Aadhar",
      render: (row) => (row.aadhar ? `********${row.aadhar.slice(-4)}` : "-"),
    },
    {
      id: "pan",
      label: "PAN",
      render: (row) => (row.pan ? `${row.pan.slice(0, 2)}******${row.pan.slice(-2)}` : "-"),
    },
    {
      id: "status",
      label: "Status",
      render: (row) => (
        <Badge
          className={cn(
            row.status === "Active" && "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-900/30 font-bold",
            row.status === "Long Leave" && "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/30 dark:text-emerald-300 dark:border-emerald-900/30 font-bold",
            row.status === "Terminated" && "bg-destructive/10 text-destructive border-destructive/20 dark:bg-red-950/30 dark:text-red-300 dark:border-red-900/30 font-bold",
            row.status === "Resigned" && "bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-950/30 dark:text-slate-300 dark:border-slate-900/30 font-bold"
          )}
        >
          {row.status}
        </Badge>
      ),
    },
    {
      id: "actions",
      label: "Actions",
      render: (row) => (
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" asChild title="View Details">
            <Link to="/hr/view-staff" search={{ staffId: row.staffId, institution: "hospital" }}>
              <Eye size={16} />
            </Link>
          </Button>
          {isAdminOrHr && (
            <>
              <Button variant="ghost" size="icon" asChild title="Edit Staff">
                <Link to="/hr/add-staff" search={{ staffId: row.staffId, institution: "hospital" }}>
                  <Edit2 size={16} />
                </Link>
              </Button>
              <Button
                variant="ghost"
                size="icon"
                title="Transfer to Nursing College"
                onClick={() => {
                  setTransferStaff({
                    id: row.staffId,
                    name: row.name,
                    institution: "hospital",
                    role: row.role,
                    department: row.departmentName ?? undefined,
                  });
                  setTransferOpen(true);
                }}
              >
                <ArrowRightLeft size={16} className="text-teal-600 dark:text-teal-400" />
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];

  // -------------------------------------------------------------------------
  // COLUMNS: NURSING COLLEGE FACULTY
  // -------------------------------------------------------------------------
  const collegeFacultyColumns: ColumnDef<any>[] = [
    ["employeeCode", "Code"],
    ["name", "Full Name"],
    {
      id: "designation",
      label: "Academic Rank",
      render: (row) => (
        <div className="flex flex-col">
          <span className="font-semibold text-foreground">{row.designation}</span>
          <span className="text-[10.5px] text-muted-foreground">{row.facultyType || "Teaching"}</span>
        </div>
      ),
    },
    ["departmentName", "Academic Department"],
    {
      id: "rnNumber",
      label: "INC / State RN No.",
      render: (row) =>
        row.rnNumber ? (
          <Badge variant="outline" className="text-[10px] border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 font-mono">
            {row.rnNumber}
          </Badge>
        ) : (
          <span className="text-muted-foreground text-xs">—</span>
        ),
    },
    {
      id: "qualification",
      label: "Highest Qualification",
      render: (row) => <span className="text-xs text-muted-foreground">{row.highestQualification || "—"}</span>,
    },
    {
      id: "status",
      label: "Status",
      render: (row) => (
        <Badge
          className={cn(
            row.status === "Active" && "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 font-bold",
            row.status === "On Probation" && "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 font-bold",
            row.status === "Resigned" && "bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-950/30 dark:text-slate-300 font-bold"
          )}
        >
          {row.status || "Active"}
        </Badge>
      ),
    },
    {
      id: "actions",
      label: "Actions",
      render: (row) => (
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" asChild title="View Faculty Profile">
            <Link to="/hr/view-staff" search={{ staffId: row.staffId, institution: "college" }}>
              <Eye size={16} />
            </Link>
          </Button>
          <Button variant="ghost" size="icon" asChild title="Edit Faculty">
            <Link to="/hr/add-staff" search={{ staffId: row.staffId, institution: "college" }}>
              <Edit2 size={16} />
            </Link>
          </Button>
          {isAdminOrHr && (
            <Button
              variant="ghost"
              size="icon"
              title="Transfer to Acme Fertility & Healthcare Center"
              onClick={() => {
                setTransferStaff({
                  id: row.staffId,
                  name: row.name,
                  institution: "college",
                  role: row.designation,
                  department: row.departmentName,
                  hospitalStaffId: row.hospitalStaffId,
                });
                setTransferOpen(true);
              }}
            >
              <ArrowRightLeft size={16} className="text-blue-600 dark:text-blue-400" />
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <ModuleLayout
      title={activeTenant === "hospital" ? "Hospital Employee Details" : "Nursing College Faculty & Staff"}
      description={
        activeTenant === "hospital"
          ? "Staffing, compensation, shifts, and hospital employee records."
          : "Acme College of Nursing (ACON) — Teaching faculty, administrative, and support staff directory."
      }
      action={
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Institutional Multi-Tenant Toggle */}
          <HrTenantToggle />

          {isAdminOrHr && (
            <Button
              variant="outline"
              onClick={() => {
                setTransferStaff(null);
                setTransferOpen(true);
              }}
              className="gap-1.5 border-teal-600/30 text-teal-700 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40"
            >
              <ArrowRightLeft size={15} /> Transfer Staff
            </Button>
          )}

          {activeTenant === "hospital" ? (
            isAdminOrHr && (
              <Button asChild className="gap-1.5 shadow-sm">
                <Link to="/hr/add-staff" search={{ institution: "hospital" }}>
                  <Plus size={16} /> Add Hospital Staff
                </Link>
              </Button>
            )
          ) : (
            <Button asChild className="gap-1.5 bg-teal-600 hover:bg-teal-700 text-white font-medium shadow-sm">
              <Link to="/hr/add-staff" search={{ institution: "college" }}>
                <Plus size={16} /> Onboard Faculty
              </Link>
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {/* College Mode Quick KPI Header */}
        {activeTenant === "college" && (
          <div className="space-y-3 mb-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <Card className="border border-border/80 shadow-2xs">
                <CardContent className="p-3.5 flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-teal-50 dark:bg-teal-950/40 text-teal-600 dark:text-teal-400">
                    <Users size={18} />
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground font-medium">Total College Personnel</p>
                    <p className="text-xl font-bold text-foreground mt-0.5">{totalFacultyCount}</p>
                  </div>
                </CardContent>
              </Card>

              <Card className="border border-border/80 shadow-2xs">
                <CardContent className="p-3.5 flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400">
                    <BookOpen size={18} />
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground font-medium">Teaching Faculty</p>
                    <p className="text-xl font-bold text-foreground mt-0.5">{teachingFacultyCount}</p>
                  </div>
                </CardContent>
              </Card>

              <Card className="border border-border/80 shadow-2xs">
                <CardContent className="p-3.5 flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400">
                    <User size={18} />
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground font-medium">Non-Teaching & Support</p>
                    <p className="text-xl font-bold text-foreground mt-0.5">{nonTeachingCount}</p>
                  </div>
                </CardContent>
              </Card>

              <Card className="border border-border/80 shadow-2xs">
                <CardContent className="p-3.5 flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
                    <Award size={18} />
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground font-medium">INC Registered (RN/RM)</p>
                    <p className="text-xl font-bold text-foreground mt-0.5">{incQualifiedCount}</p>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Quick Filter Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCollegeFacultyFilter("ALL")}
                className={cn(
                  "px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer",
                  collegeFacultyFilter === "ALL"
                    ? "bg-teal-600 text-white border-teal-600 shadow-2xs"
                    : "bg-muted/40 text-muted-foreground border-border hover:bg-muted/80"
                )}
              >
                All Personnel ({totalFacultyCount})
              </button>
              <button
                type="button"
                onClick={() => setCollegeFacultyFilter("Teaching")}
                className={cn(
                  "px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer",
                  collegeFacultyFilter === "Teaching"
                    ? "bg-teal-600 text-white border-teal-600 shadow-2xs"
                    : "bg-muted/40 text-muted-foreground border-border hover:bg-muted/80"
                )}
              >
                Teaching Faculty ({teachingFacultyCount})
              </button>
              <button
                type="button"
                onClick={() => setCollegeFacultyFilter("Non-Teaching")}
                className={cn(
                  "px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer",
                  collegeFacultyFilter === "Non-Teaching"
                    ? "bg-teal-600 text-white border-teal-600 shadow-2xs"
                    : "bg-muted/40 text-muted-foreground border-border hover:bg-muted/80"
                )}
              >
                Non-Teaching & Support ({nonTeachingCount})
              </button>
            </div>
          </div>
        )}

        {/* Hospital Mode Status Filter Pills */}
        {activeTenant === "hospital" && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setHospitalStatusFilter("Active")}
              className={cn(
                "px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer",
                hospitalStatusFilter === "Active"
                  ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                  : "bg-muted/40 text-muted-foreground border-border hover:bg-muted/80"
              )}
            >
              Active Employees ({activeHospitalCount})
            </button>
            <button
              type="button"
              onClick={() => setHospitalStatusFilter("ALL")}
              className={cn(
                "px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer",
                hospitalStatusFilter === "ALL"
                  ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                  : "bg-muted/40 text-muted-foreground border-border hover:bg-muted/80"
              )}
            >
              All Employees ({totalHospitalCount})
            </button>
            <button
              type="button"
              onClick={() => setHospitalStatusFilter("Non-Active")}
              className={cn(
                "px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer",
                hospitalStatusFilter === "Non-Active"
                  ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                  : "bg-muted/40 text-muted-foreground border-border hover:bg-muted/80"
              )}
            >
              Non-Active / Exited ({nonActiveHospitalCount})
            </button>
          </div>
        )}

        {/* Main Directory Table */}
        <Card className="border-0 shadow-none md:border md:shadow-sm bg-transparent md:bg-white/70 dark:md:bg-slate-900/40 backdrop-blur">
          <CardContent className="p-0">
            {activeTenant === "hospital" ? (
              <DataTable
                rows={filteredHospitalStaff}
                columns={hospitalStaffColumns}
                enableFiltering
                enableSorting
                enablePagination
                filterPlaceholder="Search hospital staff..."
                isLoading={staffQuery.isLoading}
                renderMobileCard={(row) => (
                  <Card className="border border-border shadow-xs hover:shadow-sm transition-shadow">
                    <CardContent className="p-4 space-y-3.5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-350 font-bold text-xs border shadow-inner">
                          {row.name.split(" ").map((n) => n[0] || "").join("").toUpperCase().slice(0, 2) || "S"}
                        </div>
                        <div className="flex-1 min-w-0">
                          <h4 className="font-extrabold text-foreground text-sm truncate">{row.name}</h4>
                          <p className="text-xs text-muted-foreground font-mono mt-0.5">{row.employeeCode}</p>
                        </div>
                        <Badge
                          className={cn(
                            row.status === "Active" && "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 font-bold",
                            row.status === "Long Leave" && "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 font-bold",
                            row.status === "Terminated" && "bg-destructive/10 text-destructive border-destructive/20 dark:bg-red-950/30 dark:text-red-300 font-bold",
                            row.status === "Resigned" && "bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-950/30 dark:text-slate-300 font-bold"
                          )}
                        >
                          {row.status}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-2 gap-3 text-xs pt-3 border-t border-border/60">
                        <div className="space-y-1">
                          <span className="text-muted-foreground font-semibold flex items-center gap-1">
                            <User size={13} /> Role
                          </span>
                          <span className="font-medium text-foreground block truncate">{row.role}</span>
                        </div>
                        <div className="space-y-1">
                          <span className="text-muted-foreground font-semibold flex items-center gap-1">
                            <Landmark size={13} /> Department
                          </span>
                          <span className="font-medium text-foreground block truncate">{row.departmentName || "-"}</span>
                        </div>
                      </div>

                      <div className="flex gap-2 pt-3 border-t border-border/60">
                        <Button variant="outline" size="default" asChild className="flex-1 font-semibold h-9" title="View Details">
                          <Link to="/hr/view-staff" search={{ staffId: row.staffId, institution: "hospital" }}>
                            <Eye size={14} className="mr-1.5 text-muted-foreground" /> View
                          </Link>
                        </Button>
                        {isAdminOrHr && (
                          <Button variant="outline" size="default" asChild className="flex-1 font-semibold h-9" title="Edit Staff">
                            <Link to="/hr/add-staff" search={{ staffId: row.staffId, institution: "hospital" }}>
                              <Edit2 size={14} className="mr-1.5 text-muted-foreground" /> Edit
                            </Link>
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                )}
              />
            ) : (
              <DataTable
                rows={filteredCollegeFacultyList}
                columns={collegeFacultyColumns}
                enableFiltering
                enableSorting
                enablePagination
                filterPlaceholder="Search faculty name, code, designation, RN..."
                isLoading={isLoadingCollege}
                renderMobileCard={(row) => (
                  <Card className="border border-border shadow-xs hover:shadow-sm transition-shadow">
                    <CardContent className="p-4 space-y-3.5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-100 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 font-bold text-xs border border-teal-200 dark:border-teal-800">
                          <GraduationCap size={16} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <h4 className="font-extrabold text-foreground text-sm truncate">{row.name}</h4>
                          <p className="text-xs text-muted-foreground font-mono mt-0.5">{row.employeeCode}</p>
                        </div>
                        <Badge
                          className={cn(
                            row.status === "Active" && "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 font-bold",
                            row.status === "On Probation" && "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/30 dark:text-amber-300 font-bold",
                            row.status === "Resigned" && "bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-950/30 dark:text-slate-300 font-bold"
                          )}
                        >
                          {row.status || "Active"}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-2 gap-3 text-xs pt-3 border-t border-border/60">
                        <div className="space-y-1">
                          <span className="text-muted-foreground font-semibold flex items-center gap-1">
                            <GraduationCap size={13} /> Rank
                          </span>
                          <span className="font-medium text-foreground block truncate">{row.designation}</span>
                        </div>
                        <div className="space-y-1">
                          <span className="text-muted-foreground font-semibold flex items-center gap-1">
                            <Landmark size={13} /> Department
                          </span>
                          <span className="font-medium text-foreground block truncate">{row.departmentName || "-"}</span>
                        </div>
                      </div>

                      {row.rnNumber && (
                        <div className="pt-2 text-[11px] text-muted-foreground flex items-center gap-1.5 font-mono">
                          <Award size={12} className="text-emerald-600" /> RN: {row.rnNumber}
                        </div>
                      )}

                      <div className="flex gap-2 pt-3 border-t border-border/60">
                        <Button variant="outline" size="default" asChild className="flex-1 font-semibold h-9" title="View Details">
                          <Link to="/hr/view-staff" search={{ staffId: row.staffId, institution: "college" }}>
                            <Eye size={14} className="mr-1.5 text-muted-foreground" /> View
                          </Link>
                        </Button>
                        <Button variant="outline" size="default" asChild className="flex-1 font-semibold h-9" title="Edit Faculty">
                          <Link to="/hr/add-staff" search={{ staffId: row.staffId, institution: "college" }}>
                            <Edit2 size={14} className="mr-1.5 text-muted-foreground" /> Edit
                          </Link>
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )}
              />
            )}
          </CardContent>
        </Card>
      </div>

      <StaffTransferDialog
        open={transferOpen}
        onOpenChange={setTransferOpen}
        initialStaff={transferStaff}
      />
    </ModuleLayout>
  );
}
