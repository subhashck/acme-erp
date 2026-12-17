import { pathToFileURL } from "node:url";
import { pool } from "./client.ts";

export const DEFAULT_ACR_CRITERIA = [
  // 1. NURSING (from Google Site spec)
  {
    code: "n1",
    staffCategory: "NURSING",
    section: "Clinical & Patient Safety",
    title: "IVF & OT Protocol Adherence & Patient Care",
    description: "Accuracy in medication administration, pre/post-op care, and patient empathy.",
    weightage: 40,
    displayOrder: 1,
  },
  {
    code: "n2",
    staffCategory: "NURSING",
    section: "NABH & Infection Control",
    title: "NABH Documentation & Bio-Medical Waste SOPs",
    description: "Timely nursing notes, sterilization logs, and zero needle-stick/protocol breaches.",
    weightage: 30,
    displayOrder: 2,
  },
  {
    code: "n3",
    staffCategory: "NURSING",
    section: "Attendance & Teamwork",
    title: "Shift Punctuality & Duty Handover Discipline",
    description: "Timely leave application, zero unapproved absences, and cross-shift coordination.",
    weightage: 30,
    displayOrder: 3,
  },

  // 2. PURCHASE_STORE (from Google Site spec)
  {
    code: "p1",
    staffCategory: "PURCHASE_STORE",
    section: "Inventory & Cold-Chain Control",
    title: "Zero Stock-Out of Critical IVF & Lab Consumables",
    description: "Maintaining PAR levels, batch/expiry tracking, and cold-chain log integrity.",
    weightage: 45,
    displayOrder: 1,
  },
  {
    code: "p2",
    staffCategory: "PURCHASE_STORE",
    section: "Vendor & Audit Compliance",
    title: "GRN Turnaround & Purchase Order Accuracy",
    description: "Timely vendor reconciliation, competitive quotations, and NABH store audit readiness.",
    weightage: 30,
    displayOrder: 2,
  },
  {
    code: "p3",
    staffCategory: "PURCHASE_STORE",
    section: "Discipline & Coordination",
    title: "Inter-Departmental Requisition Responsiveness",
    description: "Prompt issuance to OT/Lab/Nursing and adherence to leave/attendance norms.",
    weightage: 25,
    displayOrder: 3,
  },

  // 3. SUPPORT_FLEET_MAINTENANCE (from Google Site spec)
  {
    code: "s1",
    staffCategory: "SUPPORT_FLEET_MAINTENANCE",
    section: "Operational Execution & Upkeep",
    title: "Preventive Maintenance, Fleet Readiness & Hygiene",
    description: "Daily generator/HVAC checks, ambulance/vehicle readiness, and sterile housekeeping.",
    weightage: 45,
    displayOrder: 1,
  },
  {
    code: "s2",
    staffCategory: "SUPPORT_FLEET_MAINTENANCE",
    section: "Safety & NABH Facility Standards",
    title: "Fire Safety, Oxygen Manifold & Facility Logs",
    description: "Accurate daily safety checklists and rapid response to breakdown calls.",
    weightage: 25,
    displayOrder: 2,
  },
  {
    code: "s3",
    staffCategory: "SUPPORT_FLEET_MAINTENANCE",
    section: "Discipline & Conduct",
    title: "Punctuality, Uniform & Duty Compliance",
    description: "Adherence to shift rosters, polite conduct with patients, and timely leave approvals.",
    weightage: 30,
    displayOrder: 3,
  },

  // 4. PARAMEDICAL_LAB (from Google Site spec)
  {
    code: "l1",
    staffCategory: "PARAMEDICAL_LAB",
    section: "Technical & Diagnostic Accuracy",
    title: "Sample TAT & Zero-Error Andrology/Pathology Reporting",
    description: "Strict adherence to turnaround times and double-verification of critical values.",
    weightage: 45,
    displayOrder: 1,
  },
  {
    code: "l2",
    staffCategory: "PARAMEDICAL_LAB",
    section: "NABH Quality Control",
    title: "Daily IQC/EQAS & Equipment Calibration Logs",
    description: "Consistent internal quality control documentation and reagent lot validation.",
    weightage: 30,
    displayOrder: 2,
  },
  {
    code: "l3",
    staffCategory: "PARAMEDICAL_LAB",
    section: "Discipline & Teamwork",
    title: "Shift Readiness & Leave/Attendance Discipline",
    description: "Proactive leave planning and smooth coordination with clinicians.",
    weightage: 25,
    displayOrder: 3,
  },

  // 5. TEACHING_FACULTY (from Google Site spec - Acme College of Nursing)
  {
    code: "f1",
    staffCategory: "TEACHING_FACULTY",
    section: "Academic & Clinical Teaching",
    title: "INC Curriculum Delivery & Clinical Posting Supervision",
    description: "Lesson plan completion, student mentorship, and practical lab demonstrations.",
    weightage: 45,
    displayOrder: 1,
  },
  {
    code: "f2",
    staffCategory: "TEACHING_FACULTY",
    section: "Institutional & Exam Compliance",
    title: "Internal Assessment Records & NAAC/INC Documentation",
    description: "Timely submission of attendance registers, evaluation sheets, and workshop participation.",
    weightage: 30,
    displayOrder: 2,
  },
  {
    code: "f3",
    staffCategory: "TEACHING_FACULTY",
    section: "Discipline & Conduct",
    title: "Punctuality & Academic Governance",
    description: "Adherence to college timings, prior leave approval, and committee participation.",
    weightage: 25,
    displayOrder: 3,
  },

  // 6. MEDICAL_OFFICERS (Hospital Doctors / RMOs)
  {
    code: "m1",
    staffCategory: "MEDICAL_OFFICERS",
    section: "Clinical Judgment & Patient Safety",
    title: "Diagnostic Triage, STG Adherence & Antibiotic Stewardship",
    description: "Rapid bedside clinical judgment, emergency stabilization, and standard treatment compliance.",
    weightage: 40,
    displayOrder: 1,
  },
  {
    code: "m2",
    staffCategory: "MEDICAL_OFFICERS",
    section: "NABH Records & Counseling",
    title: "SOAP Notes, Discharge TAT & Attendant Counseling",
    description: "Complete daily clinical documentation, informed consent diligence, and ethical communication.",
    weightage: 30,
    displayOrder: 2,
  },
  {
    code: "m3",
    staffCategory: "MEDICAL_OFFICERS",
    section: "Clinical Governance & Attendance",
    title: "Clinical Audits, Shift Discipline & Team Escalation",
    description: "Participation in M&M/clinical audits, shift punctuality, and specialist coordination.",
    weightage: 30,
    displayOrder: 3,
  },

  // 7. ADMIN_FRONT_OFFICE (Front-Desk, Billing, Accounts & HR)
  {
    code: "a1",
    staffCategory: "ADMIN_FRONT_OFFICE",
    section: "Billing & Operational Accuracy",
    title: "Zero-Error HMIS Billing, Cash Reconciliation & Records",
    description: "Accurate OPD/IPD billing, TPA/cashless processing, and daily closing integrity.",
    weightage: 45,
    displayOrder: 1,
  },
  {
    code: "a2",
    staffCategory: "ADMIN_FRONT_OFFICE",
    section: "Patient Experience & NABH Rights",
    title: "Patient Hospitality, Grievance Handling & Coordination",
    description: "Courteous patient guidance, rapid dispute resolution, and cross-departmental coordination.",
    weightage: 30,
    displayOrder: 2,
  },
  {
    code: "a3",
    staffCategory: "ADMIN_FRONT_OFFICE",
    section: "Discipline & Statutory Compliance",
    title: "Shift Punctuality & Confidential Record Governance",
    description: "Adherence to duty rosters, leave norms, and patient data confidentiality.",
    weightage: 25,
    displayOrder: 3,
  },
];

