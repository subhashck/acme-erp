import { zodResolver } from "@hookform/resolvers/zod";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { Plus, Edit2, ChevronDown, ChevronUp, Users, CalendarDays, Download, Clock, Trash2, Calendar as CalendarIcon, Palmtree, ChevronLeft, ChevronRight, Check, X, Eye, EyeOff, Building2, Search } from "lucide-react";
import { useForm, Controller } from "react-hook-form";
import { z } from "zod";
import { format, addDays, differenceInCalendarDays, parseISO } from "date-fns";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { Field } from "../../../components/Field";
import { ModuleLayout } from "../../../components/ModuleLayout";
import { queryClient, useRpcQuery } from "../../../lib/query";
import { client } from "../../../services/rpc";
import { useUserPermissions } from "../../../lib/permissions";
import { exportRosterToExcel } from "../../../lib/roster-export";
import { Button } from "../../../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../../../ui/card";
import { Select } from "../../../ui/select";
import { Autocomplete } from "../../../ui/autocomplete";
import { MonthPicker } from "../../../components/ui/month-picker";
import { Popover, PopoverContent, PopoverTrigger } from "../../../components/ui/popover";
import { Calendar } from "../../../components/ui/calendar";
import { cn } from "../../../lib/utils";
import type { RosterRow, StaffRow, DepartmentRow, ShiftRow } from "../../../types";
import {
  today,
  currentYearMonth,
  isoDate,
  rollingWeek,
  isActiveToday,
  SHIFT_CONFIG,
  getShiftConfig,
  isStaffOffDay,
  type WeeklyOffDayRule,
  type ApprovedOffDayRequest,
} from "../../../lib/roster-utils";
import {
  ShiftBadge,
  OnDutyCard,
  DailyGanttView,
  DayColumn,
  MonthlyTableView
} from "../../../components/RosterComponents";
import { HrTenantProvider, useHrTenant } from "../../../lib/hr-tenant-context";
import { HrTenantToggle } from "../../../components/hr/HrTenantToggle";
import { CollegeAcademicRoster } from "../../../components/hr/CollegeAcademicRoster";

export const Route = createFileRoute("/_authenticated/hr/roster")({
  validateSearch: z.object({
    departmentId: z.number().optional(),
    departmentIds: z.union([z.array(z.number()), z.string(), z.number()]).optional(),
    institution: z.enum(["hospital", "college"]).optional(),
  }),
  component: RosterRoute,
});

function RosterRoute() {
  const search = Route.useSearch();
  return (
    <HrTenantProvider initialTenant={search.institution}>
      <RosterPage departmentId={search.departmentId} departmentIds={search.departmentIds} />
    </HrTenantProvider>
  );
}

function RosterPage({
  departmentId,
  departmentIds,
}: {
  departmentId?: number;
  departmentIds?: number[] | string | number;
}) {
  const { activeTenant } = useHrTenant();
  if (activeTenant === "college") {
    return <CollegeAcademicRoster />;
  }
  return <HospitalRoster departmentId={departmentId} departmentIds={departmentIds} />;
}

// ── Zod schema ───────────────────────────────────────────────────────────────

const rosterSchema = z
  .object({
    staffId: z.coerce.number().positive("Select a staff member"),
    departmentId: z.coerce.number().positive("Select a department"),
    shiftId: z.coerce.number().positive("Select a shift"),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date"),
    notes: z.string().optional()
  })
  .refine((v) => v.endDate >= v.startDate, {
    path: ["endDate"],
    message: "End date must be on or after start date"
  })
  .refine(
    (v) => {
      const start = parseISO(v.startDate);
      const end = parseISO(v.endDate);
      return differenceInCalendarDays(end, start) <= 6;
    },
    {
      path: ["endDate"],
      message: "Assignment date range cannot exceed 7 days (1 week)"
    }
  );

type RosterInput = z.output<typeof rosterSchema>;

// ── DatePickerField Component ────────────────────────────────────────────────

function DatePickerField({
  label,
  value,
  onChange,
  error,
  disabledDate,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  disabledDate?: (date: Date) => boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const selectedDate = value ? parseISO(value) : undefined;

  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-foreground">{label}</span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className={cn(
              "w-full justify-start text-left font-normal bg-background px-3 h-10 border-input",
              !value && "text-muted-foreground"
            )}
          >
            <CalendarIcon className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
            {value ? format(parseISO(value), "PPP") : <span>Pick date</span>}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0 z-50" align="start">
          <Calendar
            mode="single"
            selected={selectedDate}
            onSelect={(date) => {
              if (date) {
                onChange(format(date, "yyyy-MM-dd"));
                setOpen(false);
              }
            }}
            disabled={disabledDate}
          />
        </PopoverContent>
      </Popover>
      {error && <p className="text-xs text-red-500 mt-0.5">{error}</p>}
    </div>
  );
}

// ── Main component ───────────────────────────────────────────────────────────

