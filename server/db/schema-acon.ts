import { relations } from "drizzle-orm";
import {
  integer,
  text,
  timestamp,
  serial,
  numeric,
  boolean,
  pgSchema,
  date,
} from "drizzle-orm/pg-core";
import { user, bankAccounts, staff as hospitalStaff } from "./schema.ts";

export const aconSchema = pgSchema("acon");

const timestamps = {
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow().$onUpdate(() => new Date()),
};

// ---------------------------------------------------------------------------
// 1. Academic Departments Master
// ---------------------------------------------------------------------------
export const aconDepartments = aconSchema.table("departments", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(), // e.g. 'NUR-FND', 'OBG-NUR', 'CHN', 'MSN', 'PAED-NUR'
  name: text("name").notNull(),
  description: text("description"),
  headStaffId: integer("head_staff_id"),
  active: boolean("active").notNull().default(true),
  ...timestamps,
});

// ---------------------------------------------------------------------------
// 1b. Academic Designations Master
// ---------------------------------------------------------------------------
export const aconDesignations = aconSchema.table("designations", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  label: text("label").notNull(),
  facultyType: text("faculty_type").notNull().default("Teaching"), // 'Teaching' | 'Non-Teaching' | 'Administrative'
  active: boolean("active").notNull().default(true),
  ...timestamps,
});

// ---------------------------------------------------------------------------
// 2. Faculty & Staff Directory
// ---------------------------------------------------------------------------
export const aconStaff = aconSchema.table("staff", {
  id: serial("id").primaryKey(),
  staffId: integer("staff_id").notNull().unique(),
  employeeCode: text("employee_code").notNull().unique(), // e.g. 'ACON-EMP-001'
  userId: text("user_id").references(() => user.id),
  hospitalStaffId: integer("hospital_staff_id").references(() => hospitalStaff.staffId), // Dual-appointment cross-link

  name: text("name").notNull(),
  designation: text("designation").notNull(), // 'Principal', 'Vice Principal', 'Professor', 'Associate Professor', 'Assistant Professor', 'Tutor', 'Clinical Instructor', 'Librarian', 'Office Assistant'
  facultyType: text("faculty_type").notNull().default("Teaching"), // 'Teaching', 'Non-Teaching', 'Administrative'
  departmentId: integer("department_id").references(() => aconDepartments.id),

  // Regulatory & Council Credentials (INC & State Nursing Council)
  rnNumber: text("rn_number"),
  rmNumber: text("rm_number"),
  nursingCouncilState: text("nursing_council_state"),
  highestQualification: text("highest_qualification"), // e.g. 'M.Sc. Nursing (Obstetrics & Gynaecology)'
  incTeacherCode: text("inc_teacher_code"),
  teachingExperienceYears: numeric("teaching_experience_years", { precision: 4, scale: 1 }).default("0"),

  // KYC & Contact
  phone: text("phone").notNull(),
  email: text("email").notNull(),
  aadhar: text("aadhar").default(""),
  pan: text("pan").default(""),
  photoUrl: text("photo_url"),

  // Employment Lifecycle
  status: text("status").notNull().default("Active"), // 'Active', 'On Probation', 'Resigned', 'Retired'
  employmentType: text("employment_type").notNull().default("Permanent"), // 'Permanent', 'Contractual', 'Guest/Visiting'
  joiningDate: date("joining_date").notNull(),
  confirmationDate: date("confirmation_date"),
  resignationDate: date("resignation_date"),

  // Remuneration Structure
  salary: numeric("salary", { precision: 12, scale: 2 }).notNull().default("0"),
  basicSalary: numeric("basic_salary", { precision: 12, scale: 2 }).notNull().default("0"),
  hra: numeric("hra", { precision: 12, scale: 2 }).notNull().default("0"),
  conveyance: numeric("conveyance", { precision: 12, scale: 2 }).notNull().default("0"),
  academicAllowance: numeric("academic_allowance", { precision: 12, scale: 2 }).notNull().default("0"),
  epfDeduct: boolean("epf_deduct").notNull().default(true),
  esiDeduct: boolean("esi_deduct").notNull().default(true),
  tdsPercent: numeric("tds_percent", { precision: 5, scale: 2 }).default("0"),

  // Banking
  bankName: text("bank_name"),
  accountNumber: text("account_number"),
  ifscCode: text("ifsc_code"),
  bankAccountName: text("bank_account_name"),

  active: boolean("active").notNull().default(true),
  ...timestamps,
});