export async function setupAcrDb(): Promise<void> {
  const ddl = `
    CREATE SCHEMA IF NOT EXISTS "acr";

    CREATE SEQUENCE IF NOT EXISTS acr.acr_hospital_seq START 1;
    CREATE SEQUENCE IF NOT EXISTS acr.acr_acon_seq START 1;

    CREATE TABLE IF NOT EXISTS "acr"."cycles" (
      "id" SERIAL PRIMARY KEY,
      "code" TEXT NOT NULL UNIQUE,
      "title" TEXT NOT NULL,
      "entity" TEXT NOT NULL DEFAULT 'ALL',
      "start_date" DATE NOT NULL,
      "end_date" DATE NOT NULL,
      "self_appraisal_deadline" DATE,
      "dept_review_deadline" DATE,
      "gm_review_deadline" DATE,
      "md_approval_deadline" DATE,
      "status" TEXT NOT NULL DEFAULT 'active',
      "description" TEXT,
      "created_by_id" TEXT REFERENCES "public"."user"("id") ON DELETE SET NULL,
      "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
      "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS "acr"."criteria" (
      "id" SERIAL PRIMARY KEY,
      "code" TEXT NOT NULL UNIQUE,
      "staff_category" TEXT NOT NULL,
      "department_id" INTEGER,
      "department_name" TEXT,
      "staff_source" TEXT,
      "section" TEXT NOT NULL,
      "title" TEXT NOT NULL,
      "description" TEXT NOT NULL DEFAULT '',
      "weightage" INTEGER NOT NULL DEFAULT 30,
      "display_order" INTEGER NOT NULL DEFAULT 0,
      "active" BOOLEAN NOT NULL DEFAULT true,
      "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
      "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
    );
    ALTER TABLE "acr"."criteria"
      ADD COLUMN IF NOT EXISTS "department_id" INTEGER,
      ADD COLUMN IF NOT EXISTS "department_name" TEXT,
      ADD COLUMN IF NOT EXISTS "staff_source" TEXT;
    CREATE INDEX IF NOT EXISTS "idx_acr_criteria_category" ON "acr"."criteria" ("staff_category");
    CREATE INDEX IF NOT EXISTS "idx_acr_criteria_dept" ON "acr"."criteria" ("staff_source", "department_id");

    CREATE TABLE IF NOT EXISTS "acr"."settings" (
      "id" SERIAL PRIMARY KEY,
      "entity" TEXT NOT NULL UNIQUE,
      "executive_staff_id" INTEGER,
      "executive_user_id" TEXT REFERENCES "public"."user"("id") ON DELETE SET NULL,
      "executive_name" TEXT NOT NULL DEFAULT 'Management Executive (MGT)',
      "agm_staff_id" INTEGER,
      "agm_user_id" TEXT REFERENCES "public"."user"("id") ON DELETE SET NULL,
      "agm_name" TEXT NOT NULL DEFAULT 'Assistant General Manager (AGM)',
      "gm_staff_id" INTEGER,
      "gm_user_id" TEXT REFERENCES "public"."user"("id") ON DELETE SET NULL,
      "gm_name" TEXT NOT NULL DEFAULT 'Subhash (General Manager)',
      "ms_staff_id" INTEGER,
      "ms_user_id" TEXT REFERENCES "public"."user"("id") ON DELETE SET NULL,
      "ms_name" TEXT NOT NULL DEFAULT 'MS / COO',
      "md_staff_id" INTEGER,
      "md_user_id" TEXT REFERENCES "public"."user"("id") ON DELETE SET NULL,
      "md_name" TEXT NOT NULL DEFAULT 'Managing Director',
      "dept_weight_pct" INTEGER NOT NULL DEFAULT 40,
      "nursing_super_weight_pct" INTEGER NOT NULL DEFAULT 40,
      "hr_weight_pct" INTEGER NOT NULL DEFAULT 20,
      "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
      "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
    );

    ALTER TABLE "acr"."settings"
      ADD COLUMN IF NOT EXISTS "executive_staff_id" INTEGER,
      ADD COLUMN IF NOT EXISTS "executive_user_id" TEXT REFERENCES "public"."user"("id") ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS "executive_name" TEXT NOT NULL DEFAULT 'Management Executive (MGT)',
      ADD COLUMN IF NOT EXISTS "agm_staff_id" INTEGER,
      ADD COLUMN IF NOT EXISTS "agm_user_id" TEXT REFERENCES "public"."user"("id") ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS "agm_name" TEXT NOT NULL DEFAULT 'Assistant General Manager (AGM)',
      ADD COLUMN IF NOT EXISTS "ms_staff_id" INTEGER,
      ADD COLUMN IF NOT EXISTS "ms_user_id" TEXT REFERENCES "public"."user"("id") ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS "ms_name" TEXT NOT NULL DEFAULT 'MS / COO',
      ADD COLUMN IF NOT EXISTS "dept_weight_pct" INTEGER NOT NULL DEFAULT 40,
      ADD COLUMN IF NOT EXISTS "nursing_super_weight_pct" INTEGER NOT NULL DEFAULT 40,
      ADD COLUMN IF NOT EXISTS "hr_weight_pct" INTEGER NOT NULL DEFAULT 20;

    CREATE TABLE IF NOT EXISTS "acr"."reports" (
      "id" SERIAL PRIMARY KEY,
      "acr_number" TEXT NOT NULL UNIQUE,
      "cycle_id" INTEGER NOT NULL REFERENCES "acr"."cycles"("id") ON DELETE CASCADE,
      "entity" TEXT NOT NULL,
      "staff_source" TEXT NOT NULL DEFAULT 'hospital',
      "staff_id" INTEGER NOT NULL,
      "employee_code" TEXT NOT NULL,
      "employee_name" TEXT NOT NULL,
      "designation" TEXT NOT NULL,
      "department_id" INTEGER,
      "department_name" TEXT NOT NULL,
      "staff_category" TEXT NOT NULL,
      "workflow_track" TEXT NOT NULL DEFAULT 'GENERAL',

      "reporting_staff_id" INTEGER,
      "reporting_user_id" TEXT,
      "reporting_officer_name" TEXT NOT NULL,
      "reporting_title" TEXT NOT NULL DEFAULT 'Dept. In-Charge',
      "nursing_super_staff_id" INTEGER,
      "nursing_super_user_id" TEXT,
      "nursing_super_officer_name" TEXT NOT NULL DEFAULT 'Nursing Supervisor',
      "executive_staff_id" INTEGER,
      "executive_user_id" TEXT,
      "executive_officer_name" TEXT NOT NULL DEFAULT 'Management Executive (MGT)',
      "agm_staff_id" INTEGER,
      "agm_user_id" TEXT,
      "agm_officer_name" TEXT NOT NULL DEFAULT 'Assistant General Manager (AGM)',
      "reviewing_staff_id" INTEGER,
      "reviewing_user_id" TEXT,
      "reviewing_officer_name" TEXT NOT NULL DEFAULT 'Subhash (General Manager)',
      "ms_staff_id" INTEGER,
      "ms_user_id" TEXT,
      "ms_officer_name" TEXT NOT NULL DEFAULT 'MS / COO',
      "accepting_staff_id" INTEGER,
      "accepting_user_id" TEXT,
      "accepting_officer_name" TEXT NOT NULL DEFAULT 'Managing Director',

      "status" TEXT NOT NULL DEFAULT 'DRAFT',

      "total_working_days" INTEGER NOT NULL DEFAULT 0,
      "days_present" INTEGER NOT NULL DEFAULT 0,
      "unapproved_absences" INTEGER NOT NULL DEFAULT 0,
      "late_marks_count" INTEGER NOT NULL DEFAULT 0,
      "approved_leave_days" NUMERIC(5, 1) NOT NULL DEFAULT 0,
      "cbt_avg_score" NUMERIC(5, 2),
      "biometric_synced_at" TIMESTAMP,

      "key_achievements" TEXT NOT NULL DEFAULT '',
      "nabh_training_attended" TEXT NOT NULL DEFAULT '',
      "challenges_faced" TEXT NOT NULL DEFAULT '',
      "self_submitted_at" TIMESTAMP,
      "self_weighted_score" NUMERIC(5, 1) NOT NULL DEFAULT 0,

      "reporting_weighted_score" NUMERIC(5, 1) NOT NULL DEFAULT 0,
      "reporting_remarks" TEXT NOT NULL DEFAULT '',
      "integrity" TEXT NOT NULL DEFAULT 'Beyond Doubt',
      "reporting_submitted_at" TIMESTAMP,

      "nursing_super_remarks" TEXT NOT NULL DEFAULT '',
      "nursing_super_decision" TEXT NOT NULL DEFAULT 'NA',
      "nursing_super_score" NUMERIC(5, 1),
      "nursing_super_reviewed_at" TIMESTAMP,
      "nursing_super_reviewed_by_user_id" TEXT,

      "hr_remarks" TEXT NOT NULL DEFAULT '',
      "hr_biometric_verified" BOOLEAN NOT NULL DEFAULT true,
      "hr_kpi_scores" JSONB NOT NULL DEFAULT '[]'::jsonb,
      "hr_weighted_score" NUMERIC(5, 1),
      "hr_reviewed_at" TIMESTAMP,
      "hr_reviewed_by_user_id" TEXT,

      "executive_remarks" TEXT NOT NULL DEFAULT '',
      "executive_recommended_grade" TEXT NOT NULL DEFAULT 'GOOD',
      "executive_reviewed_at" TIMESTAMP,
      "executive_reviewed_by_user_id" TEXT,

      "agm_remarks" TEXT NOT NULL DEFAULT '',
      "agm_recommended_grade" TEXT NOT NULL DEFAULT 'NA',
      "agm_reviewed_at" TIMESTAMP,
      "agm_reviewed_by_user_id" TEXT,

      "gm_remarks" TEXT NOT NULL DEFAULT '',
      "gm_adjusted_score" NUMERIC(5, 1),
      "gm_recommended_grade" TEXT NOT NULL DEFAULT 'NA',
      "recommend_increment" BOOLEAN NOT NULL DEFAULT true,
      "recommend_promotion" BOOLEAN NOT NULL DEFAULT false,
      "gm_reviewed_at" TIMESTAMP,
      "gm_reviewed_by_user_id" TEXT,

      "ms_remarks" TEXT NOT NULL DEFAULT '',
      "ms_adjusted_score" NUMERIC(5, 1),
      "ms_clinical_endorsement" TEXT NOT NULL DEFAULT 'NA',
      "ms_recommended_grade" TEXT NOT NULL DEFAULT 'NA',
      "ms_reviewed_at" TIMESTAMP,
      "ms_reviewed_by_user_id" TEXT,

      "md_final_remarks" TEXT NOT NULL DEFAULT '',
      "md_final_grade" TEXT NOT NULL DEFAULT 'NA',
      "md_approved_at" TIMESTAMP,
      "md_approved_by_user_id" TEXT,
      "is_locked" BOOLEAN NOT NULL DEFAULT false,
      "payroll_synced" BOOLEAN NOT NULL DEFAULT false,

      "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
      "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
    );

    ALTER TABLE "acr"."reports"
      ADD COLUMN IF NOT EXISTS "workflow_track" TEXT NOT NULL DEFAULT 'GENERAL',
      ADD COLUMN IF NOT EXISTS "nursing_super_staff_id" INTEGER,
      ADD COLUMN IF NOT EXISTS "nursing_super_user_id" TEXT,
      ADD COLUMN IF NOT EXISTS "nursing_super_officer_name" TEXT NOT NULL DEFAULT 'Nursing Supervisor',
      ADD COLUMN IF NOT EXISTS "executive_staff_id" INTEGER,
      ADD COLUMN IF NOT EXISTS "executive_user_id" TEXT,
      ADD COLUMN IF NOT EXISTS "executive_officer_name" TEXT NOT NULL DEFAULT 'Management Executive (MGT)',
      ADD COLUMN IF NOT EXISTS "agm_staff_id" INTEGER,
      ADD COLUMN IF NOT EXISTS "agm_user_id" TEXT,
      ADD COLUMN IF NOT EXISTS "agm_officer_name" TEXT NOT NULL DEFAULT 'Assistant General Manager (AGM)',
      ADD COLUMN IF NOT EXISTS "ms_staff_id" INTEGER,
      ADD COLUMN IF NOT EXISTS "ms_user_id" TEXT,
      ADD COLUMN IF NOT EXISTS "ms_officer_name" TEXT NOT NULL DEFAULT 'MS / COO',
      ADD COLUMN IF NOT EXISTS "nursing_super_remarks" TEXT NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS "nursing_super_decision" TEXT NOT NULL DEFAULT 'NA',
      ADD COLUMN IF NOT EXISTS "nursing_super_score" NUMERIC(5, 1),
      ADD COLUMN IF NOT EXISTS "nursing_super_reviewed_at" TIMESTAMP,
      ADD COLUMN IF NOT EXISTS "nursing_super_reviewed_by_user_id" TEXT,
      ADD COLUMN IF NOT EXISTS "hr_remarks" TEXT NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS "hr_biometric_verified" BOOLEAN NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS "hr_kpi_scores" JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS "hr_weighted_score" NUMERIC(5, 1),
      ADD COLUMN IF NOT EXISTS "hr_reviewed_at" TIMESTAMP,
      ADD COLUMN IF NOT EXISTS "hr_reviewed_by_user_id" TEXT,
      ADD COLUMN IF NOT EXISTS "executive_remarks" TEXT NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS "executive_recommended_grade" TEXT NOT NULL DEFAULT 'GOOD',
      ADD COLUMN IF NOT EXISTS "executive_reviewed_at" TIMESTAMP,
      ADD COLUMN IF NOT EXISTS "executive_reviewed_by_user_id" TEXT,
      ADD COLUMN IF NOT EXISTS "agm_remarks" TEXT NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS "agm_recommended_grade" TEXT NOT NULL DEFAULT 'NA',
      ADD COLUMN IF NOT EXISTS "agm_reviewed_at" TIMESTAMP,
      ADD COLUMN IF NOT EXISTS "agm_reviewed_by_user_id" TEXT,
      ADD COLUMN IF NOT EXISTS "ms_remarks" TEXT NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS "ms_clinical_endorsement" TEXT NOT NULL DEFAULT 'NA',
      ADD COLUMN IF NOT EXISTS "ms_adjusted_score" NUMERIC(5, 1),
      ADD COLUMN IF NOT EXISTS "ms_recommended_grade" TEXT NOT NULL DEFAULT 'NA',
      ADD COLUMN IF NOT EXISTS "ms_reviewed_at" TIMESTAMP,
      ADD COLUMN IF NOT EXISTS "ms_reviewed_by_user_id" TEXT;
    ALTER TABLE "acr"."reports"
      ALTER COLUMN "nursing_super_decision" SET DEFAULT 'NA',
      ALTER COLUMN "agm_recommended_grade" SET DEFAULT 'NA',
      ALTER COLUMN "gm_recommended_grade" SET DEFAULT 'NA',
      ALTER COLUMN "ms_clinical_endorsement" SET DEFAULT 'NA',
      ALTER COLUMN "ms_recommended_grade" SET DEFAULT 'NA',
      ALTER COLUMN "md_final_grade" SET DEFAULT 'NA';
    CREATE UNIQUE INDEX IF NOT EXISTS "idx_acr_cycle_staff_unique" ON "acr"."reports" ("cycle_id", "staff_source", "staff_id");
    CREATE INDEX IF NOT EXISTS "idx_acr_reports_status" ON "acr"."reports" ("status");
    CREATE INDEX IF NOT EXISTS "idx_acr_reports_entity" ON "acr"."reports" ("entity");

    CREATE TABLE IF NOT EXISTS "acr"."report_scores" (
      "id" SERIAL PRIMARY KEY,
      "report_id" INTEGER NOT NULL REFERENCES "acr"."reports"("id") ON DELETE CASCADE,
      "criterion_id" INTEGER REFERENCES "acr"."criteria"("id") ON DELETE SET NULL,
      "criterion_code" TEXT NOT NULL,
      "criterion_section" TEXT NOT NULL,
      "criterion_title" TEXT NOT NULL,
      "criterion_description" TEXT NOT NULL DEFAULT '',
      "weightage" INTEGER NOT NULL,
      "self_score" NUMERIC(4, 1),
      "reporting_score" NUMERIC(4, 1),
      "nursing_super_score" NUMERIC(4, 1),
      "evaluator_comment" TEXT NOT NULL DEFAULT '',
      "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
      "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
    );
    ALTER TABLE "acr"."report_scores" ADD COLUMN IF NOT EXISTS "nursing_super_score" NUMERIC(4, 1);
    CREATE UNIQUE INDEX IF NOT EXISTS "idx_acr_report_criterion_unique" ON "acr"."report_scores" ("report_id", "criterion_code");

    CREATE TABLE IF NOT EXISTS "acr"."exemptions" (
      "id" SERIAL PRIMARY KEY,
      "staff_source" TEXT NOT NULL DEFAULT 'hospital',
      "staff_id" INTEGER NOT NULL,
      "employee_code" TEXT NOT NULL,
      "employee_name" TEXT NOT NULL,
      "designation" TEXT NOT NULL DEFAULT '',
      "department_name" TEXT NOT NULL DEFAULT '',
      "entity" TEXT NOT NULL DEFAULT 'ACME Fertility & HealthCare Centre',
      "reason" TEXT NOT NULL DEFAULT 'Exempted from ACR process by HR',
      "active" BOOLEAN NOT NULL DEFAULT true,
      "exempted_by_user_id" TEXT REFERENCES "public"."user"("id") ON DELETE SET NULL,
      "exempted_by_name" TEXT NOT NULL DEFAULT 'HR Admin',
      "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
      "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS "idx_acr_exemptions_staff_unique" ON "acr"."exemptions" ("staff_source", "staff_id");

    CREATE TABLE IF NOT EXISTS "acr"."audit_logs" (
      "id" SERIAL PRIMARY KEY,
      "report_id" INTEGER NOT NULL REFERENCES "acr"."reports"("id") ON DELETE CASCADE,
      "actor_user_id" TEXT,
      "actor_staff_id" INTEGER,
      "actor_name" TEXT NOT NULL,
      "actor_role" TEXT NOT NULL,
      "action" TEXT NOT NULL,
      "note" TEXT NOT NULL,
      "created_at" TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS "idx_acr_audit_logs_report" ON "acr"."audit_logs" ("report_id");
  `;

  await pool.query(ddl);

  // Seed default criteria (idempotent)
  for (const item of DEFAULT_ACR_CRITERIA) {
    await pool.query(
      `INSERT INTO "acr"."criteria" ("code", "staff_category", "section", "title", "description", "weightage", "display_order")
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT ("code") DO NOTHING`,
      [
        item.code,
        item.staffCategory,
        item.section,
        item.title,
        item.description,
        item.weightage,
        item.displayOrder,
      ]
    );
  }

  // Seed default entity officer settings (try resolving Executive / AGM / GM / MS-COO / MD from staff)
  let executiveStaffId: number | null = null;
  let executiveUserId: string | null = null;
  let executiveName = "Management Executive (MGT)";
  let agmStaffId: number | null = null;
  let agmUserId: string | null = null;
  let agmName = "Assistant General Manager (AGM)";
  let gmStaffId: number | null = null;
  let gmUserId: string | null = null;
  let gmName = "Subhash (General Manager)";
  let msStaffId: number | null = null;
  let msUserId: string | null = null;
  let msName = "MS / COO";
  let mdStaffId: number | null = null;
  let mdUserId: string | null = null;
  let mdName = "Managing Director";

  try {
    const execRow = await pool.query(
      `SELECT s.staff_id, s.user_id, s.name, s.role
       FROM "staff" s
       LEFT JOIN "staff_departments" sd ON sd.staff_id = s.staff_id AND sd.status = 'Active'
       LEFT JOIN "departments" d ON d.id = sd.department_id
       WHERE s.active = true AND s.status = 'Active'
         AND (LOWER(TRIM(d.name)) IN ('mgt', 'management') OR s.is_executive = true)
       ORDER BY CASE WHEN LOWER(TRIM(d.name)) IN ('mgt', 'management') THEN 0 ELSE 1 END, s.staff_id
       LIMIT 1`
    );
    if (execRow.rows[0]) {
      executiveStaffId = execRow.rows[0].staff_id;
      executiveUserId = execRow.rows[0].user_id;
      executiveName = `${execRow.rows[0].name} (MGT Executive)`;
    }

    const agmRow = await pool.query(
      `SELECT staff_id, user_id, name, role FROM "staff"
       WHERE active = true AND (
         LOWER(role) LIKE '%assistant general manager%'
         OR LOWER(role) = 'agm'
       )
       LIMIT 1`
    );
    if (agmRow.rows[0]) {
      agmStaffId = agmRow.rows[0].staff_id;
      agmUserId = agmRow.rows[0].user_id;
      agmName = `${agmRow.rows[0].name} (AGM)`;
    }

    const gmRow = await pool.query(
      `SELECT staff_id, user_id, name, role FROM "staff"
       WHERE active = true AND (
         LOWER(name) LIKE '%subhash%'
         OR (LOWER(role) LIKE '%general manager%' AND LOWER(role) NOT LIKE '%assistant%')
         OR LOWER(role) = 'gm'
       )
       ORDER BY CASE WHEN LOWER(name) LIKE '%subhash%' THEN 0 ELSE 1 END
       LIMIT 1`
    );
    if (gmRow.rows[0]) {
      gmStaffId = gmRow.rows[0].staff_id;
      gmUserId = gmRow.rows[0].user_id;
      gmName = `${gmRow.rows[0].name} (General Manager)`;
    }

    const msRow = await pool.query(
      `SELECT staff_id, user_id, name, role FROM "staff"
       WHERE active = true AND (
         LOWER(role) LIKE '%medical superintendent%'
         OR LOWER(role) LIKE '%chief operating officer%'
         OR LOWER(role) = 'ms'
         OR LOWER(role) = 'coo'
       )
       LIMIT 1`
    );
    if (msRow.rows[0]) {
      msStaffId = msRow.rows[0].staff_id;
      msUserId = msRow.rows[0].user_id;
      msName = `${msRow.rows[0].name} (MS / COO)`;
    }

    const mdRow = await pool.query(
      `SELECT staff_id, user_id, name, role FROM "staff"
       WHERE active = true AND (
         LOWER(role) LIKE '%managing director%'
         OR LOWER(role) = 'md'
       )
       LIMIT 1`
    );
    if (mdRow.rows[0]) {
      mdStaffId = mdRow.rows[0].staff_id;
      mdUserId = mdRow.rows[0].user_id;
      mdName = `${mdRow.rows[0].name} (Managing Director)`;
    }
  } catch {
    // Ignore if staff table doesn't exist yet in isolated setup
  }

  for (const entity of ["ACME Fertility & HealthCare Centre", "Acme College of Nursing"]) {
    await pool.query(
      `INSERT INTO "acr"."settings" ("entity", "executive_staff_id", "executive_user_id", "executive_name", "agm_staff_id", "agm_user_id", "agm_name", "gm_staff_id", "gm_user_id", "gm_name", "ms_staff_id", "ms_user_id", "ms_name", "md_staff_id", "md_user_id", "md_name")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
       ON CONFLICT ("entity") DO NOTHING`,
      [
        entity,
        executiveStaffId,
        executiveUserId,
        executiveName,
        agmStaffId,
        agmUserId,
        agmName,
        gmStaffId,
        gmUserId,
        gmName,
        msStaffId,
        msUserId,
        msName,
        mdStaffId,
        mdUserId,
        mdName,
      ]
    );
  }

  // Seed default FY 2026-2027 cycle if no cycle exists yet
  const cycleCount = await pool.query(`SELECT COUNT(*)::int AS cnt FROM "acr"."cycles"`);
  if ((cycleCount.rows[0]?.cnt ?? 0) === 0) {
    await pool.query(
      `INSERT INTO "acr"."cycles" ("code", "title", "entity", "start_date", "end_date", "self_appraisal_deadline", "dept_review_deadline", "gm_review_deadline", "md_approval_deadline", "status", "description")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT ("code") DO NOTHING`,
      [
        "FY-2026-27",
        "FY 2026–2027 Annual Confidential Report",
        "ALL",
        "2026-04-01",
        "2027-03-31",
        "2027-04-15",
        "2027-04-30",
        "2027-05-15",
        "2027-05-31",
        "active",
        "Annual Confidential Report & Performance Governance cycle covering ACME Fertility & HealthCare Centre and Acme College of Nursing.",
      ]
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  setupAcrDb()
    .then(() => {
      console.log("ACR schema and seed data verified successfully.");
      return pool.end();
    })
    .catch((err) => {
      console.error("Failed to setup ACR database:", err);
      process.exitCode = 1;
      void pool.end();
    });
}
