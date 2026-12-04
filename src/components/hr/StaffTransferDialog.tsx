import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRightLeft,
  Building2,
  GraduationCap,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Stethoscope,
  Info,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Badge } from "@/ui/badge";
import { toast } from "sonner";

export interface StaffTransferInitialData {
  id: number;
  name: string;
  institution: "hospital" | "college";
  role?: string;
  department?: string;
  salary?: number;
  hospitalStaffId?: number | null;
}

interface StaffTransferDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialStaff?: StaffTransferInitialData | null;
  onSuccess?: () => void;
}

export function StaffTransferDialog({
  open,
  onOpenChange,
  initialStaff,
  onSuccess,
}: StaffTransferDialogProps) {
  const queryClient = useQueryClient();

  // Transfer Direction
  const [direction, setDirection] = useState<"HOSPITAL_TO_COLLEGE" | "COLLEGE_TO_HOSPITAL">(
    initialStaff?.institution === "college" ? "COLLEGE_TO_HOSPITAL" : "HOSPITAL_TO_COLLEGE"
  );

  // Selected Staff
  const [selectedStaffId, setSelectedStaffId] = useState<string>(
    initialStaff ? String(initialStaff.id) : ""
  );

  // Common Form Fields
  const [effectiveDate, setEffectiveDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dualAppointment, setDualAppointment] = useState(false);
  const [remarks, setRemarks] = useState("");

  // Hospital to College specific fields
  const [collegeDeptId, setCollegeDeptId] = useState<string>("");
  const [designation, setDesignation] = useState("Assistant Professor");
  const [facultyType, setFacultyType] = useState<"Teaching" | "Non-Teaching" | "Administrative">("Teaching");
  const [basicSalary, setBasicSalary] = useState("45000");
  const [academicAllowance, setAcademicAllowance] = useState("5000");
  const [rnNumber, setRnNumber] = useState("");
  const [highestQualification, setHighestQualification] = useState("M.Sc. Nursing");

  // College to Hospital specific fields
  const [hospitalDeptId, setHospitalDeptId] = useState<string>("");
  const [hospitalRole, setHospitalRole] = useState("Staff Nurse");

  // Sync initialStaff changes
  useEffect(() => {
    if (initialStaff) {
      setSelectedStaffId(String(initialStaff.id));
      if (initialStaff.institution === "college") {
        setDirection("COLLEGE_TO_HOSPITAL");
        const isAcademic = /professor|tutor|instructor|lecturer/i.test(initialStaff.role || "");
        setHospitalRole(isAcademic ? "Staff Nurse" : (initialStaff.role || "Administrative Staff"));
      } else {
        setDirection("HOSPITAL_TO_COLLEGE");
        const isNonTeachingRole = /assistant|clerk|housekeeping|mts|attendant|peon|driver|guard|manager|accountant/i.test(initialStaff.role || "");
        if (isNonTeachingRole) {
          setFacultyType("Administrative");
          setDesignation(initialStaff.role || "Office Assistant");
          setAcademicAllowance("0");
          setHighestQualification("");
        } else {
          setFacultyType("Teaching");
          setDesignation(initialStaff.role || "Assistant Professor");
          setAcademicAllowance("5000");
          setHighestQualification("M.Sc. Nursing");
        }
      }
    }
  }, [initialStaff]);

  const handleFacultyTypeChange = (type: "Teaching" | "Non-Teaching" | "Administrative") => {
    setFacultyType(type);
    if (type !== "Teaching") {
      setAcademicAllowance("0");
      setRnNumber("");
      if (!highestQualification || highestQualification === "M.Sc. Nursing") {
        setHighestQualification("");
      }
      if (designation === "Assistant Professor") {
        setDesignation(type === "Administrative" ? "Office Assistant" : "Support Staff");
      }
      const adminDept = collegeDepts?.find((d: any) => d.code === "ADMIN" || /admin|office/i.test(d.name));
      if (adminDept && !collegeDeptId) {
        setCollegeDeptId(String(adminDept.id));
      }
    } else {
      if (academicAllowance === "0") setAcademicAllowance("5000");
      if (designation === "Office Assistant" || designation === "Support Staff") {
        setDesignation("Assistant Professor");
      }
      if (!highestQualification) setHighestQualification("M.Sc. Nursing");
    }
  };

  const handleSelectStaff = (staffIdStr: string) => {
    setSelectedStaffId(staffIdStr);
    if (!staffIdStr) return;

    if (direction === "COLLEGE_TO_HOSPITAL") {
      const selected = collegeStaffList?.data?.find((c: any) => String(c.staffId) === staffIdStr);
      if (selected) {
        const isAcademic = selected.facultyType === "Teaching" || /professor|tutor|instructor/i.test(selected.designation || "");
        setHospitalRole(isAcademic ? "Staff Nurse" : (selected.designation || "Administrative Staff"));
        if (selected.salary) setBasicSalary(String(selected.basicSalary || selected.salary));
      }
    } else {
      const selected = hospitalStaffList?.find((s: any) => String(s.staffId || s.id) === staffIdStr);
      if (selected) {
        const isNonTeachingRole = /assistant|clerk|housekeeping|mts|attendant|peon|driver|guard|manager|accountant/i.test(selected.role || "");
        if (isNonTeachingRole) {
          setFacultyType("Administrative");
          setDesignation(selected.role || "Office Assistant");
          setAcademicAllowance("0");
          setHighestQualification("");
          const adminDept = collegeDepts?.find((d: any) => d.code === "ADMIN" || /admin|office/i.test(d.name));
          if (adminDept) setCollegeDeptId(String(adminDept.id));
        } else {
          setFacultyType("Teaching");
          setDesignation(selected.role || "Assistant Professor");
          setAcademicAllowance("5000");
          setHighestQualification("M.Sc. Nursing");
        }
        if (selected.salary) setBasicSalary(String(selected.salary));
      }
    }
  };

  // Query Hospital Departments
  const { data: hospitalDepts } = useQuery({
    queryKey: ["departments"],
    queryFn: async () => {
      const res = await fetch("/api/departments");
      if (!res.ok) return [];
      return res.json();
    },
    enabled: open,
  });

  // Query College Departments
  const { data: collegeDepts } = useQuery({
    queryKey: ["college-hr", "departments"],
    queryFn: async () => {
      const res = await fetch("/api/college/hr/departments");
      if (!res.ok) return [];
      return res.json();
    },
    enabled: open,
  });

  // Query Hospital Staff (for source dropdown when not pre-selected)
  const { data: hospitalStaffList } = useQuery({
    queryKey: ["staff", "transfer-dropdown"],
    queryFn: async () => {
      const res = await fetch("/api/staff?pageSize=100");
      if (!res.ok) return [];
      return res.json();
    },
    enabled: open && direction === "HOSPITAL_TO_COLLEGE" && !initialStaff,
  });

  // Query College Staff (for source dropdown when not pre-selected)
  const { data: collegeStaffList } = useQuery({
    queryKey: ["college-hr", "faculty", "transfer-dropdown"],
    queryFn: async () => {
      const res = await fetch("/api/college/hr/faculty?pageSize=100");
      if (!res.ok) return { data: [] };
      return res.json();
    },
    enabled: open && direction === "COLLEGE_TO_HOSPITAL" && !initialStaff,
  });

  // Transfer Mutation
  const transferMutation = useMutation({
    mutationFn: async () => {
      if (!selectedStaffId) {
        throw new Error("Please select a staff member to transfer");
      }

      const isHospToCol = direction === "HOSPITAL_TO_COLLEGE";
      const url = isHospToCol
        ? "/api/hr/transfers/hospital-to-college"
        : "/api/hr/transfers/college-to-hospital";

      const payload = isHospToCol
        ? {
            hospitalStaffId: Number(selectedStaffId),
            designation,
            facultyType,
            collegeDepartmentId: collegeDeptId ? Number(collegeDeptId) : null,
            basicSalary: Number(basicSalary) || 0,
            academicAllowance: Number(academicAllowance) || 0,
            rnNumber: rnNumber.trim() || null,
            highestQualification: highestQualification.trim() || null,
            effectiveDate,
            dualAppointment,
            remarks: remarks.trim() || null,
          }
        : {
            collegeStaffId: Number(selectedStaffId),
            hospitalDepartmentId: Number(hospitalDeptId),
            role: hospitalRole.trim(),
            basicSalary: Number(basicSalary) || 0,
            effectiveDate,
            dualAppointment,
            remarks: remarks.trim() || null,
          };

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Staff transfer failed");
      }
      return res.json();
    },
    onSuccess: (data) => {
      toast.success(data.message || "Staff transferred successfully!");
      queryClient.invalidateQueries({ queryKey: ["staff"] });
      queryClient.invalidateQueries({ queryKey: ["college-hr"] });
      queryClient.invalidateQueries({ queryKey: ["hr-transfers"] });
      onOpenChange(false);
      onSuccess?.();
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to process transfer");
    },
  });

  const selectedHospitalMember = hospitalStaffList?.find(
    (s: any) => String(s.staffId || s.id) === selectedStaffId
  );
  const selectedCollegeMember = collegeStaffList?.data?.find(
    (s: any) => String(s.staffId) === selectedStaffId
  );

  const activeStaffName =
    initialStaff?.name ||
    selectedHospitalMember?.name ||
    selectedCollegeMember?.name ||
    "Selected Employee";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2 text-teal-600 dark:text-teal-400">
            <ArrowRightLeft className="h-5 w-5" />
            <span className="text-xs font-semibold uppercase tracking-wider">Inter-Institutional Mobility</span>
          </div>
          <DialogTitle className="text-lg font-bold text-foreground">
            Staff Transfer Portal
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Transfer staff between Acme Hospital and Apex College of Nursing with automatic credential, statutory ID, and payroll link migration.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          {/* Direction Selector Tabs */}
          {!initialStaff && (
            <div className="grid grid-cols-2 gap-2 p-1 bg-muted/60 rounded-xl border border-border">
              <button
                type="button"
                onClick={() => {
                  setDirection("HOSPITAL_TO_COLLEGE");
                  setSelectedStaffId("");
                }}
                className={`py-2 px-3 rounded-lg font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  direction === "HOSPITAL_TO_COLLEGE"
                    ? "bg-teal-600 text-white shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Building2 size={14} /> Hospital → College
              </button>
              <button
                type="button"
                onClick={() => {
                  setDirection("COLLEGE_TO_HOSPITAL");
                  setSelectedStaffId("");
                }}
                className={`py-2 px-3 rounded-lg font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  direction === "COLLEGE_TO_HOSPITAL"
                    ? "bg-teal-600 text-white shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <GraduationCap size={14} /> College → Hospital
              </button>
            </div>
          )}

          {/* Visual Transfer Pathway Banner */}
          <div className="p-3.5 rounded-xl border border-border bg-card shadow-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-muted text-foreground">
                {direction === "HOSPITAL_TO_COLLEGE" ? <Building2 size={16} /> : <GraduationCap size={16} />}
              </div>
              <div>
                <span className="text-[10px] text-muted-foreground uppercase font-semibold">Source Institution</span>
                <p className="font-bold text-xs text-foreground">
                  {direction === "HOSPITAL_TO_COLLEGE" ? "Acme Hospital" : "Apex College of Nursing"}
                </p>
              </div>
            </div>

            <ArrowRight size={18} className="text-muted-foreground shrink-0" />

            <div className="flex items-center gap-2 text-right">
              <div>
                <span className="text-[10px] text-muted-foreground uppercase font-semibold">Target Institution</span>
                <p className="font-bold text-xs text-teal-600 dark:text-teal-400">
                  {direction === "HOSPITAL_TO_COLLEGE" ? "Apex College of Nursing" : "Acme Hospital"}
                </p>
              </div>
              <div className="p-2 rounded-lg bg-teal-50 dark:bg-teal-950/40 text-teal-600 dark:text-teal-400">
                {direction === "HOSPITAL_TO_COLLEGE" ? <GraduationCap size={16} /> : <Building2 size={16} />}
              </div>
            </div>
          </div>

          {/* Employee Selection */}
          {initialStaff ? (
            <div className="p-3 rounded-lg border border-border/80 bg-muted/20 flex items-center justify-between">
              <div>
                <span className="text-muted-foreground text-[10px] font-semibold uppercase">Employee to Transfer</span>
                <h4 className="font-bold text-foreground text-sm">{initialStaff.name}</h4>
                <p className="text-muted-foreground text-xs mt-0.5">
                  Current: {initialStaff.role} • {initialStaff.department || "General"}
                </p>
              </div>
              <Badge variant="outline" className="text-xs font-mono">
                ID-{initialStaff.id}
              </Badge>
            </div>
          ) : (
            <div className="space-y-1.5">
              <label className="font-semibold text-foreground">
                Select {direction === "HOSPITAL_TO_COLLEGE" ? "Hospital Employee" : "College Faculty Member"} <span className="text-destructive">*</span>
              </label>
              <select
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground focus:outline-hidden focus:ring-1 focus:ring-teal-500"
                value={selectedStaffId}
                onChange={(e) => handleSelectStaff(e.target.value)}
              >
                <option value="">Select Employee...</option>
                {direction === "HOSPITAL_TO_COLLEGE"
                  ? hospitalStaffList?.map((s: any) => (
                      <option key={s.staffId || s.id} value={s.staffId || s.id}>
                        {s.name} ({s.role} - {s.department || s.departmentName || "Staff"})
                      </option>
                    ))
                  : collegeStaffList?.data?.map((f: any) => (
                      <option key={f.staffId} value={f.staffId}>
                        {f.name} ({f.designation} - {f.departmentName || "General"} • {f.facultyType || "Staff"})
                      </option>
                    ))}
              </select>
            </div>
          )}

          {/* Transfer Target Configurations */}
          {direction === "HOSPITAL_TO_COLLEGE" ? (
            <div className="space-y-3 pt-1 border-t border-border/60">
              <h4 className="font-semibold text-xs text-foreground flex items-center gap-1.5">
                <GraduationCap size={14} className="text-teal-600" /> Nursing College Placement Terms
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-medium text-foreground">
                    {facultyType === "Teaching" ? "College Academic Department" : "College Office / Department"}
                  </label>
                  <select
                    className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-xs text-foreground"
                    value={collegeDeptId}
                    onChange={(e) => setCollegeDeptId(e.target.value)}
                  >
                    <option value="">Select Department...</option>
                    {collegeDepts?.map((d: any) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-medium text-foreground">Staff / Faculty Classification</label>
                  <select
                    className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-xs text-foreground"
                    value={facultyType}
                    onChange={(e) => handleFacultyTypeChange(e.target.value as any)}
                  >
                    <option value="Teaching">Teaching Faculty</option>
                    <option value="Non-Teaching">Non-Teaching Staff (Library / Lab)</option>
                    <option value="Administrative">Administrative / Support (Office / MTS / Housekeeping)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-medium text-foreground">
                    {facultyType === "Teaching" ? "Academic Rank / Designation" : "Designation / Role"}{" "}
                    <span className="text-destructive">*</span>
                  </label>
                  <Input
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder={
                      facultyType === "Teaching"
                        ? "e.g. Associate Professor / Clinical Instructor"
                        : "e.g. Office Assistant / MTS / Housekeeping Staff / Accountant"
                    }
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-medium text-foreground">
                    Highest Qualification {facultyType !== "Teaching" && "(Optional)"}
                  </label>
                  <Input
                    value={highestQualification}
                    onChange={(e) => setHighestQualification(e.target.value)}
                    placeholder={
                      facultyType === "Teaching"
                        ? "e.g. M.Sc. Nursing / B.Sc. Nursing"
                        : "e.g. Graduate / 10+2 / Diploma / Matriculate"
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="font-medium text-foreground">Basic Salary (₹)</label>
                  <Input
                    type="number"
                    value={basicSalary}
                    onChange={(e) => setBasicSalary(e.target.value)}
                  />
                </div>
                {facultyType === "Teaching" ? (
                  <div className="space-y-1">
                    <label className="font-medium text-foreground">Academic Allowance (₹)</label>
                    <Input
                      type="number"
                      value={academicAllowance}
                      onChange={(e) => setAcademicAllowance(e.target.value)}
                    />
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="font-medium text-foreground">Special / Duty Allowance (₹)</label>
                    <Input
                      type="number"
                      value={academicAllowance}
                      onChange={(e) => setAcademicAllowance(e.target.value)}
                      placeholder="0"
                    />
                  </div>
                )}
                {facultyType === "Teaching" ? (
                  <div className="space-y-1">
                    <label className="font-medium text-foreground">INC / State RN No.</label>
                    <Input
                      value={rnNumber}
                      onChange={(e) => setRnNumber(e.target.value)}
                      placeholder="e.g. MN-RN-1234"
                    />
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="font-medium text-foreground">INC / RN No. (Optional)</label>
                    <Input
                      value={rnNumber}
                      onChange={(e) => setRnNumber(e.target.value)}
                      placeholder="Optional"
                    />
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3 pt-1 border-t border-border/60">
              <h4 className="font-semibold text-xs text-foreground flex items-center gap-1.5">
                <Building2 size={14} className="text-teal-600" /> Hospital Placement Terms
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-medium text-foreground">Hospital Department <span className="text-destructive">*</span></label>
                  <select
                    className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-xs text-foreground"
                    value={hospitalDeptId}
                    onChange={(e) => setHospitalDeptId(e.target.value)}
                    required
                  >
                    <option value="">Select Hospital Department...</option>
                    {hospitalDepts?.map((d: any) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-medium text-foreground">Hospital Role / Designation <span className="text-destructive">*</span></label>
                  <Input
                    value={hospitalRole}
                    onChange={(e) => setHospitalRole(e.target.value)}
                    placeholder="e.g. Nursing Superintendent / Staff Nurse"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-medium text-foreground">Monthly Basic Salary (₹)</label>
                  <Input
                    type="number"
                    value={basicSalary}
                    onChange={(e) => setBasicSalary(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Dates & Dual Appointment Settings */}
          <div className="space-y-3 pt-1 border-t border-border/60">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-medium text-foreground">Effective Transfer Date <span className="text-destructive">*</span></label>
                <Input
                  type="date"
                  value={effectiveDate}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="font-medium text-foreground">Transfer Remarks</label>
                <Input
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="e.g. Routine academic faculty rotation / Promotion"
                />
              </div>
            </div>

            {/* Dual Appointment Toggle */}
            <div className="p-3 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/20 space-y-1">
              <label className="flex items-center gap-2 font-semibold text-blue-900 dark:text-blue-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dualAppointment}
                  onChange={(e) => setDualAppointment(e.target.checked)}
                  className="rounded border-input text-teal-600 h-4 w-4"
                />
                <Stethoscope size={14} className="text-blue-600" />
                Retain Active Status in Source Institution (Dual Appointment)
              </label>
              <p className="text-[11px] text-blue-700/80 dark:text-blue-300/80 pl-6">
                If checked, employee remains active in both Acme Hospital and Apex College of Nursing (e.g. Clinical Nursing Staff actively teaching skill labs in College). If unchecked, the employee is marked as Resigned/Transferred in the source institution.
              </p>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0 pt-2 border-t border-border">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={transferMutation.isPending || !selectedStaffId}
            onClick={() => transferMutation.mutate()}
            className="bg-teal-600 hover:bg-teal-700 text-white gap-1.5"
          >
            {transferMutation.isPending ? "Processing..." : `Confirm Transfer of ${activeStaffName}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