// ---------------------------------------------------------------------------
// 3. Faculty Duty & Academic Rosters
// ---------------------------------------------------------------------------
export const aconRosters = aconSchema.table("rosters", {
  id: serial("id").primaryKey(),
  staffId: integer("staff_id").notNull().references(() => aconStaff.staffId),
  date: date("date").notNull(),
  dutyType: text("duty_type").notNull(), // 'Theory Lecture', 'Skill Lab', 'Hospital Clinical Ward', 'Exam Invigilation', 'Weekly Off'
  subjectId: integer("subject_id"),
  batchId: integer("batch_id"),
  hospitalWard: text("hospital_ward"), // Clinical posting ward: e.g. 'NICU', 'ICU', 'Post-Op Ward'
  startTime: text("start_time").notNull(), // e.g. '09:00'
  endTime: text("end_time").notNull(),     // e.g. '13:00'
  roomOrLab: text("room_or_lab"),          // e.g. 'Lecture Hall 2', 'Foundation Lab'
  notes: text("notes"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// 4. College Leave Management
// ---------------------------------------------------------------------------
export const aconLeaveRequests = aconSchema.table("leave_requests", {
  id: serial("id").primaryKey(),
  requestNo: text("request_no").notNull().unique(), // e.g. 'LV-ACON-YYYY-XXXX'
  staffId: integer("staff_id").notNull().references(() => aconStaff.staffId),
  leaveType: text("leave_type").notNull(), // 'Casual', 'Medical', 'Summer Vacation', 'Winter Vacation', 'Study Leave', 'Exam Duty Leave'
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  isHalfDay: boolean("is_half_day").notNull().default(false),
  reason: text("reason").notNull(),
  substituteStaffId: integer("substitute_staff_id").references(() => aconStaff.staffId),

  status: text("status").notNull().default("Pending"), // 'Pending', 'HOD Approved', 'Principal Approved', 'Rejected', 'Cancelled'
  hodReviewedAt: timestamp("hod_reviewed_at"),
  principalReviewedAt: timestamp("principal_reviewed_at"),
  reviewerNote: text("reviewer_note"),
  reviewedById: text("reviewed_by_id").references(() => user.id),

  ...timestamps,
});

// ---------------------------------------------------------------------------
// 5. College Payroll & Payslips
// ---------------------------------------------------------------------------
export const aconPayslips = aconSchema.table("payslips", {
  id: serial("id").primaryKey(),
  payslipNo: text("payslip_no").notNull().unique(), // 'PAY-ACON-YYYY-XXXX'
  staffId: integer("staff_id").notNull().references(() => aconStaff.staffId),
  month: text("month").notNull(), // 'YYYY-MM'

  // Earnings
  basicSalary: numeric("basic_salary", { precision: 12, scale: 2 }).notNull().default("0"),
  hra: numeric("hra", { precision: 12, scale: 2 }).notNull().default("0"),
  conveyance: numeric("conveyance", { precision: 12, scale: 2 }).notNull().default("0"),
  academicAllowance: numeric("academic_allowance", { precision: 12, scale: 2 }).notNull().default("0"),
  examDutyHonorarium: numeric("exam_duty_honorarium", { precision: 12, scale: 2 }).notNull().default("0"),
  specialAllowance: numeric("special_allowance", { precision: 12, scale: 2 }).notNull().default("0"),

  // Deductions
  epf: numeric("epf", { precision: 12, scale: 2 }).notNull().default("0"),
  esi: numeric("esi", { precision: 12, scale: 2 }).notNull().default("0"),
  professionalTax: numeric("professional_tax", { precision: 12, scale: 2 }).notNull().default("0"),
  tds: numeric("tds", { precision: 12, scale: 2 }).notNull().default("0"),
  leaveDeductions: numeric("leave_deductions", { precision: 12, scale: 2 }).notNull().default("0"),
  otherDeductions: numeric("other_deductions", { precision: 12, scale: 2 }).notNull().default("0"),

  netSalary: numeric("net_salary", { precision: 12, scale: 2 }).notNull().default("0"),
  status: text("status").notNull().default("Draft"), // 'Draft', 'Approved by Principal', 'Approved by Management', 'Paid'
  paymentMode: text("payment_mode").default("Bank Transfer"),
  disbursedFromBankAccountId: integer("disbursed_from_bank_account_id").references(() => bankAccounts.id),
  chequeNumber: text("cheque_number"),
  chequeDate: text("cheque_date"),

  ...timestamps,
});

// ---------------------------------------------------------------------------
// 6. Hybrid Biometric Attendance
// ---------------------------------------------------------------------------
export const aconAttendance = aconSchema.table("attendance", {
  id: serial("id").primaryKey(),
  staffId: integer("staff_id").notNull().references(() => aconStaff.staffId),
  date: date("date").notNull(),
  checkIn: text("check_in"),
  checkOut: text("check_out"),
  status: text("status").notNull().default("Present"), // 'Present', 'Absent', 'Half Day', 'On Field Duty', 'On Leave'
  source: text("source").notNull().default("Biometric"), // 'Biometric', 'Manual Reconciliation', 'Academic Duty'
  reconciliationNotes: text("reconciliation_notes"),
  reconciledById: text("reconciled_by_id").references(() => user.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Relations
// ---------------------------------------------------------------------------
export const aconDepartmentsRelations = relations(aconDepartments, ({ many }) => ({
  staff: many(aconStaff),
}));

export const aconStaffRelations = relations(aconStaff, ({ one, many }) => ({
  department: one(aconDepartments, {
    fields: [aconStaff.departmentId],
    references: [aconDepartments.id],
  }),
  user: one(user, {
    fields: [aconStaff.userId],
    references: [user.id],
  }),
  rosters: many(aconRosters),
  leaveRequests: many(aconLeaveRequests),
  payslips: many(aconPayslips),
  attendance: many(aconAttendance),
}));

export const aconRostersRelations = relations(aconRosters, ({ one }) => ({
  staff: one(aconStaff, {
    fields: [aconRosters.staffId],
    references: [aconStaff.staffId],
  }),
}));

export const aconLeaveRequestsRelations = relations(aconLeaveRequests, ({ one }) => ({
  staff: one(aconStaff, {
    fields: [aconLeaveRequests.staffId],
    references: [aconStaff.staffId],
  }),
  substitute: one(aconStaff, {
    fields: [aconLeaveRequests.substituteStaffId],
    references: [aconStaff.staffId],
  }),
}));

export const aconPayslipsRelations = relations(aconPayslips, ({ one }) => ({
  staff: one(aconStaff, {
    fields: [aconPayslips.staffId],
    references: [aconStaff.staffId],
  }),
  bankAccount: one(bankAccounts, {
    fields: [aconPayslips.disbursedFromBankAccountId],
    references: [bankAccounts.id],
  }),
}));

export const aconAttendanceRelations = relations(aconAttendance, ({ one }) => ({
  staff: one(aconStaff, {
    fields: [aconAttendance.staffId],
    references: [aconStaff.staffId],
  }),
}));
