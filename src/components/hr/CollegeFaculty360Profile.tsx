import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  GraduationCap,
  ArrowLeft,
  Calendar,
  BookOpen,
  IndianRupee,
  Mail,
  Phone,
  ShieldCheck,
  Building2,
  Stethoscope,
  Plus,
  Clock,
  Trash2,
  Camera,
  ArrowRightLeft,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/ui/card";
import { Badge } from "@/ui/badge";
import { toast } from "sonner";
import { PhotoCaptureDialog } from "@/components/id-cards/PhotoCaptureDialog";
import { StaffTransferDialog } from "@/components/hr/StaffTransferDialog";

interface CollegeFaculty360ProfileProps {
  staffId: number;
  onBack?: () => void;
}

export function CollegeFaculty360Profile({ staffId, onBack }: CollegeFaculty360ProfileProps) {
  const queryClient = useQueryClient();
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<
    "overview" | "subjects" | "roster" | "leaves" | "payroll"
  >("overview");

  const [showAssignModal, setShowAssignModal] = useState(false);
  const [selectedSubjectId, setSelectedSubjectId] = useState("");

  // 360 profile data
  const { data, isLoading } = useQuery({
    queryKey: ["college-hr", "faculty-360", staffId],
    queryFn: async () => {
      const res = await fetch(`/api/college/hr/faculty/${staffId}`);
      if (!res.ok) throw new Error("Failed to load faculty profile");
      return res.json();
    },
  });

  // Subjects for assignment dropdown
  const { data: collegeSubjects } = useQuery({
    queryKey: ["nursing", "subjects-all"],
    queryFn: async () => {
      const res = await fetch("/api/nursing/subjects");
      if (!res.ok) return [];
      return res.json();
    },
  });

  // Assign subject mutation
  const assignMutation = useMutation({
    mutationFn: async (subjectIds: number[]) => {
      const res = await fetch(`/api/college/hr/faculty/${staffId}/assign-subjects`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subjectIds }),
      });
      if (!res.ok) throw new Error("Failed to update assigned subjects");
      return res.json();
    },
    onSuccess: () => {
      toast.success("Assigned subjects updated successfully!");
      setShowAssignModal(false);
      queryClient.invalidateQueries({ queryKey: ["college-hr", "faculty-360", staffId] });
    },
    onError: (err: any) => toast.error(err.message || "Error updating subjects"),
  });

  if (isLoading) {
    return (
      <div className="p-8 text-center text-sm text-muted-foreground">
        Loading faculty 360° profile...
      </div>
    );
  }

  const faculty = data?.faculty;
  const isNonTeaching = faculty?.facultyType === "Non-Teaching" || faculty?.facultyType === "Administrative";

  if (!faculty) {
    return (
      <div className="p-8 text-center text-sm text-muted-foreground">
        Faculty record not found.
      </div>
    );
  }

  const assignedSubjects = data?.assignedSubjects || [];
  const recentRosters = data?.recentRosters || [];
  const recentLeaves = data?.recentLeaves || [];
  const recentPayslips = data?.recentPayslips || [];

  const handleAddSubject = () => {
    if (!selectedSubjectId) return;
    const currentIds = assignedSubjects.map((s: any) => s.id);
    const newId = Number(selectedSubjectId);
    if (currentIds.includes(newId)) {
      toast.error("Subject is already assigned to this faculty");
      return;
    }
    assignMutation.mutate([...currentIds, newId]);
  };

  const handleRemoveSubject = (subId: number) => {
    const remaining = assignedSubjects.map((s: any) => s.id).filter((id: number) => id !== subId);
    assignMutation.mutate(remaining);
  };

  return (
    <div className="flex-1 space-y-6 p-6 max-w-6xl mx-auto">
      {/* Back button & top bar */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {onBack ? (
            <Button variant="outline" size="sm" className="h-9 w-9 p-0" onClick={onBack}>
              <ArrowLeft size={16} />
            </Button>
          ) : (
            <Link to="/hr/staff-list" search={{ institution: "college" }}>
              <Button variant="outline" size="sm" className="h-9 w-9 p-0">
                <ArrowLeft size={16} />
              </Button>
            </Link>
          )}
          <div className="text-xs text-muted-foreground">
            <Link to="/hr/staff-list" search={{ institution: "college" }} className="hover:underline">
              Faculty Directory
            </Link>{" "}
            / <span className="text-foreground font-medium">{faculty.name}</span>
          </div>
        </div>
      </div>

      {/* Profile Header Card */}
      <Card className="border border-border/80 shadow-xs overflow-hidden">
        <div className="h-20 bg-linear-to-r from-teal-600 via-teal-700 to-slate-800" />
        <CardContent className="px-6 pb-6 pt-0 relative">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-10">
            <div className="flex items-end gap-4">
              <div className="relative group">
                {faculty.photoUrl ? (
                  <img
                    src={faculty.photoUrl}
                    alt={faculty.name}
                    className="h-20 w-20 rounded-2xl object-cover border-4 border-card shadow-md"
                  />
                ) : (
                  <div className="h-20 w-20 rounded-2xl bg-teal-100 dark:bg-teal-950 border-4 border-card shadow-md flex items-center justify-center text-teal-700 dark:text-teal-300 text-2xl font-bold">
                    {faculty.name?.charAt(0) || "F"}
                  </div>
                )}
                <button
                  onClick={() => setPhotoModalOpen(true)}
                  className="absolute inset-0 bg-black/40 rounded-2xl flex flex-col items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer border-4 border-card shadow-md"
                  title="Update Photo"
                >
                  <Camera size={18} />
                  <span className="text-[9px] font-semibold mt-0.5">Edit</span>
                </button>
              </div>

              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-bold tracking-tight text-foreground">{faculty.name}</h1>
                  <Badge variant={faculty.status === "Active" ? "default" : "secondary"}>
                    {faculty.status}
                  </Badge>
                  <Badge variant="outline" className="text-xs font-semibold">
                    {faculty.facultyType || "Teaching"}
                  </Badge>
                  {faculty.hospitalStaffId && (
                    <span
                      title="Dual Hospital Appointment"
                      className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                    >
                      <Stethoscope size={12} />
                      Dual Appointment
                    </span>
                  )}
                </div>
                <p className="text-sm font-medium text-teal-700 dark:text-teal-400">
                  {faculty.designation} • {faculty.departmentName || "General Nursing"}
                </p>
                <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground pt-1">
                  <span className="font-mono">{faculty.employeeCode || `ID-${faculty.staffId}`}</span>
                  <span>•</span>
                  <span className="flex items-center gap-1">
                    <Mail size={12} /> {faculty.email}
                  </span>
                  <span>•</span>
                  <span className="flex items-center gap-1">
                    <Phone size={12} /> {faculty.phone}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setTransferOpen(true)}
                className="gap-1.5 text-xs text-blue-600 border-blue-600/30 hover:bg-blue-50 dark:hover:bg-blue-950/40"
              >
                <ArrowRightLeft size={14} /> Transfer to Hospital
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPhotoModalOpen(true)}
                className="gap-1.5 text-xs"
              >
                <Camera size={14} /> Update Photo
              </Button>
              <Button asChild size="sm" className="bg-teal-600 hover:bg-teal-700 text-white gap-1.5 text-xs">
                <Link to="/hr/add-staff" search={{ staffId: faculty.staffId, institution: "college" }}>
                  Edit Profile
                </Link>
              </Button>
            </div>
          </div>
        </CardContent>

        {/* Tab Navigation */}
        <div className="flex border-t border-border px-6 overflow-x-auto bg-muted/20">
          {[
            { id: "overview", label: isNonTeaching ? "Overview & Role Profile" : "Overview & Statutory", icon: ShieldCheck },
            ...(!isNonTeaching
              ? [
                  { id: "subjects", label: "Assigned Subjects", icon: BookOpen },
                  { id: "roster", label: "Academic Roster", icon: Calendar },
                ]
              : []),
            { id: "leaves", label: "Leave Records", icon: Clock },
            { id: "payroll", label: "Payslips & Salary", icon: IndianRupee },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-2 py-3 px-4 text-xs font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? "border-teal-600 text-teal-600 dark:text-teal-400 font-bold bg-muted/40"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon size={14} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Tab 1: Overview & Statutory / Role Profile */}
      {activeTab === "overview" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {isNonTeaching ? (
            <Card className="border border-border/80 shadow-xs">
              <CardHeader className="pb-3 border-b border-border/60">
                <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <ShieldCheck size={16} className="text-teal-600" />
                  Staff Role & Operational Profile
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-3 text-xs">
                <div className="flex justify-between py-1 border-b border-border/40">
                  <span className="text-muted-foreground">Staff Category:</span>
                  <Badge variant="outline" className="font-semibold text-foreground">
                    {faculty.facultyType || "Administrative"} Staff
                  </Badge>
                </div>
                <div className="flex justify-between py-1 border-b border-border/40">
                  <span className="text-muted-foreground">College Department:</span>
                  <span className="font-semibold text-foreground">
                    {faculty.departmentName || "College Administration & Office"}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-border/40">
                  <span className="text-muted-foreground">Job Designation:</span>
                  <span className="font-semibold text-foreground">{faculty.designation}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-border/40">
                  <span className="text-muted-foreground">Highest Educational Qualification:</span>
                  <span className="font-medium text-foreground">
                    {faculty.highestQualification || "General Education"}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-border/40">
                  <span className="text-muted-foreground">Statutory INC Nursing Reg:</span>
                  <span className="text-muted-foreground italic">
                    Not Applicable (Non-Teaching Staff)
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-muted-foreground">College Employee ID:</span>
                  <span className="font-mono font-medium text-teal-600 dark:text-teal-400">
                    {faculty.employeeCode || `ACON-EMP-${faculty.staffId}`}
                  </span>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card className="border border-border/80 shadow-xs">
              <CardHeader className="pb-3 border-b border-border/60">
                <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <ShieldCheck size={16} className="text-teal-600" />
                  Indian Nursing Council & Academic Credentials
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-3 text-xs">
                <div className="flex justify-between py-1 border-b border-border/40">
                  <span className="text-muted-foreground">Highest Qualification:</span>
                  <span className="font-semibold text-foreground">
                    {faculty.highestQualification || "Not specified"}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-border/40">
                  <span className="text-muted-foreground">RN (Nurse) Reg No:</span>
                  <span className="font-mono font-medium text-foreground">
                    {faculty.rnNumber || "Pending Registration"}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-border/40">
                  <span className="text-muted-foreground">RM (Midwife) Reg No:</span>
                  <span className="font-mono font-medium text-foreground">
                    {faculty.rmNumber || "N/A"}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-border/40">
                  <span className="text-muted-foreground">State Nursing Council:</span>
                  <span className="font-medium text-foreground">
                    {faculty.nursingCouncilState || "Manipur"}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-border/40">
                  <span className="text-muted-foreground">INC Teacher Code:</span>
                  <span className="font-mono font-medium text-teal-600 dark:text-teal-400">
                    {faculty.incTeacherCode || "N/A"}
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-muted-foreground">Teaching Experience:</span>
                  <span className="font-semibold text-foreground">
                    {faculty.teachingExperienceYears || 0} Years
                  </span>
                </div>
              </CardContent>
            </Card>
          )}

          <Card className="border border-border/80 shadow-xs">
            <CardHeader className="pb-3 border-b border-border/60">
              <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
                <Building2 size={16} className="text-teal-600" />
                Employment & Bank Account
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 space-y-3 text-xs">
              <div className="flex justify-between py-1 border-b border-border/40">
                <span className="text-muted-foreground">Employment Classification:</span>
                <span className="font-semibold text-foreground">{faculty.employmentType}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-border/40">
                <span className="text-muted-foreground">Joining Date:</span>
                <span className="font-medium text-foreground">{faculty.joiningDate || "N/A"}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-border/40">
                <span className="text-muted-foreground">Bank Name:</span>
                <span className="font-medium text-foreground">{faculty.bankName || "Not Provided"}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-border/40">
                <span className="text-muted-foreground">Account Number:</span>
                <span className="font-mono text-foreground">{faculty.accountNumber || "N/A"}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-border/40">
                <span className="text-muted-foreground">IFSC Code:</span>
                <span className="font-mono text-foreground">{faculty.ifscCode || "N/A"}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-muted-foreground">Beneficiary Name:</span>
                <span className="font-medium text-foreground">{faculty.bankAccountName || faculty.name}</span>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tab 2: Assigned Subjects */}
      {activeTab === "subjects" && (
        <Card className="border border-border/80 shadow-xs">
          <CardHeader className="pb-3 border-b border-border/60 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
                <BookOpen size={16} className="text-teal-600" />
                Assigned Curriculum Subjects
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Curriculum courses and modules taught by this faculty member
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowAssignModal(true)}
              className="gap-1.5 text-xs text-teal-600 border-teal-600/30 hover:bg-teal-50 dark:hover:bg-teal-950/40"
            >
              <Plus size={14} />
              Assign Subject
            </Button>
          </CardHeader>
          <CardContent className="p-4">
            {assignedSubjects.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground">
                No subjects assigned yet. Click "Assign Subject" above to link curriculum courses.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {assignedSubjects.map((sub: any) => (
                  <div
                    key={sub.id}
                    className="p-3 rounded-lg border border-border/80 bg-card flex items-center justify-between"
                  >
                    <div>
                      <div className="font-semibold text-xs text-foreground flex items-center gap-2">
                        {sub.name}
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                          {sub.code}
                        </span>
                      </div>
                      <div className="text-[11px] text-muted-foreground mt-0.5">
                        {sub.courseName} • Sem/Year {sub.semesterOrYear}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleRemoveSubject(sub.id)}
                      className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 size={14} />
                    </Button>
                  </div>
                ))}
              </div>
            )}

            {/* Quick Assign Dialog */}
            {showAssignModal && (
              <div className="mt-4 p-4 border border-teal-200 dark:border-teal-900 rounded-xl bg-teal-50/50 dark:bg-teal-950/20 space-y-3">
                <h4 className="text-xs font-semibold text-teal-800 dark:text-teal-300">
                  Select Subject to Assign
                </h4>
                <div className="flex gap-2">
                  <select
                    className="flex-1 rounded-md border border-input bg-background px-3 py-1.5 text-xs text-foreground"
                    value={selectedSubjectId}
                    onChange={(e) => setSelectedSubjectId(e.target.value)}
                  >
                    <option value="">Select Curriculum Subject...</option>
                    {collegeSubjects?.map((s: any) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.code}) - {s.courseName || "Nursing"}
                      </option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    onClick={handleAddSubject}
                    disabled={!selectedSubjectId || assignMutation.isPending}
                    className="bg-teal-600 hover:bg-teal-700 text-white text-xs"
                  >
                    Add
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setShowAssignModal(false)}
                    className="text-xs"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Tab 3: Academic Roster */}
      {activeTab === "roster" && (
        <Card className="border border-border/80 shadow-xs">
          <CardHeader className="pb-3 border-b border-border/60">
            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Calendar size={16} className="text-teal-600" />
              Recent Academic Sessions & Duties
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4">
            {recentRosters.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground">
                No recent duty sessions found for this faculty member.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {recentRosters.map((session: any) => (
                  <div key={session.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-semibold text-foreground flex items-center gap-2">
                        <span>{session.date}</span>
                        <span className="font-mono text-muted-foreground">
                          ({session.startTime} - {session.endTime})
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
                          {session.dutyType}
                        </span>
                      </div>
                      <p className="text-muted-foreground text-[11px] mt-0.5">
                        {session.roomOrLab || session.hospitalWard ? `Location: ${session.roomOrLab || session.hospitalWard}` : ""}
                        {session.notes ? ` • ${session.notes}` : ""}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Tab 4: Leave Records */}
      {activeTab === "leaves" && (
        <Card className="border border-border/80 shadow-xs">
          <CardHeader className="pb-3 border-b border-border/60">
            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Clock size={16} className="text-teal-600" />
              Academic Leave History
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4">
            {recentLeaves.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground">
                No leave requests logged for this faculty member.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {recentLeaves.map((leave: any) => (
                  <div key={leave.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-semibold text-foreground flex items-center gap-2">
                        <span>
                          {leave.startDate} to {leave.endDate}
                        </span>
                        <Badge variant="outline" className="text-[10px]">
                          {leave.leaveType}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground text-[11px] mt-0.5">{leave.reason}</p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                        leave.status.includes("Approved")
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                          : leave.status === "Rejected"
                          ? "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
                          : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                      }`}
                    >
                      {leave.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Tab 5: Payslips & Salary */}
      {activeTab === "payroll" && (
        <Card className="border border-border/80 shadow-xs">
          <CardHeader className="pb-3 border-b border-border/60">
            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
              <IndianRupee size={16} className="text-teal-600" />
              Monthly Payslip & Compensation Ledger
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4">
            {recentPayslips.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground">
                No payslips generated yet for this faculty member.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {recentPayslips.map((slip: any) => (
                  <div key={slip.id} className="py-3 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-semibold text-foreground flex items-center gap-2">
                        <span>Month: {slip.month}</span>
                        <span className="font-mono text-muted-foreground">({slip.payslipNo})</span>
                      </div>
                      <div className="text-muted-foreground text-[11px] flex gap-3 mt-0.5">
                        <span>Basic: ₹{Number(slip.basicSalary).toLocaleString("en-IN")}</span>
                        <span>Academic Allow: ₹{Number(slip.academicAllowance).toLocaleString("en-IN")}</span>
                        <span>Exam Honorarium: ₹{Number(slip.examDutyHonorarium).toLocaleString("en-IN")}</span>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-sm text-foreground">
                        ₹{Number(slip.netSalary).toLocaleString("en-IN")}
                      </div>
                      <span className="text-[10px] text-teal-600 dark:text-teal-400 font-medium">
                        {slip.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Photo Capture / Upload Modal */}
      <PhotoCaptureDialog
        isOpen={photoModalOpen}
        onClose={() => setPhotoModalOpen(false)}
        entityType="staff"
        entityId={faculty.staffId}
        entityName={faculty.name}
        entityCode={faculty.employeeCode}
        currentPhotoUrl={faculty.photoUrl}
        institution="college"
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ["college-hr", "faculty-360", staffId] });
          queryClient.invalidateQueries({ queryKey: ["college-hr", "faculty-unified"] });
          queryClient.invalidateQueries({ queryKey: ["college-hr", "faculty"] });
          queryClient.invalidateQueries({ queryKey: ["id-card-entities"] });
          toast.success("Faculty photo updated successfully");
        }}
      />

      {/* Staff Transfer Dialog */}
      <StaffTransferDialog
        open={transferOpen}
        onOpenChange={setTransferOpen}
        initialStaff={{
          id: faculty.staffId,
          name: faculty.name,
          institution: "college",
          role: faculty.designation,
          department: faculty.departmentName,
          hospitalStaffId: faculty.hospitalStaffId,
        }}
      />
    </div>
  );
}
