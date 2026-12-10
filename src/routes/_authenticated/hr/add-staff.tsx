import { zodResolver } from "@hookform/resolvers/zod";
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import * as React from "react";
import { ArrowLeft, BriefcaseBusiness, Building2, Check, ChevronLeft, ChevronRight, IdCard, Plus, Save, UserRound, Trash2, Calendar as CalendarIcon, Users } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useForm, useFieldArray, Controller } from "react-hook-form";
import { z } from "zod";
import { Field } from "../../../components/Field";
import { ModuleLayout } from "../../../components/ModuleLayout";
import { queryClient, useRpcQuery } from "../../../lib/query";
import { client } from "../../../services/rpc";
import { Button } from "../../../ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../ui/card";
import { Select } from "../../../ui/select";
import type { RoleTypeRow, DepartmentRow, StaffRow } from "../../../types";
import { cn } from "../../../utils/cn";
import { Popover, PopoverContent, PopoverTrigger } from "../../../components/ui/popover";
import { Calendar } from "../../../components/ui/calendar";
import { Label } from "../../../ui/label";
import { format, isValid, parseISO } from "date-fns";
import CurrencyFormat from "react-currency-format";
import { HrTenantProvider, useHrTenant } from "../../../lib/hr-tenant-context";
import { HrTenantToggle } from "../../../components/hr/HrTenantToggle";
import { useUserPermissions } from "../../../lib/permissions";

function safeParseDate(value: string | Date | undefined | null): Date | undefined {
  if (!value) return undefined;
  if (value instanceof Date) return isValid(value) ? value : undefined;
  try {
    const str = String(value).trim();
    if (!str || str === "null" || str === "undefined" || str === "Invalid Date") return undefined;
    const parsed = str.includes("T") ? parseISO(str) : new Date(str);
    return isValid(parsed) && !isNaN(parsed.getTime()) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function safeFormatDate(value: string | Date | undefined | null, formatStr: string = "PPP"): string | null {
  const d = safeParseDate(value);
  if (!d) return null;
  try {
    return format(d, formatStr);
  } catch {
    return null;
  }
}

function normalizeDateString(dateVal: any): string {
  if (!dateVal) return "";
  const d = safeParseDate(dateVal);
  return d ? format(d, "yyyy-MM-dd") : "";
}

export const Route = createFileRoute("/_authenticated/hr/add-staff")({
  validateSearch: z.object({
    staffId: z.number().optional(),
    institution: z.enum(["hospital", "college"]).optional(),
  }),
  component: AddStaffRoute,
});

function AddStaffRoute() {
  const search = Route.useSearch();
  return (
    <HrTenantProvider defaultTenant={search.institution}>
      <AddStaffPage staffId={search.staffId} />
    </HrTenantProvider>
  );
}

function AddStaffPage({ staffId }: { staffId?: number }) {
  return <HospitalAddStaffContent staffId={staffId} />;
}

const ACADEMIC_DESIGNATION_OPTIONS: [string, string][] = [
  ["Principal", "Principal / Dean"],
  ["Vice Principal", "Vice Principal"],
  ["Professor", "Professor"],
  ["Associate Professor", "Associate Professor"],
  ["Assistant Professor", "Assistant Professor"],
  ["Tutor", "Tutor / Lecturer"],
  ["Clinical Instructor", "Clinical Instructor"],
  ["Librarian", "Librarian"],
  ["Accountant", "Accountant / Cashier"],
  ["Office Assistant", "Office Assistant"],
  ["Computer Operator", "Computer Operator"],
  ["Storekeeper", "Storekeeper"],
  ["Multi Tasking Staff", "Multi Tasking Staff (MTS)"],
  ["Housekeeping Staff", "Housekeeping Staff"],
  ["Security Guard", "Security Guard"],
  ["Driver", "Driver"],
];

const staffSchema = z.object({
  isCollegeStaff: z.boolean().optional(),
  name: z.string().min(2, "Enter the employee name"),
  role: z.string().optional(),
  departmentId: z.coerce.number().optional(),
  collegeDepartmentId: z.string().optional(),
  academicDesignation: z.string().optional(),
  facultyType: z.enum(["Teaching", "Non-Teaching", "Administrative"]).default("Teaching"),
  collegeEmploymentType: z.enum(["Permanent", "Contractual", "Guest/Visiting"]).default("Permanent"),
  phone: z.string().min(7, "Enter a valid phone number"),
  email: z.string().email("Enter a valid email"),
  status: z.enum(["Active", "Terminated", "Long Leave", "Resigned"]),
  aadhar: z.string().optional().default(""),
  pan: z.string().optional().default("").transform((val) => val.toUpperCase()),
  epfNumber: z.string().optional(),
  esiNumber: z.string().optional(),
  nationality: z.string().optional(),
  landmarkCurrentAddress: z.string().optional(),
  landmarkPermanentAddress: z.string().optional(),
  educationHistory: z.array(z.object({
    qualification: z.string().optional(),
    institution: z.string().optional(),
    year: z.string().optional(),
    grade: z.string().optional()
  })).default([]),
  professionalHistory: z.array(z.object({
    employer: z.string().optional(),
    designation: z.string().optional(),
    from: z.string().optional(),
    to: z.string().optional(),
    lastSalary: z.coerce.number().optional(),
    reasonForLeaving: z.string().optional(),
    responsibilities: z.string().optional()
  })).default([]),
  bankName: z.string().optional(),
  accountNumber: z.string().optional(),
  ifscCode: z.string().optional(),
  bankAccountName: z.string().optional(),
  dateOfBirth: z.string().optional().default(""),
  dateOfJoining: z.string().optional(),
  lastWorkingDate: z.string().optional(),
  isExecutive: z.boolean().optional(),
  effectiveDate: z.string().optional(),
  employmentType: z.enum(["Permanent", "Contract", "Probation", "Intern"]).default("Permanent"),
  permanentConfirmationDate: z.string().optional(),
  employmentStartDate: z.string().optional(),
  employmentEndDate: z.string().optional(),
  supervisor1Id: z.string().optional(),
  supervisor2Id: z.string().optional(),
  gender: z.enum(["Male", "Female", "Others"]).optional(),
  religion: z.string().optional(),
  maritalStatus: z.enum(["Single", "Married", "Divorced", "Widowed"]).optional(),
  bloodGroup: z.string().optional(),
  currentAddress: z.string().optional().default(""),
  permanentAddress: z.string().optional().default(""),
  nominees: z.array(z.object({
    name: z.string().min(1, "Nominee name is required"),
    relationship: z.string().min(1, "Relationship is required"),
    percentage: z.coerce.number().min(1, "Percentage must be at least 1").max(100, "Percentage cannot exceed 100")
  })).default([]),
  certifications: z.array(z.object({
    name: z.string().min(1, "Certification Name is required"),
    issuingOrganization: z.string().min(1, "Issuing Organization is required"),
    validityPeriod: z.string().min(1, "Validity Period is required"),
    certificateNumber: z.string().min(1, "Certificate Number is required")
  })).default([]),
  familyMembers: z.array(z.object({
    name: z.string().optional().default(""),
    relationship: z.string().optional().default(""),
    ageDob: z.string().optional(),
    contactNo: z.string().optional()
  })).default([]),
  mncRegistrationNo: z.string().optional(),
  mncValidityUpto: z.string().optional(),
  mmcRegistrationNo: z.string().optional(),
  mmcValidityUpto: z.string().optional()
}).superRefine((data, ctx) => {
  if (data.nominees && data.nominees.length > 0) {
    const sum = data.nominees.reduce((acc, curr) => acc + (curr.percentage || 0), 0);
    if (sum !== 100) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["nominees"], message: "The sum of nominee percentages must equal 100%" });
    }
  }

  if (data.aadhar && !/^[2-9]\d{11}$/.test(data.aadhar)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["aadhar"], message: "Aadhar must be a valid 12-digit number and cannot start with 0 or 1" });
  }
  if (data.pan && !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/i.test(data.pan)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["pan"], message: "Invalid PAN format" });
  }

  if (data.isCollegeStaff) {
    if (!data.academicDesignation || data.academicDesignation.trim().length < 2) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["academicDesignation"], message: "Select an academic rank or designation" });
    }
    return;
  }

  if (!data.role || data.role.trim().length < 2) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["role"], message: "Select a role" });
  }
  if (!data.departmentId || data.departmentId <= 0) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["departmentId"], message: "Select a department" });
  }
  if (!data.dateOfBirth || !data.dateOfBirth.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["dateOfBirth"], message: "Date of birth is required" });
  }
  if (!data.currentAddress || !data.currentAddress.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["currentAddress"], message: "Current address is required" });
  }
  if (!data.permanentAddress || !data.permanentAddress.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["permanentAddress"], message: "Permanent address is required" });
  }
  if (!data.aadhar) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["aadhar"], message: "Aadhar must be a valid 12-digit number and cannot start with 0 or 1" });
  }
  if (!data.pan) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["pan"], message: "Invalid PAN format" });
  }

  const hasFather = data.familyMembers.some(f => f.relationship === "Father" && f.name?.trim());
  const hasMother = data.familyMembers.some(f => f.relationship === "Mother" && f.name?.trim());
  if (!hasFather || !hasMother) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["familyMembers"], message: "Father and Mother details are mandatory in Family Members" });
  }
  if (data.maritalStatus === "Married") {
    const hasSpouse = data.familyMembers.some(f => f.relationship === "Spouse" && f.name?.trim());
    if (!hasSpouse) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["familyMembers"], message: "Spouse details are mandatory when Marital Status is Married" });
    }
  }
});

