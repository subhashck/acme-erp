import { useState, useEffect } from "react";
import { useNavigate, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  GraduationCap,
  ArrowLeft,
  Save,
  Building2,
  ShieldCheck,
  Stethoscope,
  IndianRupee,
  User,
  Award,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/ui/card";
import { toast } from "sonner";

interface CollegeFacultyOnboardingFormProps {
  staffId?: number;
}

export function CollegeFacultyOnboardingForm({ staffId }: CollegeFacultyOnboardingFormProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isEditing = Boolean(staffId);

  const [formData, setFormData] = useState({
    name: "",
    designation: "Assistant Professor",
    facultyType: "Teaching",
    departmentId: "",
    rnNumber: "",
    rmNumber: "",
    nursingCouncilState: "Manipur",
    highestQualification: "M.Sc. Nursing",
    incTeacherCode: "",
    teachingExperienceYears: "0",
    phone: "",
    email: "",
    aadhar: "",
    pan: "",
    employmentType: "Permanent",
    joiningDate: new Date().toISOString().slice(0, 10),
    basicSalary: "45000",
    hra: "6000",
    conveyance: "4000",
    academicAllowance: "5000",
    epfDeduct: true,
    esiDeduct: false,
    tdsPercent: "0",
    bankName: "",
    accountNumber: "",
    ifscCode: "",
    bankAccountName: "",
    hospitalStaffId: "",
  });

  // Load existing faculty data if editing
  const { data: existingFacultyData, isLoading: isLoadingFaculty } = useQuery({
    queryKey: ["college-hr", "faculty-single", staffId],
    queryFn: async () => {
      if (!staffId) return null;
      const res = await fetch(`/api/college/hr/faculty/${staffId}`);
      if (!res.ok) throw new Error("Failed to load faculty record");
      return res.json();
    },
    enabled: isEditing,
  });

  useEffect(() => {
    if (existingFacultyData?.faculty) {
      const f = existingFacultyData.faculty;
      setFormData({
        name: f.name || "",
        designation: f.designation || "Assistant Professor",
        facultyType: f.facultyType || "Teaching",
        departmentId: f.departmentId ? String(f.departmentId) : "",
        rnNumber: f.rnNumber || "",
        rmNumber: f.rmNumber || "",
        nursingCouncilState: f.nursingCouncilState || "Manipur",
        highestQualification: f.highestQualification || "M.Sc. Nursing",
        incTeacherCode: f.incTeacherCode || "",
        teachingExperienceYears: String(f.teachingExperienceYears ?? 0),
        phone: f.phone || "",
        email: f.email || "",
        aadhar: f.aadhar || "",
        pan: f.pan || "",
        employmentType: f.employmentType || "Permanent",
        joiningDate: f.joiningDate ? String(f.joiningDate).slice(0, 10) : new Date().toISOString().slice(0, 10),
        basicSalary: String(f.basicSalary ?? "0"),
        hra: String(f.hra ?? "0"),
        conveyance: String(f.conveyance ?? "0"),
        academicAllowance: String(f.academicAllowance ?? "0"),
        epfDeduct: Boolean(f.epfDeduct),
        esiDeduct: Boolean(f.esiDeduct),
        tdsPercent: String(f.tdsPercent ?? "0"),
        bankName: f.bankName || "",
        accountNumber: f.accountNumber || "",
        ifscCode: f.ifscCode || "",
        bankAccountName: f.bankAccountName || "",
        hospitalStaffId: f.hospitalStaffId ? String(f.hospitalStaffId) : "",
      });
    }
  }, [existingFacultyData]);

  // Departments
  const { data: departments = [] } = useQuery({
    queryKey: ["college-hr", "departments"],
    queryFn: async () => {
      const res = await fetch("/api/college/hr/departments");
      if (!res.ok) throw new Error("Failed to load departments");
      return res.json();
    },
  });

  // Mutation for Save / Update
  const mutation = useMutation({
    mutationFn: async (payload: any) => {
      const url = isEditing ? `/api/college/hr/faculty/${staffId}` : "/api/college/hr/faculty";
      const method = isEditing ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || `Failed to ${isEditing ? "update" : "onboard"} faculty`);
      }
      return res.json();
    },
    onSuccess: () => {
      toast.success(isEditing ? "Faculty profile updated successfully!" : "Faculty onboarded successfully!");
      queryClient.invalidateQueries({ queryKey: ["college-hr", "faculty-unified"] });
      queryClient.invalidateQueries({ queryKey: ["college-hr", "faculty"] });
      navigate({ to: "/hr/staff-list", search: { institution: "college" } as any });
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to save faculty details");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.name.trim() || !formData.email.trim() || !formData.phone.trim()) {
      toast.error("Please fill in all required fields (Name, Email, Phone)");
      return;
    }

    const payload = {
      name: formData.name.trim(),
      designation: formData.designation,
      facultyType: formData.facultyType,
      departmentId: formData.departmentId ? Number(formData.departmentId) : null,
      rnNumber: formData.rnNumber.trim() || null,
      rmNumber: formData.rmNumber.trim() || null,
      nursingCouncilState: formData.nursingCouncilState.trim() || null,
      highestQualification: formData.highestQualification.trim() || null,
      incTeacherCode: formData.incTeacherCode.trim() || null,
      teachingExperienceYears: Number(formData.teachingExperienceYears) || 0,
      phone: formData.phone.trim(),
      email: formData.email.trim().toLowerCase(),
      aadhar: formData.aadhar.trim(),
      pan: formData.pan.trim().toUpperCase(),
      employmentType: formData.employmentType,
      joiningDate: formData.joiningDate,
      salary:
        Number(formData.basicSalary || 0) +
        Number(formData.hra || 0) +
        Number(formData.conveyance || 0) +
        Number(formData.academicAllowance || 0),
      basicSalary: Number(formData.basicSalary || 0),
      hra: Number(formData.hra || 0),
      conveyance: Number(formData.conveyance || 0),
      academicAllowance: Number(formData.academicAllowance || 0),
      epfDeduct: formData.epfDeduct,
      esiDeduct: formData.esiDeduct,
      tdsPercent: Number(formData.tdsPercent || 0),
      bankName: formData.bankName.trim() || null,
      accountNumber: formData.accountNumber.trim() || null,
      ifscCode: formData.ifscCode.trim() || null,
      bankAccountName: formData.bankAccountName.trim() || null,
      hospitalStaffId: formData.hospitalStaffId ? Number(formData.hospitalStaffId) : null,
    };

    mutation.mutate(payload);
  };

  if (isEditing && isLoadingFaculty) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link to="/hr/staff-list" search={{ institution: "college" }}>
            <Button variant="outline" size="sm" className="h-9 w-9 p-0">
              <ArrowLeft size={16} />
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
              <GraduationCap className="h-6 w-6 text-teal-600 dark:text-teal-400" />
              {isEditing ? "Edit College Faculty Profile" : "Onboard College Faculty & Staff"}
            </h1>
            <p className="text-sm text-muted-foreground">
              Acme College of Nursing (ACON) — Statutory INC accreditation, academic rank, and allowances
            </p>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Section 1: Basic Info */}
        <Card className="border border-border/80 shadow-xs">
          <CardHeader className="pb-3 border-b border-border/60">
            <CardTitle className="text-base font-semibold flex items-center gap-2 text-foreground">
              <User size={18} className="text-teal-600 dark:text-teal-400" />
              Basic Personal Details
            </CardTitle>
            <CardDescription className="text-xs">
              Primary identification, contact, and official communications
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs font-semibold text-foreground">
                Full Name <span className="text-destructive">*</span>
              </label>
              <Input
                placeholder="e.g. Prof. / Dr. / Ms. Name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                Email Address <span className="text-destructive">*</span>
              </label>
              <Input
                type="email"
                placeholder="name@acon.edu.in"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                Mobile Number <span className="text-destructive">*</span>
              </label>
              <Input
                placeholder="10-digit mobile"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Aadhaar Number</label>
              <Input
                placeholder="12-digit UID"
                value={formData.aadhar}
                onChange={(e) => setFormData({ ...formData, aadhar: e.target.value })}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">PAN Number</label>
              <Input
                placeholder="ABCDE1234F"
                value={formData.pan}
                onChange={(e) => setFormData({ ...formData, pan: e.target.value })}
              />
            </div>
          </CardContent>
        </Card>

        {/* Section 2: Academic Role & Appointment */}
        <Card className="border border-border/80 shadow-xs">
          <CardHeader className="pb-3 border-b border-border/60">
            <CardTitle className="text-base font-semibold flex items-center gap-2 text-foreground">
              <Building2 size={18} className="text-teal-600 dark:text-teal-400" />
              Academic Appointment & Department
            </CardTitle>
            <CardDescription className="text-xs">
              College academic designation, department affiliation, and employment terms
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Academic Department</label>
              <select
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-hidden focus:ring-1 focus:ring-teal-500"
                value={formData.departmentId}
                onChange={(e) => setFormData({ ...formData, departmentId: e.target.value })}
              >
                <option value="">Select Department...</option>
                {departments?.map((d: any) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Academic Rank / Designation</label>
              <select
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-hidden focus:ring-1 focus:ring-teal-500"
                value={formData.designation}
                onChange={(e) => setFormData({ ...formData, designation: e.target.value })}
              >
                <option value="Principal">Principal / Dean</option>
                <option value="Vice Principal">Vice Principal</option>
                <option value="Professor">Professor</option>
                <option value="Associate Professor">Associate Professor</option>
                <option value="Assistant Professor">Assistant Professor</option>
                <option value="Tutor">Tutor / Lecturer</option>
                <option value="Clinical Instructor">Clinical Instructor</option>
                <option value="Librarian">Librarian</option>
                <option value="Accountant">Accountant / Cashier</option>
                <option value="Office Assistant">Office Assistant</option>
                <option value="Computer Operator">Computer Operator</option>
                <option value="Storekeeper">Storekeeper</option>
                <option value="Multi Tasking Staff">Multi Tasking Staff (MTS)</option>
                <option value="Housekeeping Staff">Housekeeping Staff</option>
                <option value="Security Guard">Security Guard</option>
                <option value="Driver">Driver</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Faculty Classification</label>
              <select
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-hidden focus:ring-1 focus:ring-teal-500"
                value={formData.facultyType}
                onChange={(e) => setFormData({ ...formData, facultyType: e.target.value })}
              >
                <option value="Teaching">Teaching Faculty</option>
                <option value="Non-Teaching">Non-Teaching Staff</option>
                <option value="Administrative">Administrative Staff</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Employment Nature</label>
              <select
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-hidden focus:ring-1 focus:ring-teal-500"
                value={formData.employmentType}
                onChange={(e) => setFormData({ ...formData, employmentType: e.target.value })}
              >
                <option value="Permanent">Permanent</option>
                <option value="Contractual">Contractual</option>
                <option value="Guest/Visiting">Guest / Visiting Faculty</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Date of Joining</label>
              <Input
                type="date"
                value={formData.joiningDate}
                onChange={(e) => setFormData({ ...formData, joiningDate: e.target.value })}
              />
            </div>
          </CardContent>
        </Card>

        {/* Section 3: Statutory Nursing Council Credentials */}
        <Card className="border border-border/80 shadow-xs">
          <CardHeader className="pb-3 border-b border-border/60">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base font-semibold flex items-center gap-2 text-foreground">
                  <ShieldCheck size={18} className="text-teal-600 dark:text-teal-400" />
                  Statutory Nursing Council (INC & State) Credentials
                </CardTitle>
                <CardDescription className="text-xs">
                  {formData.facultyType === "Teaching"
                    ? "Accreditation details required for Indian Nursing Council (INC) annual inspections"
                    : "Optional / Not required for Non-Teaching & Administrative Personnel"}
                </CardDescription>
              </div>
              {formData.facultyType !== "Teaching" && (
                <Badge variant="secondary" className="text-xs font-normal">
                  Optional for Non-Teaching
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">RN Registration Number</label>
              <Input
                placeholder="e.g. MNC-RN-12345"
                value={formData.rnNumber}
                onChange={(e) => setFormData({ ...formData, rnNumber: e.target.value })}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">RM Registration Number</label>
              <Input
                placeholder="e.g. MNC-RM-12345"
                value={formData.rmNumber}
                onChange={(e) => setFormData({ ...formData, rmNumber: e.target.value })}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Registering State Council</label>
              <Input
                placeholder="e.g. Manipur Nursing Council"
                value={formData.nursingCouncilState}
                onChange={(e) => setFormData({ ...formData, nursingCouncilState: e.target.value })}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Highest Nursing Qualification</label>
              <Input
                placeholder="e.g. M.Sc. Nursing (Medical Surgical)"
                value={formData.highestQualification}
                onChange={(e) => setFormData({ ...formData, highestQualification: e.target.value })}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">INC Teacher Code</label>
              <Input
                placeholder="INC-TC-XXXXX"
                value={formData.incTeacherCode}
                onChange={(e) => setFormData({ ...formData, incTeacherCode: e.target.value })}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Teaching Experience (Years)</label>
              <Input
                type="number"
                step="0.5"
                placeholder="e.g. 5.5"
                value={formData.teachingExperienceYears}
                onChange={(e) => setFormData({ ...formData, teachingExperienceYears: e.target.value })}
              />
            </div>
          </CardContent>
        </Card>

        {/* Section 4: Dual Hospital Linkage */}
        <Card className="border border-border/80 shadow-xs">
          <CardHeader className="pb-3 border-b border-border/60">
            <CardTitle className="text-base font-semibold flex items-center gap-2 text-foreground">
              <Stethoscope size={18} className="text-teal-600 dark:text-teal-400" />
              Hospital Clinical Appointment Linkage
            </CardTitle>
            <CardDescription className="text-xs">
              For faculty with dual responsibilities in Acme Fertility & Healthcare Center clinical wards
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Linked Hospital Staff ID (Optional)</label>
              <Input
                placeholder="e.g. 42 (from Hospital staff record)"
                value={formData.hospitalStaffId}
                onChange={(e) => setFormData({ ...formData, hospitalStaffId: e.target.value })}
              />
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Links clinical rotations in ICU/Ward duty directly to the hospital staff identity.
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Section 5: Academic Remuneration */}
        <Card className="border border-border/80 shadow-xs">
          <CardHeader className="pb-3 border-b border-border/60">
            <CardTitle className="text-base font-semibold flex items-center gap-2 text-foreground">
              <IndianRupee size={18} className="text-teal-600 dark:text-teal-400" />
              Monthly Academic Compensation
            </CardTitle>
            <CardDescription className="text-xs">
              Academic allowances, statutory deductions, and college bank transfer details
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Basic Pay (₹)</label>
              <Input
                type="number"
                value={formData.basicSalary}
                onChange={(e) => setFormData({ ...formData, basicSalary: e.target.value })}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">HRA (₹)</label>
              <Input
                type="number"
                value={formData.hra}
                onChange={(e) => setFormData({ ...formData, hra: e.target.value })}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Conveyance (₹)</label>
              <Input
                type="number"
                value={formData.conveyance}
                onChange={(e) => setFormData({ ...formData, conveyance: e.target.value })}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Academic Allowance (₹)</label>
              <Input
                type="number"
                value={formData.academicAllowance}
                onChange={(e) => setFormData({ ...formData, academicAllowance: e.target.value })}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Bank Name</label>
              <Input
                placeholder="Bank Name"
                value={formData.bankName}
                onChange={(e) => setFormData({ ...formData, bankName: e.target.value })}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Account Number</label>
              <Input
                placeholder="Account No"
                value={formData.accountNumber}
                onChange={(e) => setFormData({ ...formData, accountNumber: e.target.value })}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">IFSC Code</label>
              <Input
                placeholder="IFSC"
                value={formData.ifscCode}
                onChange={(e) => setFormData({ ...formData, ifscCode: e.target.value })}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Account Holder Name</label>
              <Input
                placeholder="Name as per Bank"
                value={formData.bankAccountName}
                onChange={(e) => setFormData({ ...formData, bankAccountName: e.target.value })}
              />
            </div>
          </CardContent>
        </Card>

        {/* Submit Bar */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
          <Link to="/hr/staff-list" search={{ institution: "college" }}>
            <Button variant="outline" type="button">
              Cancel
            </Button>
          </Link>
          <Button
            type="submit"
            disabled={mutation.isPending}
            className="bg-teal-600 hover:bg-teal-700 text-white gap-2 font-medium shadow-sm"
          >
            <Save size={16} />
            {mutation.isPending
              ? isEditing
                ? "Updating Profile..."
                : "Registering Faculty..."
              : isEditing
              ? "Update Faculty Profile"
              : "Complete Faculty Registration"}
          </Button>
        </div>
      </form>
    </div>
  );
}