function HospitalRoster({
  departmentId,
  departmentIds
}: {
  departmentId?: number;
  departmentIds?: number[] | string | number;
}) {
  const navigate = useNavigate();
  const { session } = Route.useRouteContext() as { session?: any };

  const parsedInitialDeptIds = React.useMemo(() => {
    if (departmentIds) {
      if (Array.isArray(departmentIds)) return departmentIds.map(Number).filter(Boolean);
      if (typeof departmentIds === "number") return [departmentIds];
      if (typeof departmentIds === "string") return departmentIds.split(",").map(Number).filter(Boolean);
    }
    if (departmentId) return [departmentId];
    return [];
  }, [departmentId, departmentIds]);

  const [selectedDeptIds, setSelectedDeptIds] = React.useState<number[]>(parsedInitialDeptIds);
  const [deptSearchQuery, setDeptSearchQuery] = React.useState("");
  const [isDeptDropdownOpen, setIsDeptDropdownOpen] = React.useState(false);

  const [showForm, setShowForm] = React.useState(false);
  const [showTable, setShowTable] = React.useState(false);
  const [viewMode, setViewMode] = React.useState<"daily" | "monthly">("daily");
  const [dailyDate, setDailyDate] = React.useState(today());
  const [deletingId, setDeletingId] = React.useState<number | null>(null);
  const [editingId, setEditingId] = React.useState<number | null>(null);
  const [exportMonth, setExportMonth] = React.useState<string>(currentYearMonth());
  const [weekOffset, setWeekOffset] = React.useState(0);
  const [filterStaff, setFilterStaff] = React.useState("");
  const [filterShift, setFilterShift] = React.useState("");
  const [filterActive, setFilterActive] = React.useState(false);
  const [staffSearch, setStaffSearch] = React.useState("");
  const [selectedStaffId, setSelectedStaffId] = React.useState<number | null>(null);
  const [mobileDayIndex, setMobileDayIndex] = React.useState<number>(0);
  const [isMobileStaffPoolOpen, setIsMobileStaffPoolOpen] = React.useState<boolean>(true);
  const [visibleShiftIds, setVisibleShiftIds] = React.useState<number[]>([]);

  const touchStartX = React.useRef<number | null>(null);
  const touchStartY = React.useRef<number | null>(null);

  const deptIdsParam = selectedDeptIds.slice().sort().join(",");

  const staffQuery = useRpcQuery<StaffRow[]>(["staff"], () => client.hr.staff.$get());
  const deptsQuery = useRpcQuery<DepartmentRow[]>(["masters-departments"], () => client.masters.departments.$get());
  const shiftsQuery = useRpcQuery<ShiftRow[]>(["masters-shifts"], () => client.masters.shifts.$get());
  const rostersQuery = useRpcQuery<RosterRow[]>(
    ["rosters", deptIdsParam],
    () => {
      if (selectedDeptIds.length === 1) {
        return client.hr.roster.$get({ query: { departmentId: selectedDeptIds[0].toString() } });
      }
      return client.hr.roster.$get(
        selectedDeptIds.length > 0
          ? { query: { departmentIds: deptIdsParam } }
          : {}
      );
    }
  );

  const weeklyOffDaysQuery = useQuery({
    queryKey: ["weeklyOffDays", deptIdsParam],
    queryFn: async () => {
      const url = selectedDeptIds.length > 0
        ? `/api/hr/weekly-off-days?departmentIds=${deptIdsParam}`
        : `/api/hr/weekly-off-days`;
      const res = await fetch(url);
      if (!res.ok) return [];
      return (await res.json()) as WeeklyOffDayRule[];
    },
  });

  const offDayRequestsQuery = useQuery({
    queryKey: ["offDayRequests", "Approved", deptIdsParam],
    queryFn: async () => {
      const url = selectedDeptIds.length > 0
        ? `/api/hr/off-day-requests?status=Approved&departmentIds=${deptIdsParam}`
        : `/api/hr/off-day-requests?status=Approved`;
      const res = await fetch(url);
      if (!res.ok) return [];
      return (await res.json()) as ApprovedOffDayRequest[];
    },
  });

  const checkIsOffDay = React.useCallback(
    (staffId: number, dateStr: string) => {
      return isStaffOffDay(
        staffId,
        dateStr,
        weeklyOffDaysQuery.data ?? [],
        offDayRequestsQuery.data ?? []
      );
    },
    [weeklyOffDaysQuery.data, offDayRequestsQuery.data]
  );

  const pendingDrops = React.useRef(new Set<string>());
  const handleDropStaff = async (staffId: number, date: string, shiftId: number) => {
    if (checkIsOffDay(staffId, date)) {
      toast.error(`Cannot assign shift: ${date} is a scheduled off-day for this staff member.`);
      return;
    }
    const key = `${staffId}-${date}-${shiftId}`;
    if (pendingDrops.current.has(key)) return;
    pendingDrops.current.add(key);
    const staffMember = (staffQuery.data ?? []).find((s) => s.staffId === staffId);
    const targetDeptId = staffMember?.departmentId || selectedDeptIds[0];
    try {
      const res = await client.hr.roster.$post({
        json: {
          staffId,
          departmentId: targetDeptId,
          shiftId,
          startDate: date,
          endDate: date,
          notes: ""
        }
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error || `HTTP error ${res.status}`);
      }
      queryClient.invalidateQueries({ queryKey: ["rosters"] });
    } catch (err) {
      toast.error("Failed to assign staff: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      pendingDrops.current.delete(key);
    }
  };

  const handleTapAssign = async (staffId: number, date: string, shiftId: number) => {
    await handleDropStaff(staffId, date, shiftId);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return;
    const deltaX = e.changedTouches[0].clientX - touchStartX.current;
    const deltaY = e.changedTouches[0].clientY - touchStartY.current;
    touchStartX.current = null;
    touchStartY.current = null;
    if (Math.abs(deltaX) > 40 && Math.abs(deltaX) > Math.abs(deltaY) * 1.2) {
      setMobileDayIndex((curr) => Math.max(0, Math.min(7, curr + (deltaX < 0 ? 1 : -1))));
    }
  };

  const nursingSupersQuery = useQuery<any[]>({
    queryKey: ["masters-nursing-supers"],
    queryFn: async () => {
      const res = await fetch("/api/masters/nursing-supers");
      if (!res.ok) return [];
      return res.json();
    },
  });

  const allDepartments = deptsQuery.data ?? [];
  const { currentStaff, isAdmin, isHr, isManagementApprover } = useUserPermissions();
  const isHrOrAdmin = isAdmin || isHr;

  const isNursingSuper = (nursingSupersQuery.data ?? []).some(
    (ns: any) => currentStaff?.staffId && ns.staffId === currentStaff.staffId && ns.active
  );

  const departments = (isAdmin || isHr || isNursingSuper || isManagementApprover)
    ? allDepartments
    : allDepartments.filter((d: any) => currentStaff?.departmentId && d.id === currentStaff.departmentId);

  const selectedDepartments = React.useMemo(() => {
    return departments.filter((d: any) => selectedDeptIds.includes(d.id));
  }, [departments, selectedDeptIds]);

  const selectedDeptSummary = React.useMemo(() => {
    if (selectedDepartments.length === 0) return "No departments selected";
    if (selectedDepartments.length === departments.length && departments.length > 1) {
      return "All Departments";
    }
    if (selectedDepartments.length <= 2) {
      return selectedDepartments.map((d: any) => d.name).join(", ");
    }
    return `${selectedDepartments[0]?.name} + ${selectedDepartments.length - 1} more`;
  }, [selectedDepartments, departments.length]);

  const canAssign = isAdmin || selectedDepartments.some((dept: any) => {
    const isHead = currentStaff && dept.headStaffId === currentStaff.staffId;
    const isSub = currentStaff && dept.subheadStaffId === currentStaff.staffId;
    const isClinical = (dept as any)?.isClinical === true;
    return isHead || isSub || (isClinical && isNursingSuper) || (!isClinical && isHr);
  });

  const rosters = rostersQuery.data ?? [];
  const shifts = shiftsQuery.data ?? [];
  const todayStr = today();
  const week = rollingWeek(weekOffset * 7 - 1, 8);

  // Sync visible shift IDs from localStorage
  React.useEffect(() => {
    if (shifts.length === 0) return;
    const storageKey = selectedDeptIds.length > 0 ? `roster_visible_shifts_${selectedDeptIds.slice().sort().join("_")}` : `roster_visible_shifts`;
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const validIds = parsed.filter((id) => shifts.some((s) => s.id === id));
          if (validIds.length > 0) {
            setVisibleShiftIds(validIds);
            return;
          }
        }
      }
    } catch (e) {
      console.error("Failed to load shift preferences", e);
    }
    // Default: all active shifts visible
    setVisibleShiftIds(shifts.filter((s) => s.active).map((s) => s.id));
  }, [selectedDeptIds, shifts]);

  const toggleShiftVisibility = (shiftId: number) => {
    setVisibleShiftIds((prev) => {
      const next = prev.includes(shiftId)
        ? prev.filter((id) => id !== shiftId)
        : [...prev, shiftId];
      if (next.length === 0) {
        toast.info("At least one shift must remain visible");
        return prev;
      }
      try {
        const storageKey = selectedDeptIds.length > 0 ? `roster_visible_shifts_${selectedDeptIds.slice().sort().join("_")}` : `roster_visible_shifts`;
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch (e) {
        console.error("Failed to save shift preferences", e);
      }
      return next;
    });
  };

  const selectAllShifts = () => {
    const allIds = shifts.filter((s) => s.active).map((s) => s.id);
    setVisibleShiftIds(allIds);
    try {
      const storageKey = selectedDeptIds.length > 0 ? `roster_visible_shifts_${selectedDeptIds.slice().sort().join("_")}` : `roster_visible_shifts`;
      localStorage.setItem(storageKey, JSON.stringify(allIds));
    } catch (e) {}
  };

  const sortShiftsByStartTime = (a: ShiftRow, b: ShiftRow) => {
    const timeA = a.startTime || "";
    const timeB = b.startTime || "";
    if (timeA && timeB) {
      const cmp = timeA.localeCompare(timeB);
      if (cmp !== 0) return cmp;
    } else if (timeA) {
      return -1;
    } else if (timeB) {
      return 1;
    }
    return (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name);
  };

  const displayShifts = React.useMemo(() => {
    const list = visibleShiftIds.length === 0 ? shifts : shifts.filter((s) => visibleShiftIds.includes(s.id));
    return [...list].sort(sortShiftsByStartTime);
  }, [shifts, visibleShiftIds]);

  // Auto-select department when data arrives
  React.useEffect(() => {
    if (departments.length > 0) {
      if (selectedDeptIds.length === 0) {
        const defaultId = departments[0].id;
        setSelectedDeptIds([defaultId]);
        navigate({ to: "/hr/roster", search: { departmentIds: [defaultId] } });
      } else if (!isHrOrAdmin) {
        // If a non-admin user tries to access a department they aren't allowed to, redirect them
        const validIds = selectedDeptIds.filter((id) => departments.some((d: any) => d.id === id));
        if (validIds.length === 0) {
          const defaultId = departments[0].id;
          setSelectedDeptIds([defaultId]);
          navigate({ to: "/hr/roster", search: { departmentIds: [defaultId] }, replace: true });
        } else if (validIds.length !== selectedDeptIds.length) {
          setSelectedDeptIds(validIds);
          navigate({ to: "/hr/roster", search: { departmentIds: validIds }, replace: true });
        }
      }
    }
  }, [departments, selectedDeptIds, navigate, isHrOrAdmin]);

  const handleDepartmentToggle = (id: number) => {
    setSelectedDeptIds((prev) => {
      let next: number[];
      if (prev.includes(id)) {
        if (prev.length === 1) {
          toast.info("At least one department must remain selected");
          return prev;
        }
        next = prev.filter((dId) => dId !== id);
      } else {
        next = [...prev, id];
      }
      navigate({
        to: "/hr/roster",
        search: { departmentIds: next.length === 1 ? next[0] : next }
      });
      return next;
    });
    setSelectedStaffId(null);
  };

  const handleSelectAllDepartments = () => {
    const allIds = departments.map((d: any) => d.id);
    setSelectedDeptIds(allIds);
    navigate({
      to: "/hr/roster",
      search: { departmentIds: allIds }
    });
    setSelectedStaffId(null);
  };

  const handleResetDepartments = () => {
    if (departments.length === 0) return;
    const firstId = [departments[0].id];
    setSelectedDeptIds(firstId);
    navigate({
      to: "/hr/roster",
      search: { departmentIds: firstId }
    });
    setSelectedStaffId(null);
  };

  const filteredDepartments = React.useMemo(() => {
    if (!deptSearchQuery.trim()) return departments;
    const q = deptSearchQuery.toLowerCase();
    return departments.filter((d: any) => d.name.toLowerCase().includes(q));
  }, [departments, deptSearchQuery]);

  // ── Form ──────────────────────────────────────────────────────────────────

  const form = useForm<z.input<typeof rosterSchema>, unknown, RosterInput>({
    resolver: zodResolver(rosterSchema),
    defaultValues: {
      departmentId: selectedDeptIds[0] || 0,
      shiftId: 0,
      startDate: todayStr,
      endDate: isoDate(7)
    }
  });

  // Keep departmentId in sync with selected departments
  React.useEffect(() => {
    const curDept = form.getValues("departmentId");
    if ((!curDept || !selectedDeptIds.includes(curDept)) && selectedDeptIds[0]) {
      form.setValue("departmentId", selectedDeptIds[0]);
    }
  }, [selectedDeptIds]);

  const submit = form.handleSubmit(async (values) => {
    try {
      let res;
      if (editingId) {
        res = await (client.hr.roster as any)[":id"].$put({ param: { id: editingId.toString() }, json: values });
      } else {
        res = await client.hr.roster.$post({ json: values });
      }
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error || `HTTP error ${res.status}`);
      }
      form.reset({ departmentId: selectedDeptIds[0] || 0, shiftId: 0, startDate: todayStr, endDate: isoDate(7), notes: "" });
      setShowForm(false);
      setEditingId(null);
      queryClient.invalidateQueries({ queryKey: ["rosters"] });
    } catch (err) {
      alert("Failed to save assignment: " + (err instanceof Error ? err.message : String(err)));
    }
  });

  const handleExport = () => {
    exportRosterToExcel({
      exportMonth,
      rosters,
      shifts,
      departmentName: selectedDeptSummary,
      preparerName: session.data?.user.name
    });
  };

  const handleEdit = (r: RosterRow) => {
    setEditingId(r.id);
    form.reset({
      departmentId: r.departmentId,
      staffId: r.staffId,
      shiftId: r.shiftId,
      startDate: r.date,
      endDate: r.date,
      notes: r.notes || ""
    });
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const deleteRoster = async (id: number) => {
    if (!window.confirm("Remove this assignment? This cannot be undone.")) return;
    setDeletingId(id);
    try {
      await client.hr.roster[":id"].$delete({ param: { id: id.toString() } });
      queryClient.invalidateQueries({ queryKey: ["rosters"] });
    } catch (err) {
      alert("Failed to delete: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setDeletingId(null);
    }
  };

  // ── Derived data ──────────────────────────────────────────────────────────

  const onDutyNow = rosters.filter((r) => isActiveToday(r, todayStr) && !r.isOffDay);

  const filteredRosters = rosters.filter((r) => {
    if (filterStaff && !r.staffName.toLowerCase().includes(filterStaff.toLowerCase())) return false;
    if (filterShift && r.shift !== filterShift) return false;
    if (filterActive && !isActiveToday(r, todayStr)) return false;
    return true;
  });

  const weeklyData = week.map((date) => ({
    date,
    rosters: rosters.filter((r) => r.date === date)
  }));

  const deptStaff = (staffQuery.data ?? []).filter((s) => selectedDeptIds.includes(s.departmentId));
  const filteredDeptStaff = deptStaff.filter((s) => s.name.toLowerCase().includes(staffSearch.toLowerCase()));
  const selectedStaff = deptStaff.find((s) => s.staffId === selectedStaffId);

  // Build a dept-scoped map: staffId → unique initials label.
  // If two staff share the same initials, disambiguate with -1, -2, ... suffix.
  const initialsMap = React.useMemo(() => {
    const getInitials = (name: string) =>
      name.split(" ").map((n) => n[0] ?? "").join("").slice(0, 2).toUpperCase();
    const groups = new Map<string, number[]>();
    for (const s of deptStaff) {
      const init = getInitials(s.name);
      if (!groups.has(init)) groups.set(init, []);
      groups.get(init)!.push(s.staffId);
    }
    const map = new Map<number, string>();
    for (const [init, ids] of groups) {
      ids.sort((a, b) => a - b); // stable ordering by staffId
      if (ids.length === 1) {
        map.set(ids[0], init);
      } else {
        ids.forEach((id, i) => map.set(id, `${init}-${i + 1}`));
      }
    }
    return map;
  }, [deptStaff]);

  const staffOptions: [string, string][] = deptStaff.map((s) => {
    const deptName = departments.find((d: any) => d.id === s.departmentId)?.name;
    const label = selectedDeptIds.length > 1 && deptName
      ? `${s.name} (${s.role || "Staff"} • ${deptName})`
      : `${s.name} (${s.role || "Staff"})`;
    return [s.staffId.toString(), label] as [string, string];
  });

  const shiftOptions: [string, string][] = [
    // ["", "Select shift…"],
    ...shifts.map((s) => [s.id.toString(), s.name] as [string, string])
  ];

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <ModuleLayout
      title="Roster"
      description="Who's on duty today, what's coming up this week, and shift assignments at a glance."
      action={
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <HrTenantToggle />
          {selectedDeptIds.length > 0 ? (
            <div className="flex gap-2 items-center flex-wrap sm:flex-nowrap w-full sm:w-auto">
              {canAssign && (
                <Button
                  className="w-full sm:w-auto"
                  onClick={() => {
                    if (showForm) {
                      setEditingId(null);
                      form.reset({ departmentId: selectedDeptIds[0] || 0, shiftId: 0, startDate: todayStr, endDate: isoDate(7), notes: "" });
                    }
                    setShowForm((v) => !v);
                  }}
                >
                  {showForm ? <><span className="text-lg leading-none">×</span> Cancel</> : <><Plus size={16} /> Add Assignment</>}
                </Button>
              )}

              <div className="flex gap-1.5 items-center w-full sm:w-auto sm:ml-2">
                <MonthPicker
                  value={exportMonth}
                  onChange={setExportMonth}
                  className="flex-1 sm:w-[180px] h-10"
                  placeholder="Export Month"
                />
                <Button variant="outline" className="shrink-0" onClick={handleExport}>
                  <Download size={16} /> <span className="hidden sm:inline">Export Excel</span><span className="sm:hidden">Excel</span>
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      }
    >
      {/* ── Multi-Select Department Dropdown Bar ── */}
      <div className="flex flex-wrap items-center gap-2.5 p-2 sm:p-2.5 rounded-xl border border-border bg-card shadow-xs">
        <div className="flex items-center gap-2">
          <Popover open={isDeptDropdownOpen} onOpenChange={setIsDeptDropdownOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                role="combobox"
                aria-expanded={isDeptDropdownOpen}
                className="h-9 justify-between gap-2.5 border-border bg-background px-3 font-normal hover:bg-muted/50 min-w-[200px] max-w-[320px] shadow-xs cursor-pointer"
              >
                <div className="flex items-center gap-2 truncate">
                  <Building2 size={16} className="text-primary shrink-0" />
                  <span className="truncate text-xs sm:text-sm font-medium text-foreground">
                    {selectedDeptSummary}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full font-bold bg-primary/10 text-primary border border-primary/20">
                    {selectedDeptIds.length}
                  </span>
                  <ChevronDown size={14} className="text-muted-foreground opacity-70" />
                </div>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[300px] sm:w-[350px] p-0 shadow-lg" align="start">
              {/* Dropdown Header & Search */}
              <div className="p-2 border-b border-border">
                <div className="relative">
                  <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    value={deptSearchQuery}
                    onChange={(e) => setDeptSearchQuery(e.target.value)}
                    placeholder="Search departments..."
                    className="w-full pl-8 pr-7 py-1.5 text-xs rounded-md border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary"
                    autoFocus
                  />
                  {deptSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setDeptSearchQuery("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5 rounded cursor-pointer"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>

              {/* Quick Actions Bar */}
              <div className="px-3 py-1.5 bg-muted/30 border-b border-border flex items-center justify-between text-xs text-muted-foreground">
                <span className="font-medium text-[11px]">
                  {selectedDeptIds.length} of {departments.length} selected
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSelectAllDepartments}
                    className="text-primary hover:underline font-semibold text-[11px] cursor-pointer"
                  >
                    Select All
                  </button>
                  <span>•</span>
                  <button
                    type="button"
                    onClick={handleResetDepartments}
                    className="text-muted-foreground hover:text-foreground text-[11px] cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
              </div>

              {/* Multi-Select Checklist Items */}
              <div className="max-h-60 overflow-y-auto p-1 space-y-0.5">
                {filteredDepartments.map((dept: any) => {
                  const isSelected = selectedDeptIds.includes(dept.id);
                  const staffCount = (staffQuery.data ?? []).filter((s) => s.departmentId === dept.id).length;
                  return (
                    <div
                      key={dept.id}
                      onClick={() => handleDepartmentToggle(dept.id)}
                      className={`flex items-center justify-between px-2.5 py-2 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                        isSelected
                          ? "bg-primary/10 text-primary font-semibold"
                          : "hover:bg-muted text-foreground"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 mr-2">
                        <div
                          className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-colors ${
                            isSelected
                              ? "bg-primary border-primary text-primary-foreground"
                              : "border-muted-foreground/40 bg-background"
                          }`}
                        >
                          {isSelected && <Check size={11} strokeWidth={3} />}
                        </div>
                        <span className="truncate">{dept.name}</span>
                      </div>
                      {staffCount > 0 && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full shrink-0 ${
                          isSelected
                            ? "bg-primary/20 text-primary font-bold"
                            : "bg-muted text-muted-foreground"
                        }`}>
                          {staffCount} staff
                        </span>
                      )}
                    </div>
                  );
                })}
                {filteredDepartments.length === 0 && (
                  <div className="py-6 text-center text-xs text-muted-foreground">
                    No departments match "{deptSearchQuery}"
                  </div>
                )}
              </div>
            </PopoverContent>
          </Popover>
        </div>

        {/* Active Selected Department Tags with quick remove */}
        {selectedDeptIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
            {selectedDepartments.map((dept: any) => (
              <span
                key={dept.id}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary/20 shrink-0"
              >
                <span className="truncate max-w-[130px] sm:max-w-[180px]">{dept.name}</span>
                {selectedDeptIds.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDepartmentToggle(dept.id)}
                    className="hover:bg-primary/20 rounded-full p-0.5 text-primary transition-colors cursor-pointer"
                    title={`Remove ${dept.name}`}
                  >
                    <X size={11} strokeWidth={2.5} />
                  </button>
                )}
              </span>
            ))}
            {selectedDeptIds.length > 1 && (
              <button
                type="button"
                onClick={handleResetDepartments}
                className="text-[11px] text-muted-foreground hover:text-foreground underline px-1 cursor-pointer"
              >
                Clear extra
              </button>
            )}
          </div>
        )}
      </div>

      {selectedDeptIds.length === 0 && (
        <Card>
          <CardContent className="py-10 px-6 text-center text-slate-500">
            <CalendarDays size={32} className="mx-auto mb-3 opacity-40" />
            <p>Please select at least one department to view the roster.</p>
          </CardContent>
        </Card>
      )}

      {selectedDeptIds.length > 0 && (
        <div className="flex flex-col gap-6 mt-6">
          {/* ── Add Assignment Panel ── */}
          {showForm && (
            <Card className="border-2 border-primary/20 bg-muted/20">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CalendarDays size={18} className="text-primary" />
                  {editingId ? "Edit Assignment" : "New Assignment"} — {selectedDeptSummary}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={submit} className="grid gap-4 grid-cols-[repeat(auto-fit,minmax(180px,1fr))]">
                  {selectedDepartments.length > 1 ? (
                    <div>
                      <Select
                        label="Department"
                        {...form.register("departmentId", { valueAsNumber: true })}
                        options={selectedDepartments.map((d: any) => [d.id.toString(), d.name] as [string, string])}
                        error={form.formState.errors.departmentId?.message}
                      />
                    </div>
                  ) : (
                    <input type="hidden" {...form.register("departmentId")} value={selectedDeptIds[0] || 0} />
                  )}

                  <div>
                    <Autocomplete
                      label="Staff Member"
                      value={form.watch("staffId")?.toString() ?? ""}
                      onChange={(val) => {
                        const sId = val ? Number(val) : 0;
                        form.setValue("staffId", sId, { shouldValidate: true });
                        if (sId) {
                          const sObj = (staffQuery.data ?? []).find((s) => s.staffId === sId);
                          if (sObj?.departmentId) {
                            form.setValue("departmentId", sObj.departmentId, { shouldValidate: true });
                          }
                        }
                      }}
                      options={staffOptions}
                      placeholder="Search staff by name or role…"
                      error={form.formState.errors.staffId?.message}
                    />
                  </div>

                  <div>
                    <Select label="Shift" {...form.register("shiftId")} options={shiftOptions} />
                    {form.formState.errors.shiftId && (
                      <p className="text-xs text-red-500 mt-1">{form.formState.errors.shiftId.message}</p>
                    )}
                  </div>

                  <div>
                    <Controller
                      control={form.control}
                      name="startDate"
                      render={({ field }) => (
                        <DatePickerField
                          label="From Date"
                          value={field.value}
                          onChange={(newStart) => {
                            field.onChange(newStart);
                            const currentEnd = form.getValues("endDate");
                            if (!currentEnd || currentEnd < newStart) {
                              form.setValue("endDate", newStart, { shouldValidate: true });
                            } else {
                              const startD = parseISO(newStart);
                              const endD = parseISO(currentEnd);
                              if (differenceInCalendarDays(endD, startD) > 6) {
                                form.setValue("endDate", format(addDays(startD, 6), "yyyy-MM-dd"), { shouldValidate: true });
                              }
                            }
                          }}
                          error={form.formState.errors.startDate?.message}
                        />
                      )}
                    />
                  </div>

                  <div>
                    <Controller
                      control={form.control}
                      name="endDate"
                      render={({ field }) => (
                        <DatePickerField
                          label="To Date (Max 7 Days)"
                          value={field.value}
                          onChange={field.onChange}
                          disabledDate={(d) => {
                            const startVal = form.watch("startDate");
                            if (!startVal) return false;
                            const startD = parseISO(startVal);
                            const maxEnd = addDays(startD, 6);
                            const dayStr = format(d, "yyyy-MM-dd");
                            return dayStr < startVal || dayStr > format(maxEnd, "yyyy-MM-dd");
                          }}
                          error={form.formState.errors.endDate?.message}
                        />
                      )}
                    />
                  </div>

                  <div className="col-span-full">
                    <Field label="Notes (optional)" {...form.register("notes")} placeholder="Any special instructions…" />
                  </div>

                  <div className="col-span-full">
                    <Button type="submit" className="w-full">
                      {editingId ? <Edit2 size={16} /> : <Plus size={16} />} {editingId ? "Update Assignment" : "Save Assignment"}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {/* ── On Duty Right Now ── */}
          <Card>
            <CardHeader className="py-2.5 px-3.5 sm:py-3 sm:px-4">
              <CardTitle className="flex items-center justify-between text-xs sm:text-sm">
                <span className="flex items-center gap-2 font-bold">
                  <Users size={16} className="text-primary shrink-0" />
                  Staff on duty
                </span>
                <span
                  className={`text-[11px] sm:text-xs font-bold rounded-full px-2.5 py-0.5 border ${
                    onDutyNow.length > 0
                      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                      : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                  }`}
                >
                  {onDutyNow.length} on duty
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3 sm:p-4 pt-0">
              {onDutyNow.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-2 sm:gap-2.5">
                  {onDutyNow.map((r) => (
                    <OnDutyCard key={r.id} roster={r} initials={initialsMap.get(r.staffId)} />
                  ))}
                </div>
              ) : (
                <p className="text-center text-muted-foreground/60 py-4 text-xs sm:text-sm m-0">
                  No staff members currently on duty for this department.
                </p>
              )}
            </CardContent>
          </Card>



          {/* ── Calendar / Roster View ── */}
          <Card className="overflow-hidden">
            <div className="flex border-b border-border bg-muted/20">
              <button
                onClick={() => setViewMode("daily")}
                className={`flex-1 py-3.5 text-sm font-semibold border-b-2 transition-all ${
                  viewMode === "daily" 
                    ? "border-primary text-primary bg-background shadow-[0_1px_0_0_hsl(var(--background))]" 
                    : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/50"
                }`}
              >
                Daily View
              </button>
              <button
                onClick={() => setViewMode("monthly")}
                className={`flex-1 py-3.5 text-sm font-semibold border-b-2 transition-all ${
                  viewMode === "monthly" 
                    ? "border-primary text-primary bg-background shadow-[0_1px_0_0_hsl(var(--background))]" 
                    : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted/50"
                }`}
              >
                Monthly View
              </button>
            </div>
            
            <CardHeader className="pt-5">
              <CardTitle className="flex items-center justify-between flex-wrap gap-3">
                <span className="flex items-center gap-2">
                  <CalendarDays size={18} className="text-primary" />
                  {viewMode === "daily" ? (
                    new Date(dailyDate + "T00:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })
                  ) : (
                    new Date(exportMonth + "-01T00:00:00").toLocaleDateString("en-US", { month: "long", year: "numeric" })
                  )} — {selectedDeptSummary}
                </span>
                {viewMode === "daily" && (
                  <div className="flex items-center gap-1.5 w-full sm:w-auto justify-between sm:justify-end">
                    <Button
                      variant="outline"
                      onClick={() => setDailyDate(format(addDays(parseISO(dailyDate), -1), "yyyy-MM-dd"))}
                      className="px-2.5 sm:px-3 py-1.5 h-8 text-xs flex items-center gap-1"
                    >
                      <ChevronLeft size={14} /> <span className="hidden sm:inline">Previous Day</span><span className="sm:hidden">Prev</span>
                    </Button>
                    {dailyDate !== todayStr && (
                      <Button
                        variant="ghost"
                        onClick={() => setDailyDate(todayStr)}
                        className="px-2 sm:px-3 py-1.5 h-8 text-xs text-primary font-bold"
                      >
                        Today
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      onClick={() => setDailyDate(format(addDays(parseISO(dailyDate), 1), "yyyy-MM-dd"))}
                      className="px-2.5 sm:px-3 py-1.5 h-8 text-xs flex items-center gap-1"
                    >
                      <span className="hidden sm:inline">Next Day</span><span className="sm:hidden">Next</span> <ChevronRight size={14} />
                    </Button>
                  </div>
                )}
                {viewMode === "monthly" && (
                  <div className="flex items-center gap-1.5 w-full sm:w-auto justify-between sm:justify-end">
                    <Button
                      variant="outline"
                      onClick={() => {
                        const [y, m] = exportMonth.split("-").map(Number);
                        const prev = new Date(Date.UTC(y, m - 2, 1));
                        setExportMonth(`${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, "0")}`);
                      }}
                      className="px-2.5 sm:px-3 py-1.5 h-8 text-xs flex items-center gap-1"
                    >
                      <ChevronLeft size={14} /> <span className="hidden sm:inline">Prev Month</span><span className="sm:hidden">Prev</span>
                    </Button>
                    {exportMonth !== currentYearMonth() && (
                      <Button
                        variant="ghost"
                        onClick={() => setExportMonth(currentYearMonth())}
                        className="px-2 sm:px-3 py-1.5 h-8 text-xs text-primary font-bold"
                      >
                        This Month
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      onClick={() => {
                        const [y, m] = exportMonth.split("-").map(Number);
                        const next = new Date(Date.UTC(y, m, 1));
                        setExportMonth(`${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`);
                      }}
                      className="px-2.5 sm:px-3 py-1.5 h-8 text-xs flex items-center gap-1"
                    >
                      <span className="hidden sm:inline">Next Month</span><span className="sm:hidden">Next</span> <ChevronRight size={14} />
                    </Button>
                  </div>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {/* Shift legend with visibility toggles */}
              <div className="flex gap-2 flex-wrap items-center mb-3.5">
                <span className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5 mr-1">
                  <Eye size={13} className="text-primary" /> Shifts:
                </span>
                {shifts.filter((s) => s.active).slice().sort(sortShiftsByStartTime).map((shiftData) => {
                  const name = shiftData.name;
                  const cfg = getShiftConfig(name);
                  const Icon = cfg.Icon;
                  const isVisible = visibleShiftIds.includes(shiftData.id);
                  const isDraggable = viewMode === "monthly" && canAssign;

                  return (
                    <button
                      key={name}
                      type="button"
                      draggable={isDraggable}
                      onDragStart={
                        isDraggable
                          ? (e) => {
                            e.dataTransfer.setData("shiftId", shiftData.id.toString());
                            e.dataTransfer.effectAllowed = "copy";
                          }
                          : undefined
                      }
                      onClick={() => toggleShiftVisibility(shiftData.id)}
                      title={`Click to ${isVisible ? "hide" : "show"} ${name} shift (saved to preferences)`}
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold rounded-full px-2.5 py-0.5 border transition-all cursor-pointer select-none ${
                        isVisible
                          ? `${cfg.textColorClass} ${cfg.bgClass} ${cfg.borderClass} shadow-2xs`
                          : "opacity-40 grayscale border-dashed border-border bg-muted/40 text-muted-foreground line-through hover:opacity-75"
                      } ${isDraggable ? "active:cursor-grabbing" : ""}`}
                    >
                      <Icon size={11} />
                      <span>{name}</span>
                      {isVisible ? (
                        <Check size={10} className="opacity-70 ml-0.5" />
                      ) : (
                        <EyeOff size={10} className="opacity-60 ml-0.5" />
                      )}
                    </button>
                  );
                })}
                {visibleShiftIds.length < shifts.filter((s) => s.active).length && (
                  <button
                    type="button"
                    onClick={selectAllShifts}
                    className="text-xs text-primary hover:underline font-semibold cursor-pointer border-0 bg-transparent px-1 py-0.5"
                  >
                    Show all ({shifts.filter((s) => s.active).length})
                  </button>
                )}
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-500 bg-amber-500/10 border border-dashed border-amber-500/30 rounded-full px-2.5 py-0.5 ml-auto">
                  ⚠ No cover
                </span>
              </div>

              {viewMode === "daily" && (
                <DailyGanttView
                  date={dailyDate}
                  rosters={rosters.filter((roster) => visibleShiftIds.includes(roster.shiftId))}
                  shifts={displayShifts}
                  allStaff={deptStaff}
                  isOffDay={checkIsOffDay}
                  initialsMap={initialsMap}
                  onEditRoster={handleEdit}
                  onDeleteRoster={deleteRoster}
                  onAssignShift={handleDropStaff}
                  canAssign={canAssign}
                />
              )}

              {false && (
                <>
                  {/* ─────────────────────────────────────────────────────────────
                      DESKTOP DAILY VIEW (Persistent Sticky Staff Pool + 7-Day Grid)
                     ───────────────────────────────────────────────────────────── */}
                  <div className="hidden md:flex gap-4 items-start">
                    {/* Left: Sticky Staff Pool Sidebar */}
                    <div className="w-64 min-w-[240px] max-w-[260px] shrink-0 sticky top-4 max-h-[calc(100vh-140px)] flex flex-col border border-border rounded-2xl bg-card p-3 shadow-xs">
                      <div className="flex items-center justify-between gap-1 mb-2 px-1">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 m-0">
                          <Users size={14} className="text-primary" /> Staff Pool
                        </h3>
                        <span className="text-[10px] font-bold text-muted-foreground bg-muted px-1.5 py-0.5 rounded-full">
                          {filteredDeptStaff.length}
                        </span>
                      </div>

                      <div className="mb-2">
                        <input
                          type="text"
                          placeholder="Search staff..."
                          value={staffSearch}
                          onChange={(e) => setStaffSearch(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-border outline-none bg-background text-foreground focus:ring-1 focus:ring-primary focus:border-primary transition-all"
                        />
                      </div>

                      {/* Active selection banner if a staff is selected */}
                      {selectedStaff && (
                        <div className="mb-2 p-2 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-between gap-1">
                          <div className="min-w-0 flex-1">
                            <p className="text-[10px] uppercase tracking-wider font-extrabold text-primary m-0">Selected for tap-assign</p>
                            <p className="text-xs font-bold text-foreground truncate m-0">{selectedStaff!.name}</p>
                            <p className="text-[9px] text-muted-foreground m-0">Click any shift slot to assign</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedStaffId(null)}
                            className="w-6 h-6 rounded-lg bg-background/80 hover:bg-background text-muted-foreground hover:text-foreground flex items-center justify-center border border-border cursor-pointer transition-colors shrink-0"
                            title="Deselect staff"
                          >
                            <X size={12} />
                          </button>
                        </div>
                      )}

                      {!selectedStaff && canAssign && (
                        <div className="mb-2 px-2 py-1.5 rounded-lg bg-muted/40 border border-border/50 text-[10px] text-muted-foreground flex items-center gap-1.5">
                          <span>Click staff to tap-assign, or drag directly onto shifts</span>
                        </div>
                      )}

                      {/* Scrollable Staff List */}
                      <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5 scrollbar-thin">
                        {filteredDeptStaff.length > 0 ? (
                          filteredDeptStaff.map((member) => {
                            const isSelected = selectedStaffId === member.staffId;
                            const isOffToday = checkIsOffDay(member.staffId, todayStr);
                            return (
                              <div
                                key={member.staffId}
                                draggable={canAssign}
                                onDragStart={(e) => {
                                  if (!canAssign) return;
                                  e.dataTransfer.setData("staffId", member.staffId.toString());
                                  e.dataTransfer.effectAllowed = "move";
                                }}
                                onClick={() => {
                                  if (!canAssign) return;
                                  setSelectedStaffId((curr) => (curr === member.staffId ? null : member.staffId));
                                }}
                                className={`flex items-center gap-2 p-2 rounded-xl border transition-all duration-150 group select-none ${
                                  isSelected
                                    ? "border-primary bg-primary/10 ring-2 ring-primary/30 shadow-xs"
                                    : "border-border bg-background hover:bg-muted/50 hover:border-border"
                                } ${canAssign ? "cursor-pointer" : "opacity-75"}`}
                              >
                                {/* Initials avatar */}
                                <div
                                  className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                                    isSelected
                                      ? "bg-primary text-primary-foreground font-black"
                                      : "bg-muted text-foreground"
                                  }`}
                                >
                                  {initialsMap?.get(member.staffId) ??
                                    member.name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase()}
                                </div>

                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-1">
                                    <p className={`text-xs font-semibold truncate m-0 ${isSelected ? "text-primary font-bold" : "text-foreground"}`}>
                                      {member.name}
                                    </p>
                                    {isOffToday && (
                                      <span className="text-[8px] font-extrabold text-amber-600 dark:text-amber-400 bg-amber-500/15 border border-amber-500/30 rounded-md px-1 py-0.2 shrink-0">
                                        OFF
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[10px] text-muted-foreground truncate m-0">{member.role}</p>
                                </div>

                                {isSelected && (
                                  <div className="w-4 h-4 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0">
                                    <Check size={10} />
                                  </div>
                                )}
                              </div>
                            );
                          })
                        ) : (
                          <p className="text-center text-xs text-muted-foreground/60 py-6 m-0">No staff found</p>
                        )}
                      </div>
                    </div>

                    {/* Right: 7-Day Grid */}
                    <div className="flex-1 overflow-x-auto min-w-0">
                      <div className="flex gap-2 min-w-[720px] pb-2">
                        {weeklyData.map(({ date, rosters: dayRosters }) => (
                          <DayColumn
                            key={date}
                            date={date}
                            rosters={dayRosters}
                            shifts={displayShifts}
                            onDropStaff={handleDropStaff}
                            onDeleteRoster={deleteRoster}
                            canAssign={canAssign}
                            initialsMap={initialsMap}
                            offStaffList={deptStaff.filter((s) => checkIsOffDay(s.staffId, date))}
                            selectedStaffId={selectedStaffId}
                            onTapAssign={handleTapAssign}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* ─────────────────────────────────────────────────────────────
                      MOBILE DAILY VIEW (Day Pager with Swipe Gestures + Staff Pool)
                     ───────────────────────────────────────────────────────────── */}
                  <div className="md:hidden flex flex-col gap-3">
                    {/* Mobile Day Pager Navigation Bar */}
                    <div className="flex flex-col gap-2 bg-muted/20 border border-border rounded-2xl p-3">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setMobileDayIndex((curr) => {
                              if (curr > 0) return curr - 1;
                              setWeekOffset((w) => w - 1);
                              return weeklyData.length - 1;
                            });
                          }}
                          className="w-9 h-9 rounded-xl border border-border bg-card flex items-center justify-center text-foreground hover:bg-muted active:scale-95 transition-all cursor-pointer shrink-0"
                          aria-label="Previous day"
                        >
                          <ChevronLeft size={18} />
                        </button>

                        {/* Current day indicator */}
                        <div className="text-center flex-1 min-w-0">
                          {weeklyData[mobileDayIndex] && (() => {
                            const curDate = weeklyData[mobileDayIndex].date;
                            const isCurToday = curDate === todayStr;
                            const dObj = new Date(curDate + "T00:00:00");
                            return (
                              <div className="flex flex-col items-center">
                                <div className="flex items-center gap-1.5 justify-center flex-wrap">
                                  <span className="text-sm font-bold text-foreground">
                                    {dObj.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}
                                  </span>
                                  {isCurToday && (
                                    <span className="text-[9px] font-black text-primary-foreground bg-primary rounded-full px-2 py-0.5">
                                      TODAY
                                    </span>
                                  )}
                                </div>
                                <span className="text-[10px] text-muted-foreground">Swipe left/right to change day</span>
                              </div>
                            );
                          })()}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setMobileDayIndex((curr) => {
                              if (curr < weeklyData.length - 1) return curr + 1;
                              setWeekOffset((w) => w + 1);
                              return 0;
                            });
                          }}
                          className="w-9 h-9 rounded-xl border border-border bg-card flex items-center justify-center text-foreground hover:bg-muted active:scale-95 transition-all cursor-pointer shrink-0"
                          aria-label="Next day"
                        >
                          <ChevronRight size={18} />
                        </button>
                      </div>

                      {/* Dot indicators for each day in week */}
                      <div className="flex items-center justify-center gap-1.5 pt-1">
                        {weeklyData.map((d, i) => {
                          const isCur = i === mobileDayIndex;
                          const isTod = d.date === todayStr;
                          return (
                            <button
                              key={d.date}
                              type="button"
                              onClick={() => setMobileDayIndex(i)}
                              className={`h-2 rounded-full transition-all cursor-pointer border-0 ${
                                isCur
                                  ? "w-6 bg-primary"
                                  : isTod
                                  ? "w-2.5 bg-primary/40"
                                  : "w-2 bg-muted-foreground/30 hover:bg-muted-foreground/50"
                              }`}
                              aria-label={`Go to day ${i + 1}`}
                            />
                          );
                        })}
                      </div>
                    </div>

                    {/* Selected Staff Sticky / Notification Banner on Mobile */}
                    {selectedStaff && (
                      <div className="p-3 rounded-2xl bg-primary/10 border-2 border-primary/30 flex items-center justify-between gap-2 shadow-xs sticky top-2 z-10 backdrop-blur-md">
                        <div className="min-w-0 flex-1">
                          <p className="text-[10px] uppercase tracking-wider font-extrabold text-primary m-0">Ready to Assign</p>
                          <p className="text-sm font-bold text-foreground truncate m-0">{selectedStaff!.name}</p>
                          <p className="text-[10px] text-muted-foreground m-0">Tap any shift below to assign</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedStaffId(null)}
                          className="px-2.5 py-1 rounded-lg bg-background text-xs font-semibold text-foreground border border-border hover:bg-muted cursor-pointer shrink-0"
                        >
                          Cancel
                        </button>
                      </div>
                    )}

                    {/* Single Day Column container with touch swipe gestures */}
                    <div
                      onTouchStart={handleTouchStart}
                      onTouchEnd={handleTouchEnd}
                      className="touch-pan-y"
                    >
                      {weeklyData[mobileDayIndex] && (
                        <DayColumn
                          date={weeklyData[mobileDayIndex].date}
                          rosters={weeklyData[mobileDayIndex].rosters}
                          shifts={displayShifts}
                          onDropStaff={handleDropStaff}
                          onDeleteRoster={deleteRoster}
                          canAssign={canAssign}
                          initialsMap={initialsMap}
                          offStaffList={deptStaff.filter((s) => checkIsOffDay(s.staffId, weeklyData[mobileDayIndex].date))}
                          selectedStaffId={selectedStaffId}
                          onTapAssign={handleTapAssign}
                          isMobile={true}
                        />
                      )}
                    </div>

                    {/* Mobile Collapsible Staff Pool */}
                    <div className="border border-border rounded-2xl bg-card overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setIsMobileStaffPoolOpen((v) => !v)}
                        className="w-full p-3.5 flex items-center justify-between bg-muted/20 border-b border-border text-left cursor-pointer hover:bg-muted/30 transition-colors"
                      >
                        <div className="flex items-center gap-2">
                          <Users size={16} className="text-primary" />
                          <span className="text-sm font-semibold text-foreground">
                            Staff Pool ({deptStaff.length})
                          </span>
                        </div>
                        {isMobileStaffPoolOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>

                      {isMobileStaffPoolOpen && (
                        <div className="p-3 flex flex-col gap-2.5">
                          <div>
                            <input
                              type="text"
                              placeholder="Search staff to assign..."
                              value={staffSearch}
                              onChange={(e) => setStaffSearch(e.target.value)}
                              className="w-full px-3 py-2 text-xs rounded-xl border border-border outline-none bg-background text-foreground focus:ring-1 focus:ring-primary focus:border-primary transition-all"
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-0.5 scrollbar-thin">
                            {filteredDeptStaff.length > 0 ? (
                              filteredDeptStaff.map((member) => {
                                const isSelected = selectedStaffId === member.staffId;
                                const isOffToday = checkIsOffDay(member.staffId, todayStr);
                                return (
                                  <button
                                    key={member.staffId}
                                    type="button"
                                    onClick={() => {
                                      if (!canAssign) return;
                                      setSelectedStaffId((curr) => (curr === member.staffId ? null : member.staffId));
                                    }}
                                    className={`p-2 rounded-xl border text-left flex items-center gap-2 transition-all cursor-pointer ${
                                      isSelected
                                        ? "border-primary bg-primary/10 ring-2 ring-primary/40 shadow-xs"
                                        : "border-border bg-background hover:bg-muted/40"
                                    } ${canAssign ? "" : "opacity-70 pointer-events-none"}`}
                                  >
                                    <div
                                      className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                                        isSelected
                                          ? "bg-primary text-primary-foreground font-black"
                                          : "bg-muted text-foreground"
                                      }`}
                                    >
                                      {initialsMap?.get(member.staffId) ??
                                        member.name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase()}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <p className={`text-xs font-semibold truncate m-0 ${isSelected ? "text-primary font-bold" : "text-foreground"}`}>
                                        {member.name}
                                      </p>
                                      <div className="flex items-center gap-1">
                                        <span className="text-[9px] text-muted-foreground truncate">{member.role}</span>
                                        {isOffToday && (
                                          <span className="text-[7px] font-black text-amber-600 dark:text-amber-400 bg-amber-500/15 border border-amber-500/30 rounded px-1 shrink-0">
                                            OFF
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </button>
                                );
                              })
                            ) : (
                              <p className="col-span-2 text-center text-xs text-muted-foreground/60 py-4 m-0">No staff found</p>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
              {viewMode === "monthly" && (
                <div className="mt-2">
                  <MonthlyTableView
                    exportMonth={exportMonth}
                    rosters={rosters}
                    shifts={displayShifts}
                    allStaff={deptStaff}
                    isOffDay={checkIsOffDay}
                    onDropShift={handleDropStaff}
                    onDeleteRoster={deleteRoster}
                    canAssign={canAssign}
                  />
                </div>
              )}
            </CardContent>
          </Card>

          {/* ── All Assignments (collapsible) ── */}
          <Card>
            <CardHeader
              className="cursor-pointer select-none"
              onClick={() => setShowTable((v) => !v)}
            >
              <CardTitle className="flex items-center justify-between">
                <span>All Assignments {rosters.length > 0 && `(${filteredRosters.length === rosters.length ? rosters.length : `${filteredRosters.length}/${rosters.length}`})`}</span>
                {showTable ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
              </CardTitle>
            </CardHeader>

            {showTable && (
              <CardContent className="p-0">
                {rosters.length === 0 ? (
                  <p className="text-center text-slate-400 py-6 text-sm">
                    No assignments yet for {selectedDeptSummary}.
                  </p>
                ) : (
                  <>
                    {/* Filters Row */}
                    <div className="flex gap-3 p-3.5 bg-muted/30 border-b border-border flex-wrap items-center">
                      <input
                        type="text"
                        placeholder="Search staff..."
                        value={filterStaff}
                        onChange={(e) => setFilterStaff(e.target.value)}
                        className="px-3 py-1.5 rounded-md border border-border text-sm outline-none w-[200px] bg-background text-foreground"
                      />
                      <select
                        value={filterShift}
                        onChange={(e) => setFilterShift(e.target.value)}
                        className="px-3 py-1.5 rounded-md border border-border text-sm outline-none bg-background text-foreground min-w-[140px]"
                      >
                        <option value="">All Shifts</option>
                        {shifts.map((s) => (
                          <option key={s.id} value={s.name}>{s.name}</option>
                        ))}
                      </select>
                      <label className="flex items-center gap-1.5 text-sm cursor-pointer select-none text-muted-foreground font-medium">
                        <input
                          type="checkbox"
                          checked={filterActive}
                          onChange={(e) => setFilterActive(e.target.checked)}
                          className="cursor-pointer"
                        />
                        Active Today Only
                      </label>
                      {(filterStaff || filterShift || filterActive) && (
                        <button
                          onClick={() => {
                            setFilterStaff("");
                            setFilterShift("");
                            setFilterActive(false);
                          }}
                          className="bg-transparent border-0 text-primary text-xs font-semibold cursor-pointer p-0 hover:text-primary/80"
                        >
                          Clear Filters
                        </button>
                      )}
                    </div>

                    {filteredRosters.length === 0 ? (
                      <p className="text-center text-slate-400 py-8 text-sm">
                        No assignments matched your search filters.
                      </p>
                    ) : (
                      <>
                        {/* Mobile Card List for All Assignments */}
                        <div className="md:hidden flex flex-col divide-y divide-border">
                          {filteredRosters.map((r) => {
                            const isToday = isActiveToday(r, todayStr);
                            return (
                              <div
                                key={r.id}
                                className={`p-3 flex flex-col gap-2 transition-colors ${
                                  isToday ? "bg-primary/5" : "bg-card"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="text-sm font-bold text-foreground truncate">{r.staffName}</span>
                                    {isToday && (
                                      <span className="text-[9px] font-bold text-primary bg-primary/10 rounded-full px-1.5 py-0.5 shrink-0">
                                        ON DUTY
                                      </span>
                                    )}
                                  </div>
                                  <ShiftBadge shift={r.shift} />
                                </div>

                                <div className="flex items-center justify-between text-xs text-muted-foreground">
                                  <span className="font-medium text-foreground">{r.date}</span>
                                  {r.notes && <span className="italic truncate max-w-[160px]">{r.notes}</span>}
                                </div>

                                <div className="flex items-center justify-end gap-2 pt-1 border-t border-border/40">
                                  <button
                                    onClick={() => handleEdit(r)}
                                    title="Edit assignment"
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border border-border bg-card text-primary cursor-pointer hover:bg-muted transition-colors"
                                  >
                                    <Edit2 size={12} /> Edit
                                  </button>
                                  <button
                                    onClick={() => deleteRoster(r.id)}
                                    disabled={deletingId === r.id}
                                    title="Remove assignment"
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border border-destructive/20 bg-destructive/10 text-destructive cursor-pointer hover:bg-destructive/20 transition-colors ${
                                      deletingId === r.id ? "opacity-50" : "opacity-100"
                                    }`}
                                  >
                                    <Trash2 size={12} /> Delete
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Desktop Table View */}
                        <div className="hidden md:block overflow-x-auto">
                          <table className="w-full border-collapse text-sm">
                            <thead>
                              <tr className="bg-muted/50 text-left">
                                {["Staff", "Shift", "Date", "Notes", ""].map((h) => (
                                  <th key={h} className="px-3.5 py-2.5 font-semibold text-muted-foreground text-xs">{h}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {filteredRosters.map((r) => {
                                const isToday = isActiveToday(r, todayStr);
                                return (
                                  <tr
                                    key={r.id}
                                    className={`border-b border-border transition-colors duration-100 ${isToday ? "bg-primary/5 text-foreground" : "bg-card text-foreground"
                                      }`}
                                  >
                                    <td className="px-3.5 py-2.5 font-semibold">
                                      {r.staffName}
                                      {isToday && (
                                        <span className="ml-1.5 text-[10px] font-bold text-primary bg-primary/10 rounded-full px-1.5 py-0.5">
                                          ON DUTY
                                        </span>
                                      )}
                                    </td>
                                    <td className="px-3.5 py-2.5">
                                      <ShiftBadge shift={r.shift} />
                                    </td>
                                    <td className="px-3.5 py-2.5 text-muted-foreground">{r.date}</td>
                                    <td className="px-3.5 py-2.5 text-muted-foreground/60 italic">{r.notes || "—"}</td>
                                    <td className="px-3.5 py-2.5 flex gap-1.5">
                                      <button
                                        onClick={() => handleEdit(r)}
                                        title="Edit assignment"
                                        className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-border bg-card text-primary cursor-pointer hover:bg-muted transition-all duration-155"
                                      >
                                        <Edit2 size={14} />
                                      </button>
                                      <button
                                        onClick={() => deleteRoster(r.id)}
                                        disabled={deletingId === r.id}
                                        title="Remove assignment"
                                        className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border border-destructive/20 bg-destructive/10 text-destructive cursor-pointer hover:bg-destructive/20 transition-all duration-150 ${deletingId === r.id ? "opacity-50" : "opacity-100"
                                          }`}
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </>
                )}
              </CardContent>
            )}
          </Card>
        </div>
      )}
    </ModuleLayout>
  );
}