type StaffFormInput = z.input<typeof staffSchema>;
type StaffFormValues = z.output<typeof staffSchema>;


const defaultValues: Partial<StaffFormInput> = {
  isCollegeStaff: false,
  status: "Active",
  collegeDepartmentId: "",
  academicDesignation: "Assistant Professor",
  facultyType: "Teaching",
  collegeEmploymentType: "Permanent",
  aadhar: "",
  pan: "",
  currentAddress: "",
  permanentAddress: "",
  landmarkCurrentAddress: "",
  landmarkPermanentAddress: "",
  epfNumber: "",
  esiNumber: "",
  educationHistory: [],
  professionalHistory: [],
  bankName: "",
  accountNumber: "",
  ifscCode: "",
  bankAccountName: "",
  dateOfBirth: "",
  dateOfJoining: "",
  lastWorkingDate: "",
  isExecutive: false,
  supervisor1Id: "",
  supervisor2Id: "",
  gender: "Male",
  religion: "",
  maritalStatus: "Single",
  bloodGroup: "",
  nominees: [],
  certifications: [],
  familyMembers: [
    { name: "", relationship: "Father", ageDob: "", contactNo: "" },
    { name: "", relationship: "Mother", ageDob: "", contactNo: "" }
  ],
  mncRegistrationNo: "",
  mncValidityUpto: "",
  mmcRegistrationNo: "",
  mmcValidityUpto: "",
  effectiveDate: new Date().toISOString().split('T')[0],
  employmentType: "Permanent",
  permanentConfirmationDate: "",
  employmentStartDate: "",
  employmentEndDate: "",
  nationality: "Indian"
};

// Calculate exactly 100 years ago from today
const hundredYearsAgo = new Date()
hundredYearsAgo.setFullYear(hundredYearsAgo.getFullYear() - 100)

