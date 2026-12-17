import { relations } from "drizzle-orm";
import {
  boolean,
  date,
  integer,
  jsonb,
  numeric,
  pgSchema,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { user } from "./schema.ts";

export const acrSchema = pgSchema("acr");

const timestamps = {
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

// ---------------------------------------------------------------------------
// 1. Appraisal Cycles (e.g. FY 2026-2027)
// ---------------------------------------------------------------------------
export const acrCycles = acrSchema.table("cycles", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(), // e.g. "FY-2026-27"
  title: text("title").notNull(), // e.g. "FY 2026–2027 Annual Confidential Report"
  entity: text("entity").notNull().default("ALL"), // "ALL" | "ACME Fertility & HealthCare Centre" | "Acme College of Nursing"
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  selfAppraisalDeadline: date("self_appraisal_deadline"),
  deptReviewDeadline: date("dept_review_deadline"),
  gmReviewDeadline: date("gm_review_deadline"),
  mdApprovalDeadline: date("md_approval_deadline"),
  status: text("status").notNull().default("active"), // "draft" | "active" | "closed"
  description: text("description"),
  createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
  ...timestamps,
});

// ---------------------------------------------------------------------------
// 2. Category-Wise & Department-Wise Weighted KPI Criteria
// ---------------------------------------------------------------------------
export const acrCriteria = acrSchema.table("criteria", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(), // e.g. "n1", "p1", "s1", "l1", "f1"
  staffCategory: text("staff_category").notNull(), // "NURSING" | "PURCHASE_STORE" | "SUPPORT_FLEET_MAINTENANCE" | "PARAMEDICAL_LAB" | "TEACHING_FACULTY" | "MEDICAL_OFFICERS" | "ADMIN_FRONT_OFFICE"
  departmentId: integer("department_id"), // Optional: when set, overrides category template for this department
  departmentName: text("department_name"),
  staffSource: text("staff_source"), // "hospital" | "acon" when scoped to a department
  section: text("section").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  weightage: integer("weightage").notNull().default(30),
  displayOrder: integer("display_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
  ...timestamps,
});

// ---------------------------------------------------------------------------
// 3. Entity-Level Officer Configuration (Executive / AGM / GM / MS-COO / MD)
// ---------------------------------------------------------------------------
export const acrSettings = acrSchema.table("settings", {
  id: serial("id").primaryKey(),
  entity: text("entity").notNull().unique(), // "ACME Fertility & HealthCare Centre" | "Acme College of Nursing"
  executiveStaffId: integer("executive_staff_id"),
  executiveUserId: text("executive_user_id").references(() => user.id, { onDelete: "set null" }),
  executiveName: text("executive_name").notNull().default("Management Executive (MGT)"),
  agmStaffId: integer("agm_staff_id"),
  agmUserId: text("agm_user_id").references(() => user.id, { onDelete: "set null" }),
  agmName: text("agm_name").notNull().default("Assistant General Manager (AGM)"),
  gmStaffId: integer("gm_staff_id"),
  gmUserId: text("gm_user_id").references(() => user.id, { onDelete: "set null" }),
  gmName: text("gm_name").notNull().default("Subhash (General Manager)"),
  msStaffId: integer("ms_staff_id"),
  msUserId: text("ms_user_id").references(() => user.id, { onDelete: "set null" }),
  msName: text("ms_name").notNull().default("MS / COO"),
  mdStaffId: integer("md_staff_id"),
  mdUserId: text("md_user_id").references(() => user.id, { onDelete: "set null" }),
  mdName: text("md_name").notNull().default("Managing Director"),
  deptWeightPct: integer("dept_weight_pct").notNull().default(40),
  nursingSuperWeightPct: integer("nursing_super_weight_pct").notNull().default(40),
  hrWeightPct: integer("hr_weight_pct").notNull().default(20),
  ...timestamps,
});

// ---------------------------------------------------------------------------
// 4. Staff ACR Dossiers
//    Clinical (dept.isClinical = true):
//      Staff -> Dept In-Charge -> Nursing Supervisors -> HR -> AGM -> GM -> MS/COO -> MD
//    Non-Clinical (dept.isClinical = false):
//      Staff -> Dept In-Charge -> Executive (MGT Dept) -> AGM -> GM -> MS/COO -> MD
// ---------------------------------------------------------------------------
export const acrReports = acrSchema.table(
  "reports",
  {
    id: serial("id").primaryKey(),
    acrNumber: text("acr_number").notNull().unique(), // e.g. "ACR-2026-0001" or "ACN-2026-0001"
    cycleId: integer("cycle_id")
      .notNull()
      .references(() => acrCycles.id, { onDelete: "cascade" }),
    entity: text("entity").notNull(), // "ACME Fertility & HealthCare Centre" | "Acme College of Nursing"
    staffSource: text("staff_source").notNull().default("hospital"), // "hospital" | "acon"
    staffId: integer("staff_id").notNull(),
    employeeCode: text("employee_code").notNull(),
    employeeName: text("employee_name").notNull(),
    designation: text("designation").notNull(),
    departmentId: integer("department_id"),
    departmentName: text("department_name").notNull(),
    staffCategory: text("staff_category").notNull(),
    workflowTrack: text("workflow_track").notNull().default("GENERAL"), // "CLINICAL" | "GENERAL"

    // Designated Approval Chain
    reportingStaffId: integer("reporting_staff_id"),
    reportingUserId: text("reporting_user_id"),
    reportingOfficerName: text("reporting_officer_name").notNull(),
    reportingTitle: text("reporting_title").notNull().default("Dept. In-Charge"),
    nursingSuperStaffId: integer("nursing_super_staff_id"),
    nursingSuperUserId: text("nursing_super_user_id"),
    nursingSuperOfficerName: text("nursing_super_officer_name").notNull().default("Nursing Supervisor"),
    executiveStaffId: integer("executive_staff_id"),
    executiveUserId: text("executive_user_id"),
    executiveOfficerName: text("executive_officer_name").notNull().default("Management Executive (MGT)"),
    agmStaffId: integer("agm_staff_id"),
    agmUserId: text("agm_user_id"),
    agmOfficerName: text("agm_officer_name").notNull().default("Assistant General Manager (AGM)"),
    reviewingStaffId: integer("reviewing_staff_id"),
    reviewingUserId: text("reviewing_user_id"),
    reviewingOfficerName: text("reviewing_officer_name").notNull().default("Subhash (General Manager)"),
    msStaffId: integer("ms_staff_id"),
    msUserId: text("ms_user_id"),
    msOfficerName: text("ms_officer_name").notNull().default("MS / COO"),
    acceptingStaffId: integer("accepting_staff_id"),
    acceptingUserId: text("accepting_user_id"),
    acceptingOfficerName: text("accepting_officer_name").notNull().default("Managing Director"),

    // Workflow State
    status: text("status").notNull().default("DRAFT"),

    // Auto-Synced Biometric & Leave Discipline (+ optional CBT score)
    totalWorkingDays: integer("total_working_days").notNull().default(0),
    daysPresent: integer("days_present").notNull().default(0),
    unapprovedAbsences: integer("unapproved_absences").notNull().default(0),
    lateMarksCount: integer("late_marks_count").notNull().default(0),
    approvedLeaveDays: numeric("approved_leave_days", { precision: 5, scale: 1 }).notNull().default("0"),
    cbtAvgScore: numeric("cbt_avg_score", { precision: 5, scale: 2 }),
    biometricSyncedAt: timestamp("biometric_synced_at"),

    // Part I: Employee Self-Appraisal & NABH Compliance
    keyAchievements: text("key_achievements").notNull().default(""),
    nabhTrainingAttended: text("nabh_training_attended").notNull().default(""),
    challengesFaced: text("challenges_faced").notNull().default(""),
    selfSubmittedAt: timestamp("self_submitted_at"),
    selfWeightedScore: numeric("self_weighted_score", { precision: 5, scale: 1 }).notNull().default("0"),

    // Part II: Dept. In-Charge Assessment (Reporting Officer)
    reportingWeightedScore: numeric("reporting_weighted_score", { precision: 5, scale: 1 }).notNull().default("0"),
    reportingRemarks: text("reporting_remarks").notNull().default(""),
    integrity: text("integrity").notNull().default("Beyond Doubt"), // Confidential: "Beyond Doubt" | "Satisfactory" | "Under Observation"
    reportingSubmittedAt: timestamp("reporting_submitted_at"),

    // Clinical Stage 3: Nursing Supervisors Review
    nursingSuperRemarks: text("nursing_super_remarks").notNull().default(""),
    nursingSuperDecision: text("nursing_super_decision").notNull().default("NA"),
    nursingSuperScore: numeric("nursing_super_score", { precision: 5, scale: 1 }),
    nursingSuperReviewedAt: timestamp("nursing_super_reviewed_at"),
    nursingSuperReviewedByUserId: text("nursing_super_reviewed_by_user_id"),

    // Clinical Stage 4: HR Verification Review
    hrRemarks: text("hr_remarks").notNull().default(""),
    hrBiometricVerified: boolean("hr_biometric_verified").notNull().default(true),
    hrKpiScores: jsonb("hr_kpi_scores")
      .$type<
        Array<{
          code: string;
          section: string;
          title: string;
          description: string;
          weightage: number;
          score: number | null;
          comment: string;
        }>
      >()
      .notNull()
      .default([]),
    hrWeightedScore: numeric("hr_weighted_score", { precision: 5, scale: 1 }),
    hrReviewedAt: timestamp("hr_reviewed_at"),
    hrReviewedByUserId: text("hr_reviewed_by_user_id"),

    // Non-Clinical Stage 3: Executive (MGT Dept) Review
    executiveRemarks: text("executive_remarks").notNull().default(""),
    executiveRecommendedGrade: text("executive_recommended_grade").notNull().default("GOOD"),
    executiveReviewedAt: timestamp("executive_reviewed_at"),
    executiveReviewedByUserId: text("executive_reviewed_by_user_id"),

    // Clinical Stage 5: AGM Review
    agmRemarks: text("agm_remarks").notNull().default(""),
    agmRecommendedGrade: text("agm_recommended_grade").notNull().default("NA"),
    agmReviewedAt: timestamp("agm_reviewed_at"),
    agmReviewedByUserId: text("agm_reviewed_by_user_id"),

    // Part III: GM Review (Calibration)
    gmRemarks: text("gm_remarks").notNull().default(""),
    gmAdjustedScore: numeric("gm_adjusted_score", { precision: 5, scale: 1 }),
    gmRecommendedGrade: text("gm_recommended_grade").notNull().default("NA"),
    recommendIncrement: boolean("recommend_increment").notNull().default(true),
    recommendPromotion: boolean("recommend_promotion").notNull().default(false),
    gmReviewedAt: timestamp("gm_reviewed_at"),
    gmReviewedByUserId: text("gm_reviewed_by_user_id"),

    // Clinical Stage 7: Medical Superintendent (MS) Review
    msRemarks: text("ms_remarks").notNull().default(""),
    msAdjustedScore: numeric("ms_adjusted_score", { precision: 5, scale: 1 }),
    msClinicalEndorsement: text("ms_clinical_endorsement").notNull().default("NA"),
    msRecommendedGrade: text("ms_recommended_grade").notNull().default("NA"),
    msReviewedAt: timestamp("ms_reviewed_at"),
    msReviewedByUserId: text("ms_reviewed_by_user_id"),

    // Part IV: Managing Director Countersignature (Accepting Authority)
    mdFinalRemarks: text("md_final_remarks").notNull().default(""),
    mdFinalGrade: text("md_final_grade").notNull().default("NA"),
    mdApprovedAt: timestamp("md_approved_at"),
    mdApprovedByUserId: text("md_approved_by_user_id"),
    isLocked: boolean("is_locked").notNull().default(false),
    payrollSynced: boolean("payroll_synced").notNull().default(false),

    ...timestamps,
  },
  (table) => [
    uniqueIndex("idx_acr_cycle_staff_unique").on(table.cycleId, table.staffSource, table.staffId),
  ]
);

// ---------------------------------------------------------------------------
// 5. Line-Item KPI Scores per Dossier
// ---------------------------------------------------------------------------
export const acrReportScores = acrSchema.table(
  "report_scores",
  {
    id: serial("id").primaryKey(),
    reportId: integer("report_id")
      .notNull()
      .references(() => acrReports.id, { onDelete: "cascade" }),
    criterionId: integer("criterion_id").references(() => acrCriteria.id, { onDelete: "set null" }),
    criterionCode: text("criterion_code").notNull(),
    criterionSection: text("criterion_section").notNull(),
    criterionTitle: text("criterion_title").notNull(),
    criterionDescription: text("criterion_description").notNull().default(""),
    weightage: integer("weightage").notNull(),
    selfScore: numeric("self_score", { precision: 4, scale: 1 }),
    reportingScore: numeric("reporting_score", { precision: 4, scale: 1 }),
    nursingSuperScore: numeric("nursing_super_score", { precision: 4, scale: 1 }),
    evaluatorComment: text("evaluator_comment").notNull().default(""),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("idx_acr_report_criterion_unique").on(table.reportId, table.criterionCode),
  ]
);

// ---------------------------------------------------------------------------
// 6. Staff Exempted from ACR Process (HR Override)
// ---------------------------------------------------------------------------
export const acrExemptions = acrSchema.table(
  "exemptions",
  {
    id: serial("id").primaryKey(),
    staffSource: text("staff_source").notNull().default("hospital"), // "hospital" | "acon"
    staffId: integer("staff_id").notNull(),
    employeeCode: text("employee_code").notNull(),
    employeeName: text("employee_name").notNull(),
    designation: text("designation").notNull().default(""),
    departmentName: text("department_name").notNull().default(""),
    entity: text("entity").notNull().default("ACME Fertility & HealthCare Centre"),
    reason: text("reason").notNull().default("Exempted from ACR process by HR"),
    active: boolean("active").notNull().default(true),
    exemptedByUserId: text("exempted_by_user_id").references(() => user.id, { onDelete: "set null" }),
    exemptedByName: text("exempted_by_name").notNull().default("HR Admin"),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("idx_acr_exemptions_staff_unique").on(table.staffSource, table.staffId),
  ]
);

// ---------------------------------------------------------------------------
// 7. Immutable Confidential Audit Trail
// ---------------------------------------------------------------------------
export const acrAuditLogs = acrSchema.table("audit_logs", {
  id: serial("id").primaryKey(),
  reportId: integer("report_id")
    .notNull()
    .references(() => acrReports.id, { onDelete: "cascade" }),
  actorUserId: text("actor_user_id"),
  actorStaffId: integer("actor_staff_id"),
  actorName: text("actor_name").notNull(),
  actorRole: text("actor_role").notNull(),
  action: text("action").notNull(),
  note: text("note").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Relations
// ---------------------------------------------------------------------------
export const acrCyclesRelations = relations(acrCycles, ({ many }) => ({
  reports: many(acrReports),
}));

export const acrReportsRelations = relations(acrReports, ({ one, many }) => ({
  cycle: one(acrCycles, {
    fields: [acrReports.cycleId],
    references: [acrCycles.id],
  }),
  scores: many(acrReportScores),
  auditLogs: many(acrAuditLogs),
}));

export const acrReportScoresRelations = relations(acrReportScores, ({ one }) => ({
  report: one(acrReports, {
    fields: [acrReportScores.reportId],
    references: [acrReports.id],
  }),
  criterion: one(acrCriteria, {
    fields: [acrReportScores.criterionId],
    references: [acrCriteria.id],
  }),
}));

export const acrAuditLogsRelations = relations(acrAuditLogs, ({ one }) => ({
  report: one(acrReports, {
    fields: [acrAuditLogs.reportId],
    references: [acrReports.id],
  }),
}));