function HospitalAddStaffContent({ staffId }: { staffId?: number }) {
  const navigate = useNavigate();
  const isEditing = !!staffId;
  const { activeTenant, canManageHospitalStaff } = useHrTenant();
  const { canViewCollege } = useUserPermissions();
  const isCollege = activeTenant === "college" || (!canManageHospitalStaff && staffId === undefined);

  const rolesQuery = useRpcQuery<RoleTypeRow[]>(["masters-roles"], () => client.masters.roles.$get());
  const activeRoles = (rolesQuery.data ?? []).filter((r) => r.active).map((r) => r.name);

  const deptsQuery = useRpcQuery<DepartmentRow[]>(["departments"], () => client.departments.$get());
  const staffQuery = useRpcQuery<StaffRow[]>(["staff"], () => client.hr.staff.$get(), { enabled: !isCollege });
  const banksQuery = useRpcQuery<any[]>(["masters-banks"], () => client.masters.banks.$get());

  const collegeDeptsQuery = useQuery<any[]>({
    queryKey: ["college-hr", "departments"],
    queryFn: async () => {
      const res = await fetch("/api/college/hr/departments");
      if (!res.ok) throw new Error("Failed to load college departments");
      return res.json();
    },
    enabled: isCollege,
  });

  const collegeDesignationsQuery = useQuery<any[]>({
    queryKey: ["masters-academic-designations", "active"],
    queryFn: async () => {
      const res = await fetch("/api/masters/academic-designations?activeOnly=true");
      if (!res.ok) throw new Error("Failed to load academic designations");
      return res.json();
    },
    enabled: isCollege,
  });

  const collegeFacultyQuery = useQuery<any>({
    queryKey: ["college-hr", "faculty-single", staffId],
    queryFn: async () => {
      const res = await fetch(`/api/college/hr/faculty/${staffId}`);
      if (!res.ok) throw new Error("Failed to load faculty record");
      return res.json();
    },
    enabled: isEditing && isCollege,
  });

  const deptOptions = (deptsQuery.data ?? []).map((d) => [String(d.id), d.name] as [string, string]);
  const collegeDeptOptions: [string, string][] = (collegeDeptsQuery.data ?? []).map((d: any) => [
    String(d.id),
    `${d.name} (${d.code})`,
  ]);
  const academicDesignationOptions: [string, string][] =
    collegeDesignationsQuery.data && collegeDesignationsQuery.data.length > 0
      ? collegeDesignationsQuery.data.map((d: any) => [String(d.name), String(d.label || d.name)])
      : ACADEMIC_DESIGNATION_OPTIONS;
  const activeBanks = (banksQuery.data ?? []).filter((b) => b.active).map((b) => b.name);

  const existingStaff = !isCollege && staffId ? staffQuery.data?.find((s) => s.staffId === staffId) : undefined;
  const existingCollegeFaculty = isCollege ? collegeFacultyQuery.data?.faculty : undefined;

  const hrProfileQuery = useRpcQuery<any>(["staff-hr-profile", staffId], () => client.hr.staff[":id"].profile.$get({ param: { id: String(staffId) } }), { enabled: isEditing && !isCollege });

  const supervisorsQuery = useRpcQuery<any>(
    ["staff-supervisors", staffId, existingStaff?.version],
    () => (client.hr.staff[":id"].supervisors as any).$get({
      param: { id: String(staffId) },
      query: { version: existingStaff?.version ? String(existingStaff.version) : undefined }
    }),
    { enabled: isEditing && !isCollege && !!existingStaff?.version }
  );

  const form = useForm<StaffFormInput, unknown, StaffFormValues>({
    resolver: zodResolver(staffSchema),
    defaultValues
  });

  React.useEffect(() => {
    form.setValue("isCollegeStaff", isCollege);
  }, [isCollege, form]);

  const isExecutiveVal = form.watch("isExecutive");
  const maritalStatusVal = form.watch("maritalStatus");
  const employmentTypeVal = form.watch("employmentType");

  const { fields: edFields, append: appendEd, remove: removeEd } = useFieldArray({
    control: form.control,
    name: "educationHistory"
  });

  const { fields: proFields, append: appendPro, remove: removePro } = useFieldArray({
    control: form.control,
    name: "professionalHistory"
  });

  const { fields: nomineeFields, append: appendNominee, remove: removeNominee } = useFieldArray({
    control: form.control,
    name: "nominees"
  });

  const { fields: certFields, append: appendCert, remove: removeCert } = useFieldArray({
    control: form.control,
    name: "certifications"
  });

  const { fields: familyMemberFields, append: appendFamilyMember, remove: removeFamilyMember } = useFieldArray({
    control: form.control,
    name: "familyMembers"
  });

  const { session } = Route.useRouteContext() as { session?: any };
  const isAdminOrHr = session.data?.user?.role === "admin" || session.data?.user?.role === "hr";
  const canAccessPage = isCollege ? (isAdminOrHr || canViewCollege) : isAdminOrHr;

  const isLoading =
    rolesQuery.isLoading ||
    deptsQuery.isLoading ||
    banksQuery.isLoading ||
    (isCollege && collegeDeptsQuery.isLoading) ||
    (isEditing && (isCollege ? collegeFacultyQuery.isLoading : (staffQuery.isLoading || hrProfileQuery.isLoading)));

  const hasInitialized = React.useRef(false);

  React.useEffect(() => {
    if (isCollege && existingCollegeFaculty && !hasInitialized.current) {
      const f = existingCollegeFaculty;
      form.reset({
        ...defaultValues,
        isCollegeStaff: true,
        name: f.name || "",
        phone: f.phone || "",
        email: f.email || "",
        status: (["Active", "Terminated", "Long Leave", "Resigned"].includes(f.status) ? f.status : "Active") as StaffFormInput["status"],
        aadhar: f.aadhar || "",
        pan: f.pan || "",
        bankName: f.bankName || "",
        accountNumber: f.accountNumber || "",
        ifscCode: f.ifscCode || "",
        bankAccountName: f.bankAccountName || f.name || "",
        collegeDepartmentId: f.departmentId ? String(f.departmentId) : "",
        academicDesignation: f.designation || "Assistant Professor",
        facultyType: (["Teaching", "Non-Teaching", "Administrative"].includes(f.facultyType) ? f.facultyType : "Teaching") as StaffFormInput["facultyType"],
        collegeEmploymentType: (["Permanent", "Contractual", "Guest/Visiting"].includes(f.employmentType) ? f.employmentType : "Permanent") as StaffFormInput["collegeEmploymentType"],
        dateOfJoining: normalizeDateString(f.joiningDate),
      });
      hasInitialized.current = true;
      return;
    }

    if (!isCollege && existingStaff && !hasInitialized.current && (hrProfileQuery.isSuccess || !isEditing)) {
      const profile = hrProfileQuery.data;
      form.reset({
        name: existingStaff.name,
        role: existingStaff.role,
        departmentId: existingStaff.departmentId ?? undefined,
        phone: existingStaff.phone ?? "",
        email: existingStaff.email ?? "",
        status: existingStaff.status as StaffFormInput["status"],
        aadhar: existingStaff.aadhar ?? "",
        pan: existingStaff.pan ?? "",
        nationality: profile?.nationality ?? "Indian",
        currentAddress: profile?.currentAddress ?? "",
        landmarkCurrentAddress: profile?.landmarkCurrentAddress ?? "",
        permanentAddress: profile?.permanentAddress ?? "",
        landmarkPermanentAddress: profile?.landmarkPermanentAddress ?? "",
        epfNumber: profile?.epfNumber ?? "",
        esiNumber: profile?.esiNumber ?? "",
        educationHistory: Array.isArray(profile?.educationHistory) ? profile.educationHistory : [],
        professionalHistory: Array.isArray(profile?.professionalHistory) ? profile.professionalHistory.map((item: any) => ({
          ...item,
          from: normalizeDateString(item.from),
          to: normalizeDateString(item.to)
        })) : [],
        bankName: (existingStaff as any).bankName ?? "",
        accountNumber: (existingStaff as any).accountNumber ?? "",
        ifscCode: (existingStaff as any).ifscCode ?? "",
        bankAccountName: (existingStaff as any).bankAccountName ?? (existingStaff as any).name ?? "",
        dateOfBirth: normalizeDateString(profile?.dateOfBirth),
        dateOfJoining: normalizeDateString(profile?.dateOfJoining),
        lastWorkingDate: normalizeDateString(profile?.lastWorkingDate),
        isExecutive: existingStaff.isExecutive ?? false,
        effectiveDate: normalizeDateString(existingStaff.effectiveDate) || new Date().toISOString().split('T')[0],
        employmentType: (existingStaff.employmentType as any) ?? "Permanent",
        permanentConfirmationDate: normalizeDateString(existingStaff.permanentConfirmationDate),
        employmentStartDate: normalizeDateString(existingStaff.employmentStartDate),
        employmentEndDate: normalizeDateString(existingStaff.employmentEndDate),
        supervisor1Id: supervisorsQuery.data?.explicitSupervisors?.supervisor1?.staffId?.toString() ?? "",
        supervisor2Id: supervisorsQuery.data?.explicitSupervisors?.supervisor2?.staffId?.toString() ?? "",
        gender: (profile?.gender as any) ?? "Male",
        religion: profile?.religion ?? "",
        maritalStatus: (profile?.maritalStatus as any) ?? "Single",
        bloodGroup: profile?.bloodGroup ?? "",
        nominees: Array.isArray(profile?.nominees) ? profile.nominees : [],
        certifications: Array.isArray(profile?.certifications) ? profile.certifications : [],
        familyMembers: Array.isArray(profile?.familyMembers) ? profile.familyMembers : defaultValues.familyMembers,
        mncRegistrationNo: profile?.mncRegistrationNo ?? "",
        mncValidityUpto: normalizeDateString(profile?.mncValidityUpto),
        mmcRegistrationNo: profile?.mmcRegistrationNo ?? "",
        mmcValidityUpto: normalizeDateString(profile?.mmcValidityUpto)
      });
      hasInitialized.current = true;
    }
  }, [existingStaff, hrProfileQuery.data, hrProfileQuery.isSuccess, supervisorsQuery.data, supervisorsQuery.isSuccess, isEditing, form]);

  React.useEffect(() => {
    if (hasInitialized.current && maritalStatusVal === "Married") {
      const currentMembers = form.getValues("familyMembers") || [];
      const hasSpouse = currentMembers.some(m => m.relationship === "Spouse");
      if (!hasSpouse) {
        appendFamilyMember({ name: "", relationship: "Spouse", ageDob: "", contactNo: "" });
      }
    }
  }, [maritalStatusVal, appendFamilyMember, form]);


  const submit = form.handleSubmit(async (values) => {
    try {
      if (isCollege) {
        const collegePayload = {
          name: values.name.trim(),
          designation: values.academicDesignation || "Assistant Professor",
          facultyType: values.facultyType || "Teaching",
          departmentId: values.collegeDepartmentId ? Number(values.collegeDepartmentId) : null,
          phone: values.phone.trim(),
          email: values.email.trim().toLowerCase(),
          aadhar: values.aadhar || "",
          pan: values.pan || "",
          status: values.status,
          employmentType: values.collegeEmploymentType || "Permanent",
          joiningDate: values.dateOfJoining || new Date().toISOString().slice(0, 10),
          bankName: values.bankName?.trim() || null,
          accountNumber: values.accountNumber?.trim() || null,
          ifscCode: values.ifscCode?.trim() || null,
          bankAccountName: values.bankAccountName?.trim() || values.name.trim(),
        };

        const url = isEditing ? `/api/college/hr/faculty/${staffId}` : "/api/college/hr/faculty";
        const method = isEditing ? "PUT" : "POST";
        const res = await fetch(url, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(collegePayload),
        });

        if (!res.ok) {
          const errData = (await res.json().catch(() => null)) as any;
          throw new Error(errData?.error || `HTTP error ${res.status}`);
        }

        form.reset(defaultValues);
        queryClient.invalidateQueries({ queryKey: ["college-hr", "faculty-unified"] });
        queryClient.invalidateQueries({ queryKey: ["college-hr", "faculty"] });
        queryClient.invalidateQueries({ queryKey: ["staff"] });
        queryClient.invalidateQueries({ queryKey: ["dashboard"] });
        navigate({ to: "/hr/staff-list", search: { institution: "college" } as any });
        return;
      }

      const payload = {
        name: values.name,
        role: values.role,
        departmentId: values.departmentId,
        phone: values.phone,
        email: values.email,
        status: values.status,
        aadhar: values.aadhar,
        pan: values.pan,
        bankName: values.bankName,
        accountNumber: values.accountNumber,
        ifscCode: values.ifscCode,
        bankAccountName: values.bankAccountName?.trim() || values.name,
        isExecutive: !!values.isExecutive,
        effectiveDate: values.effectiveDate,
        employmentType: values.employmentType,
        permanentConfirmationDate: values.permanentConfirmationDate,
        employmentStartDate: values.employmentStartDate,
        employmentEndDate: values.employmentEndDate,
        hrProfile: {
          dateOfBirth: values.dateOfBirth,
          currentAddress: values.currentAddress,
          landmarkCurrentAddress: values.landmarkCurrentAddress,
          permanentAddress: values.permanentAddress,
          landmarkPermanentAddress: values.landmarkPermanentAddress,
          epfNumber: values.epfNumber,
          esiNumber: values.esiNumber,
          dateOfJoining: values.dateOfJoining,
          lastWorkingDate: values.lastWorkingDate,
          educationHistory: values.educationHistory,
          professionalHistory: values.professionalHistory,
          gender: values.gender,
          religion: values.religion,
          maritalStatus: values.maritalStatus,
          bloodGroup: values.bloodGroup || null,
          nominees: values.nominees,
          certifications: values.certifications,
          familyMembers: values.familyMembers,
          mncRegistrationNo: values.mncRegistrationNo,
          mncValidityUpto: values.mncValidityUpto,
          mmcRegistrationNo: values.mmcRegistrationNo,
          mmcValidityUpto: values.mmcValidityUpto,
          nationality: values.nationality
        }
      };

      const res = isEditing
        ? await client.hr.staff[":id"].$put({ param: { id: String(staffId) }, json: payload } as any)
        : await client.hr.staff.$post({ json: payload } as any);

      if (!res.ok) {
        const errData = (await res.json().catch(() => null)) as any;
        throw new Error(errData?.error || `HTTP error ${res.status}`);
      }

      const savedStaff = await res.json() as any;
      const newStaffId = savedStaff?.staffId || staffId;
      const newStaffVersion = savedStaff?.version;

      if (newStaffId && (values.supervisor1Id || values.supervisor2Id || isEditing)) {
        await (client.hr.staff[":id"].supervisors as any).$put({
          param: { id: String(newStaffId) },
          query: { version: newStaffVersion ? String(newStaffVersion) : undefined },
          json: {
            supervisor1Id: values.isExecutive && values.supervisor1Id ? Number(values.supervisor1Id) : null,
            supervisor2Id: values.isExecutive && values.supervisor2Id ? Number(values.supervisor2Id) : null
          }
        });
      }

      form.reset(defaultValues);
      queryClient.invalidateQueries({ queryKey: ["staff"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      navigate({ to: "/hr/staff-list" });
    } catch (err) {
      alert("Failed to save staff details: " + (err instanceof Error ? err.message : String(err)));
    }
  });

  if (!isLoading && !canAccessPage) {
    return (
      <ModuleLayout title="Unauthorized" description="Access Denied">
        <Card className="mx-auto mt-8 max-w-2xl border-destructive/20 bg-destructive/5">
          <CardContent className="pt-6 text-center">
            <p className="mb-4 text-muted-foreground text-destructive font-medium">
              You do not have permission to add or edit staff members. Only HR personnel or administrators can access this page.
            </p>
            <Button onClick={() => navigate({ to: "/hr/staff-list", search: { institution: isCollege ? "college" : "hospital" } as any })}>
              <ArrowLeft size={16} className="mr-2" /> Back to HR Management
            </Button>
          </CardContent>
        </Card>
      </ModuleLayout>
    );
  }

  if (isLoading) {
    return (
      <ModuleLayout title={isEditing ? "Edit Staff" : "Add Staff"} description="Loading form data...">
        <div className="flex min-h-[300px] items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
        </div>
      </ModuleLayout>
    );
  }

  const recordMissing = isEditing && (isCollege ? !existingCollegeFaculty : !existingStaff);

  if (recordMissing) {
    return (
      <ModuleLayout title="Edit Staff" description="Employee not found.">
        <Card className="mx-auto mt-8 max-w-2xl">
          <CardContent className="pt-6 text-center">
            <p className="mb-4 text-muted-foreground">The requested staff record could not be found.</p>
            <Button onClick={() => navigate({ to: "/hr/staff-list", search: { institution: isCollege ? "college" : "hospital" } as any })}>
              <ArrowLeft size={16} className="mr-2" /> Back to HR Management
            </Button>
          </CardContent>
        </Card>
      </ModuleLayout>
    );
  }

  return (
    <ModuleLayout
      title={isEditing ? "Edit Staff" : "Add Staff"}
      description={isEditing ? "Update the employee profile, reporting line, and statutory IDs." : "Create a complete HR staff record."}
      action={!isEditing && <HrTenantToggle />}
    >
      <form
        id="staff-form"
        onSubmit={submit}
        className="mx-auto max-w-6xl relative"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.target as HTMLElement).tagName !== "TEXTAREA") {
            e.preventDefault();
          }
        }}
      >
        {form.formState.isSubmitting && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-background/50 backdrop-blur-sm rounded-lg">
            <div className="flex flex-col items-center gap-2">
              <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
              <p className="text-sm font-medium">{isEditing ? "Saving Changes..." : "Adding Staff..."}</p>
            </div>
          </div>
        )}
        <fieldset disabled={form.formState.isSubmitting} className="space-y-5">
          <Card>
            <CardHeader className="border-b">
              <CardTitle className="flex items-center gap-2 text-base">
                <UserRound size={18} />
                Personal Information
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Full Name" {...form.register("name")} error={form.formState.errors.name?.message} />
                <Field label="Phone" {...form.register("phone")} error={form.formState.errors.phone?.message} />
                <Field label="Email" type="email" className="md:col-span-2" {...form.register("email")} error={form.formState.errors.email?.message} />
                <Field label="Nationality" {...form.register("nationality")} error={form.formState.errors.nationality?.message} />
                <Select label="Sex" {...form.register("gender")} options={["Male", "Female", "Others"]} error={form.formState.errors.gender?.message} />
                <Select label="Religion" {...form.register("religion")} options={["Hinduism", "Sanamahism", "Islam", "Christianity", "Sikhism", "Buddhism", "Jainism", "Others"]} error={form.formState.errors.religion?.message} />
                <Select label="Marital Status" {...form.register("maritalStatus")} options={["Single", "Married", "Divorced", "Widowed"]} error={form.formState.errors.maritalStatus?.message} />

                <div className="flex flex-col">
                  <Label>
                    Date of Birth <span className="text-destructive">*</span>
                  </Label>
                  <Controller
                    control={form.control}
                    name="dateOfBirth"
                    render={({ field }) => (
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button
                            variant="outline"
                            className={cn(
                              "w-full justify-start text-left font-normal bg-background px-3",
                              !field.value && "text-muted-foreground"
                            )}
                          >
                            <CalendarIcon className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
                            {safeFormatDate(field.value, "PPP") || <span>Pick date of birth</span>}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            mode="single"
                            captionLayout="dropdown"
                            disabled={[{ before: hundredYearsAgo }, { after: new Date() }]}
                            selected={safeParseDate(field.value)}
                            onSelect={(date) => field.onChange(date && isValid(date) ? format(date, "yyyy-MM-dd") : "")}
                          />
                        </PopoverContent>
                      </Popover>
                    )}
                  />
                  {form.formState.errors.dateOfBirth && (
                    <p className="text-xs text-destructive">{form.formState.errors.dateOfBirth.message}</p>
                  )}
                </div>

                <Select
                  label="Blood Group"
                  {...form.register("bloodGroup")}
                  options={["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-", "Unknown"]}
                  error={form.formState.errors.bloodGroup?.message}
                />

                <div className="md:col-span-2 grid gap-4 md:grid-cols-2 mt-2 bg-slate-50/50 dark:bg-slate-900/50 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
                  <Field label="Current Address" {...form.register("currentAddress")} error={form.formState.errors.currentAddress?.message} />
                  <Field label="Landmark (Current Address)" {...form.register("landmarkCurrentAddress")} error={form.formState.errors.landmarkCurrentAddress?.message} />
                  <Field label="Permanent Address" {...form.register("permanentAddress")} error={form.formState.errors.permanentAddress?.message} />
                  <Field label="Landmark (Permanent Address)" {...form.register("landmarkPermanentAddress")} error={form.formState.errors.landmarkPermanentAddress?.message} />
                  <div className="md:col-span-2 flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="same-address"
                      className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary cursor-pointer"
                      onChange={(e) => {
                        if (e.target.checked) {
                          form.setValue("permanentAddress", form.getValues("currentAddress") || "", { shouldValidate: true });
                          form.setValue("landmarkPermanentAddress", form.getValues("landmarkCurrentAddress") || "", { shouldValidate: true });
                        }
                      }}
                    />
                    <label htmlFor="same-address" className="text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                      Permanent Address is same as Current Address
                    </label>
                  </div>
                </div>

                <div className="md:col-span-2 mt-4">
                  <div className="flex items-center justify-between border-b pb-2 mb-4">
                    <h3 className="font-semibold">Education History</h3>
                    <Button type="button" variant="outline" onClick={() => appendEd({ qualification: "", institution: "", year: "", grade: "" })}>
                      <Plus size={16} className="mr-2" /> Add Education
                    </Button>
                  </div>
                  <div className="space-y-4">
                    {edFields.map((field, i) => (
                      <div key={field.id} className="grid grid-cols-1 md:grid-cols-[1fr_1fr_1fr_1fr_auto] gap-2 items-start">
                        <Field placeholder="Qualification (e.g. B.Tech)" {...form.register(`educationHistory.${i}.qualification`)} />
                        <Field placeholder="Institution" {...form.register(`educationHistory.${i}.institution`)} />
                        <Field placeholder="Year" {...form.register(`educationHistory.${i}.year`)} />
                        <Field placeholder="Grade/Score" {...form.register(`educationHistory.${i}.grade`)} />
                        <Button type="button" variant="ghost" size="icon" className="text-destructive mt-1 md:mt-0" onClick={() => removeEd(i)}>
                          <Trash2 size={16} />
                        </Button>
                      </div>
                    ))}
                    {edFields.length === 0 && <p className="text-sm text-muted-foreground">No education history added.</p>}
                  </div>
                </div>

                <div className="md:col-span-2 mt-4">
                  <div className="flex items-center justify-between border-b pb-2 mb-4">
                    <h3 className="font-semibold">Employment & Compensation History</h3>
                    <Button type="button" variant="outline" onClick={() => appendPro({ employer: "", designation: "", from: "", to: "", lastSalary: undefined as any, reasonForLeaving: "", responsibilities: "" })}>
                      <Plus size={16} className="mr-2" /> Add Experience
                    </Button>
                  </div>
                  <div className="space-y-4">
                    {proFields.map((field, i) => (
                      <div key={field.id} className="flex flex-col gap-3 p-4 border rounded-lg relative bg-muted/10">
                        <Button type="button" variant="ghost" size="icon" className="absolute top-2 right-2 text-destructive" onClick={() => removePro(i)}>
                          <Trash2 size={16} />
                        </Button>
                        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 mr-8 items-start">
                          <Field placeholder="Employer" {...form.register(`professionalHistory.${i}.employer`)} />
                          <Field placeholder="Designation" {...form.register(`professionalHistory.${i}.designation`)} />

                          <Controller
                            control={form.control}
                            name={`professionalHistory.${i}.from`}
                            render={({ field }) => (
                              <Popover>
                                <PopoverTrigger asChild>
                                  <Button variant="outline" className={cn("w-full justify-start text-left font-normal bg-background px-3 h-10", !field.value && "text-muted-foreground")}>
                                    <CalendarIcon className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
                                    {safeFormatDate(field.value, "MMM yyyy") || <span>From</span>}
                                  </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-auto p-0" align="start">
                                  <Calendar mode="single" captionLayout="dropdown" selected={safeParseDate(field.value)} onSelect={(date) => field.onChange(date && isValid(date) ? format(date, "yyyy-MM-dd") : "")} />
                                </PopoverContent>
                              </Popover>
                            )}
                          />

                          <Controller
                            control={form.control}
                            name={`professionalHistory.${i}.to`}
                            render={({ field }) => (
                              <Popover>
                                <PopoverTrigger asChild>
                                  <Button variant="outline" className={cn("w-full justify-start text-left font-normal bg-background px-3 h-10", !field.value && "text-muted-foreground")}>
                                    <CalendarIcon className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
                                    {safeFormatDate(field.value, "MMM yyyy") || <span>To</span>}
                                  </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-auto p-0" align="start">
                                  <Calendar mode="single" captionLayout="dropdown" selected={safeParseDate(field.value)} onSelect={(date) => field.onChange(date && isValid(date) ? format(date, "yyyy-MM-dd") : "")} />
                                </PopoverContent>
                              </Popover>
                            )}
                          />

                          <Controller
                            control={form.control}
                            name={`professionalHistory.${i}.lastSalary`}
                            render={({ field }) => (
                              <CurrencyFormat
                                customInput={Field as any}
                                placeholder="Last Salary"
                                thousandSeparator={true}
                                prefix="₹"
                                value={(field.value as number | string | undefined) ?? ""}
                                onValueChange={(values) => {
                                  field.onChange(values.floatValue);
                                }}
                              />
                            )}
                          />

                          <div className="md:col-span-5">
                            <Field placeholder="Reason for Leaving" {...form.register(`professionalHistory.${i}.reasonForLeaving`)} />
                          </div>
                          <div className="md:col-span-5">
                            <Field placeholder="Responsibilities" {...form.register(`professionalHistory.${i}.responsibilities`)} />
                          </div>
                        </div>
                      </div>
                    ))}
                    {proFields.length === 0 && <p className="text-sm text-muted-foreground">No employment & compensation history added.</p>}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b">
              <CardTitle className="flex items-center gap-2 text-base">
                <Users size={18} />
                Family Details
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between border-b pb-2 mb-4">
                <h3 className="font-semibold">Family Members</h3>
                <Button type="button" variant="outline" size="default" onClick={() => appendFamilyMember({ name: "", relationship: "", ageDob: "", contactNo: "" })}>
                  <Plus size={16} className="mr-1" /> Add Member
                </Button>
              </div>
              <div className="space-y-4">
                {familyMemberFields.map((field, i) => {
                  const rel = form.watch(`familyMembers.${i}.relationship`);
                  const isMandatory = rel === "Father" || rel === "Mother" || (rel === "Spouse" && maritalStatusVal === "Married");

                  return (
                    <div key={field.id} className="grid grid-cols-1 md:grid-cols-[2fr_2fr_1fr_1fr_auto] gap-4 items-baseline p-4 border rounded-lg bg-muted/10 relative ">
                      <Field label="Name" {...form.register(`familyMembers.${i}.name`)} error={form.formState.errors.familyMembers?.[i]?.name?.message} />
                      <Select disabled={isMandatory} label="Relationship" {...form.register(`familyMembers.${i}.relationship`)} options={["Spouse", "Father", "Mother", "Sister", "Brother", "Children", "Others"]} error={form.formState.errors.familyMembers?.[i]?.relationship?.message} />
                      <Field label="Age/DOB" {...form.register(`familyMembers.${i}.ageDob`)} error={form.formState.errors.familyMembers?.[i]?.ageDob?.message} />
                      <Field label="Contact No" {...form.register(`familyMembers.${i}.contactNo`)} error={form.formState.errors.familyMembers?.[i]?.contactNo?.message} />

                      {!isMandatory ? (
                        <Button type="button" variant="ghost" size="icon" className="text-destructive mb-1" onClick={() => removeFamilyMember(i)}>
                          <Trash2 size={16} />
                        </Button>
                      ) : (
                        <div className="w-9 h-9" />
                      )}
                    </div>
                  );
                })}
                {familyMemberFields.length === 0 && (
                  <p className="text-sm text-muted-foreground">No family members added.</p>
                )}
                {form.formState.errors.familyMembers && (
                  <p className="text-sm font-semibold text-destructive mt-2">{form.formState.errors.familyMembers.message}</p>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b">
              <CardTitle className="flex items-center justify-between text-base">
                <span className="flex items-center gap-2">
                  <Users size={18} />
                  Nominee Details
                </span>
                <Button type="button" variant="outline" size="default" onClick={() => appendNominee({ name: "", relationship: "", percentage: 100 })}>
                  <Plus size={16} className="mr-1" /> Add Nominee
                </Button>
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="space-y-4">
                {nomineeFields.map((field, i) => (
                  <div key={field.id} className="grid grid-cols-1 md:grid-cols-[2fr_2fr_1fr_auto] gap-4 items-end p-4 border rounded-lg bg-muted/10 relative">
                    <Field label="Nominee Name" {...form.register(`nominees.${i}.name`)} error={form.formState.errors.nominees?.[i]?.name?.message} />
                    <Select label="Relationship" {...form.register(`nominees.${i}.relationship`)} options={["Spouse", "Father", "Mother", "Sister", "Brother", "Children", "Others"]} error={form.formState.errors.nominees?.[i]?.relationship?.message} />
                    <Field label="Percentage (%)" type="number" {...form.register(`nominees.${i}.percentage`)} error={form.formState.errors.nominees?.[i]?.percentage?.message} />
                    <Button type="button" variant="ghost" size="icon" className="text-destructive mb-1" onClick={() => removeNominee(i)}>
                      <Trash2 size={16} />
                    </Button>
                  </div>
                ))}
                {nomineeFields.length === 0 && (
                  <p className="text-sm text-muted-foreground">No nominees added. Add one or more nominees if applicable.</p>
                )}
                {form.formState.errors.nominees && (
                  <p className="text-sm font-semibold text-destructive mt-2">{form.formState.errors.nominees.message}</p>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b">
              <CardTitle className="flex items-center justify-between text-base">
                <span className="flex items-center gap-2">
                  <BriefcaseBusiness size={18} />
                  Certifications
                </span>
                <Button type="button" variant="outline" size="default" onClick={() => appendCert({ name: "", issuingOrganization: "", validityPeriod: "", certificateNumber: "" })}>
                  <Plus size={16} className="mr-1" /> Add Certification
                </Button>
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="space-y-4">
                {certFields.map((field, i) => (
                  <div key={field.id} className="grid grid-cols-1 md:grid-cols-[2fr_2fr_1fr_1fr_auto] gap-4 items-end p-4 border rounded-lg bg-muted/10 relative">
                    <Field label="Certification Name" {...form.register(`certifications.${i}.name`)} error={form.formState.errors.certifications?.[i]?.name?.message} />
                    <Field label="Issuing Organization" {...form.register(`certifications.${i}.issuingOrganization`)} error={form.formState.errors.certifications?.[i]?.issuingOrganization?.message} />
                    <Field label="Validity Period" {...form.register(`certifications.${i}.validityPeriod`)} error={form.formState.errors.certifications?.[i]?.validityPeriod?.message} />
                    <Field label="Certificate Number" {...form.register(`certifications.${i}.certificateNumber`)} error={form.formState.errors.certifications?.[i]?.certificateNumber?.message} />
                    <Button type="button" variant="ghost" size="icon" className="text-destructive mb-1" onClick={() => removeCert(i)}>
                      <Trash2 size={16} />
                    </Button>
                  </div>
                ))}
                {certFields.length === 0 && (
                  <p className="text-sm text-muted-foreground">No certifications added. Add one or more certifications if applicable.</p>
                )}
                {form.formState.errors.certifications && (
                  <p className="text-sm font-semibold text-destructive mt-2">{form.formState.errors.certifications.message}</p>
                )}
              </div>
            </CardContent>
          </Card>

          {isCollege && (
            <Card>
              <CardHeader className="border-b">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Building2 size={18} className="text-teal-600 dark:text-teal-400" />
                  Academic Appointment &amp; Department
                </CardTitle>
                <CardDescription>
                  College academic designation, department affiliation, and employment terms
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-6">
                <div className="grid gap-4 md:grid-cols-3">
                  <Select
                    label="Academic Department"
                    {...form.register("collegeDepartmentId")}
                    options={collegeDeptOptions}
                    error={form.formState.errors.collegeDepartmentId?.message}
                  />
                  <Select
                    label="Academic Rank / Designation"
                    {...form.register("academicDesignation")}
                    options={academicDesignationOptions}
                    error={form.formState.errors.academicDesignation?.message}
                  />
                  <Select
                    label="Faculty Classification"
                    {...form.register("facultyType")}
                    options={[
                      ["Teaching", "Teaching Faculty"],
                      ["Non-Teaching", "Non-Teaching Staff"],
                      ["Administrative", "Administrative Staff"],
                    ]}
                    error={form.formState.errors.facultyType?.message}
                  />
                  <Select
                    label="Employment Nature"
                    {...form.register("collegeEmploymentType")}
                    options={[
                      ["Permanent", "Permanent"],
                      ["Contractual", "Contractual"],
                      ["Guest/Visiting", "Guest / Visiting Faculty"],
                    ]}
                    error={form.formState.errors.collegeEmploymentType?.message}
                  />
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="border-b">
              <CardTitle className="flex items-center gap-2 text-base">
                <BriefcaseBusiness size={18} />
                Employment Details
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-6">


              <div className="grid gap-4 md:grid-cols-2">
                <div className="flex flex-col">
                  <Label>Effective Date of Details</Label>
                  <Controller
                    control={form.control}
                    name="effectiveDate"
                    render={({ field }) => (
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button variant="outline" className={cn("w-full justify-start text-left font-normal bg-background px-3", !field.value && "text-muted-foreground")}>
                            <CalendarIcon className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
                            {safeFormatDate(field.value, "PPP") || <span>Pick a date</span>}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar mode="single" captionLayout="dropdown" selected={safeParseDate(field.value)} onSelect={(date) => field.onChange(date && isValid(date) ? format(date, "yyyy-MM-dd") : "")} />
                        </PopoverContent>
                      </Popover>
                    )}
                  />
                </div>
                <div className="flex flex-col ">
                  <Label>Date of Joining</Label>
                  <Controller
                    control={form.control}
                    name="dateOfJoining"
                    render={({ field }) => (
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button
                            variant="outline"
                            className={cn(
                              "w-full justify-start text-left font-normal bg-background px-3",
                              !field.value && "text-muted-foreground"
                            )}
                          >
                            <CalendarIcon className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
                            {safeFormatDate(field.value, "PPP") || <span>Pick a date</span>}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            mode="single"
                            captionLayout="dropdown"
                            selected={safeParseDate(field.value)}
                            onSelect={(date) => field.onChange(date && isValid(date) ? format(date, "yyyy-MM-dd") : "")}
                          />
                        </PopoverContent>
                      </Popover>
                    )}
                  />
                  {form.formState.errors.dateOfJoining && <p className="text-xs text-destructive">{form.formState.errors.dateOfJoining.message}</p>}
                </div>
                <Select label="Role" {...form.register("role")} options={activeRoles} error={form.formState.errors.role?.message} />
                <Select label="Department" {...form.register("departmentId")} options={deptOptions} error={form.formState.errors.departmentId?.message} />


                <div className="flex items-center gap-2 md:col-span-2 py-2">
                  <input
                    type="checkbox"
                    id="isExecutive"
                    className="rounded border-input text-primary focus:ring-ring h-4 w-4"
                    {...form.register("isExecutive")}
                  />
                  <Label htmlFor="isExecutive" className="text-sm font-medium cursor-pointer select-none">
                    Executive Level Staff (has direct supervisors)
                  </Label>
                </div>

                {isExecutiveVal && (
                  <>
                    <Select
                      label="Supervisor 1"
                      {...form.register("supervisor1Id")}
                      options={(staffQuery.data?.filter(s => s.active && s.staffId !== staffId) || []).map(s => [s.staffId.toString(), `${s.name} (${s.employeeCode})`])}
                      error={form.formState.errors.supervisor1Id?.message}
                    />
                    <Select
                      label="Supervisor 2"
                      {...form.register("supervisor2Id")}
                      options={(staffQuery.data?.filter(s => s.active && s.staffId !== staffId) || []).map(s => [s.staffId.toString(), `${s.name} (${s.employeeCode})`])}
                      error={form.formState.errors.supervisor2Id?.message}
                    />
                  </>
                )}

                <Select label="Employment Status" {...form.register("status")} options={["Active", "Terminated", "Long Leave", "Resigned"]} error={form.formState.errors.status?.message} />





                <Select label="Employment Type" {...form.register("employmentType")} options={["Permanent", "Contract", "Probation", "Intern"]} error={form.formState.errors.employmentType?.message} />

                {employmentTypeVal === "Permanent" ? (
                  <div className="flex flex-col">
                    <Label>Permanent Confirmation Date</Label>
                    <Controller
                      control={form.control}
                      name="permanentConfirmationDate"
                      render={({ field }) => (
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button variant="outline" className={cn("w-full justify-start text-left font-normal bg-background px-3", !field.value && "text-muted-foreground")}>
                              <CalendarIcon className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
                              {safeFormatDate(field.value, "PPP") || <span>Pick a date</span>}
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-0" align="start">
                            <Calendar mode="single" captionLayout="dropdown" selected={safeParseDate(field.value)} onSelect={(date) => field.onChange(date && isValid(date) ? format(date, "yyyy-MM-dd") : "")} />
                          </PopoverContent>
                        </Popover>
                      )}
                    />
                  </div>
                ) : (
                  <>
                    <div className="flex flex-col">
                      <Label>{employmentTypeVal} Start Date</Label>
                      <Controller
                        control={form.control}
                        name="employmentStartDate"
                        render={({ field }) => (
                          <Popover>
                            <PopoverTrigger asChild>
                              <Button variant="outline" className={cn("w-full justify-start text-left font-normal bg-background px-3", !field.value && "text-muted-foreground")}>
                                <CalendarIcon className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
                                {safeFormatDate(field.value, "PPP") || <span>Pick a date</span>}
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                              <Calendar mode="single"
                                startMonth={new Date(new Date().getFullYear() - 5, 0)}
                                endMonth={new Date(new Date().getFullYear() + 5, 11)}
                                captionLayout="dropdown" selected={safeParseDate(field.value)} onSelect={(date) => field.onChange(date && isValid(date) ? format(date, "yyyy-MM-dd") : "")} />
                            </PopoverContent>
                          </Popover>
                        )}
                      />
                    </div>
                    <div className="flex flex-col">
                      <Label>{employmentTypeVal} End Date</Label>
                      <Controller
                        control={form.control}
                        name="employmentEndDate"
                        render={({ field }) => (
                          <Popover>
                            <PopoverTrigger asChild>
                              <Button variant="outline" className={cn("w-full justify-start text-left font-normal bg-background px-3", !field.value && "text-muted-foreground")}>
                                <CalendarIcon className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
                                {safeFormatDate(field.value, "PPP") || <span>Pick a date</span>}
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                              <Calendar mode="single"
                                startMonth={new Date(new Date().getFullYear() - 5, 0)}
                                endMonth={new Date(new Date().getFullYear() + 5, 11)}
                                captionLayout="dropdown" selected={safeParseDate(field.value)} onSelect={(date) => field.onChange(date && isValid(date) ? format(date, "yyyy-MM-dd") : "")} />
                            </PopoverContent>
                          </Popover>
                        )}
                      />
                    </div>
                  </>
                )}

                <div className="flex flex-col">
                  <Label>Last Working Date</Label>
                  <Controller
                    control={form.control}
                    name="lastWorkingDate"
                    render={({ field }) => (
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button
                            variant="outline"
                            className={cn(
                              "w-full justify-start text-left font-normal bg-background px-3",
                              !field.value && "text-muted-foreground"
                            )}
                          >
                            <CalendarIcon className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
                            {safeFormatDate(field.value, "PPP") || <span>Pick a date</span>}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            mode="single"
                            captionLayout="dropdown"
                            selected={safeParseDate(field.value)}
                            onSelect={(date) => field.onChange(date && isValid(date) ? format(date, "yyyy-MM-dd") : "")}
                          />
                        </PopoverContent>
                      </Popover>
                    )}
                  />
                  {form.formState.errors.lastWorkingDate && <p className="text-xs text-destructive">{form.formState.errors.lastWorkingDate.message}</p>}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b">
              <CardTitle className="flex items-center gap-2 text-base">
                <IdCard size={18} />
                Compliance & Bank Details
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Aadhar Number" className="uppercase" {...form.register("aadhar")} error={form.formState.errors.aadhar?.message} />
                <Field label="PAN Number" className="uppercase" {...form.register("pan")} error={form.formState.errors.pan?.message} />
                <Field label="EPF Number" {...form.register("epfNumber")} error={form.formState.errors.epfNumber?.message} />
                <Field label="ESI Number" {...form.register("esiNumber")} error={form.formState.errors.esiNumber?.message} />

                <div className="md:col-span-2 mt-4 pt-4 border-t grid gap-4 md:grid-cols-2">
                  <h3 className="font-semibold md:col-span-2">Council Registrations</h3>
                  <Field label="MNC Registration No" {...form.register("mncRegistrationNo")} error={form.formState.errors.mncRegistrationNo?.message} />
                  <div className="flex flex-col">
                    <Label>MNC Validity Upto</Label>
                    <Controller
                      control={form.control}
                      name="mncValidityUpto"
                      render={({ field }) => (
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button
                              variant="outline"
                              className={cn(
                                "w-full justify-start text-left font-normal bg-background px-3",
                                !field.value && "text-muted-foreground"
                              )}
                            >
                              <CalendarIcon className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
                              {safeFormatDate(field.value, "PPP") || <span>Pick a date</span>}
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                              mode="single"
                              captionLayout="dropdown"
                              startMonth={new Date((new Date()).getFullYear() - 20, 0)}
                              endMonth={new Date((new Date()).getFullYear() + 20, 11)}
                              selected={safeParseDate(field.value)}
                              onSelect={(date) => field.onChange(date && isValid(date) ? format(date, "yyyy-MM-dd") : "")}
                            />
                          </PopoverContent>
                        </Popover>
                      )}
                    />
                    {form.formState.errors.mncValidityUpto && <p className="text-xs text-destructive">{form.formState.errors.mncValidityUpto.message}</p>}
                  </div>

                  <Field label="MMC Registration No" {...form.register("mmcRegistrationNo")} error={form.formState.errors.mmcRegistrationNo?.message} />
                  <div className="flex flex-col">
                    <Label>MMC Validity Upto</Label>
                    <Controller
                      control={form.control}
                      name="mmcValidityUpto"
                      render={({ field }) => (
                        <Popover>
                          <PopoverTrigger asChild>
                            <Button
                              variant="outline"
                              className={cn(
                                "w-full justify-start text-left font-normal bg-background px-3",
                                !field.value && "text-muted-foreground"
                              )}
                            >
                              <CalendarIcon className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
                              {safeFormatDate(field.value, "PPP") || <span>Pick a date</span>}
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                              mode="single"
                              captionLayout="dropdown"
                              startMonth={new Date((new Date()).getFullYear() - 20, 0)}
                              endMonth={new Date((new Date()).getFullYear() + 20, 11)}
                              selected={safeParseDate(field.value)}
                              onSelect={(date) => field.onChange(date && isValid(date) ? format(date, "yyyy-MM-dd") : "")}
                            />
                          </PopoverContent>
                        </Popover>
                      )}
                    />
                    {form.formState.errors.mmcValidityUpto && <p className="text-xs text-destructive">{form.formState.errors.mmcValidityUpto.message}</p>}
                  </div>
                </div>

                <div className="md:col-span-2 mt-4 pt-4 border-t grid gap-4 md:grid-cols-2">
                  <h3 className="font-semibold md:col-span-2">Bank Details</h3>
                  <Field
                    label="Name (in Bank Records)"
                    placeholder="Account holder name (defaults to employee name)"
                    {...form.register("bankAccountName")}
                    error={form.formState.errors.bankAccountName?.message}
                  />
                  <Select label="Bank Name" {...form.register("bankName")} options={activeBanks} error={form.formState.errors.bankName?.message} />
                  <Field label="Account Number" {...form.register("accountNumber")} error={form.formState.errors.accountNumber?.message} />
                  <Field label="IFSC Code" className="uppercase" {...form.register("ifscCode")} error={form.formState.errors.ifscCode?.message} />
                </div>
                <div className="md:col-span-2 rounded-lg border bg-muted/35 p-4 text-sm text-muted-foreground mt-4">
                  Aadhar, PAN, EPF, and ESI are stored against the active employee version and carried forward when HR edits create a new staff version.
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-end">
            <Button type="button" variant="outline" onClick={() => navigate({ to: "/hr/staff-list", search: { institution: isCollege ? "college" : "hospital" } as any })}>
              Cancel
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {isEditing ? <Save size={16} className="mr-2" /> : <Plus size={16} className="mr-2" />}
              {isEditing ? "Save Changes" : "Add Staff"}
            </Button>
          </div>
        </fieldset>
      </form>
    </ModuleLayout>
  );
}
