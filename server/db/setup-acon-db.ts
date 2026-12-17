import { pool } from "./client.ts";

export async function createAconSchemaAndTables() {
  console.log("Setting up and verifying PostgreSQL 'acon' schema and tables...");

  const ddl = `
    CREATE SCHEMA IF NOT EXISTS "acon";

    -- 1. Academic Departments
    CREATE TABLE IF NOT EXISTS "acon"."departments" (
      "id" SERIAL PRIMARY KEY,
      "code" TEXT NOT NULL UNIQUE,
      "name" TEXT NOT NULL,
      "description" TEXT,
      "head_staff_id" INTEGER,
      "active" BOOLEAN NOT NULL DEFAULT true,
      "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
      "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS "idx_acon_departments_code" ON "acon"."departments" ("code");
    CREATE INDEX IF NOT EXISTS "idx_acon_departments_active" ON "acon"."departments" ("active");

    -- 1b. Academic Designations
    CREATE TABLE IF NOT EXISTS "acon"."designations" (
      "id" SERIAL PRIMARY KEY,
      "name" TEXT NOT NULL UNIQUE,
      "label" TEXT NOT NULL,
      "faculty_type" TEXT NOT NULL DEFAULT 'Teaching',
      "active" BOOLEAN NOT NULL DEFAULT true,
      "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
      "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS "idx_acon_designations_active" ON "acon"."designations" ("active");

    -- 2. Faculty & Staff Directory
    CREATE TABLE IF NOT EXISTS "acon"."staff" (
      "id" SERIAL PRIMARY KEY,
      "staff_id" INTEGER NOT NULL UNIQUE,
      "employee_code" TEXT NOT NULL UNIQUE,
      "user_id" TEXT REFERENCES "user"("id") ON DELETE SET NULL,
      "hospital_staff_id" INTEGER,
      "name" TEXT NOT NULL,
      "designation" TEXT NOT NULL,
      "faculty_type" TEXT NOT NULL DEFAULT 'Teaching',
      "department_id" INTEGER REFERENCES "acon"."departments"("id") ON DELETE SET NULL,
      "rn_number" TEXT,
      "rm_number" TEXT,
      "nursing_council_state" TEXT,
      "highest_qualification" TEXT,
      "inc_teacher_code" TEXT,
      "teaching_experience_years" NUMERIC(4, 1) DEFAULT 0,
      "phone" TEXT NOT NULL,
      "email" TEXT NOT NULL,
      "aadhar" TEXT DEFAULT '',
      "pan" TEXT DEFAULT '',
      "photo_url" TEXT,
      "status" TEXT NOT NULL DEFAULT 'Active',
      "employment_type" TEXT NOT NULL DEFAULT 'Permanent',
      "joining_date" DATE NOT NULL,
      "confirmation_date" DATE,
      "resignation_date" DATE,
      "salary" NUMERIC(12, 2) NOT NULL DEFAULT 0,
      "basic_salary" NUMERIC(12, 2) NOT NULL DEFAULT 0,
      "hra" NUMERIC(12, 2) NOT NULL DEFAULT 0,
      "conveyance" NUMERIC(12, 2) NOT NULL DEFAULT 0,
      "academic_allowance" NUMERIC(12, 2) NOT NULL DEFAULT 0,
      "epf_deduct" BOOLEAN NOT NULL DEFAULT true,
      "esi_deduct" BOOLEAN NOT NULL DEFAULT true,
      "tds_percent" NUMERIC(5, 2) DEFAULT 0,
      "bank_name" TEXT,
      "account_number" TEXT,
      "ifsc_code" TEXT,
      "bank_account_name" TEXT,
      "active" BOOLEAN NOT NULL DEFAULT true,
      "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
      "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS "idx_acon_staff_staff_id" ON "acon"."staff" ("staff_id");
    CREATE INDEX IF NOT EXISTS "idx_acon_staff_user_id" ON "acon"."staff" ("user_id");
    CREATE INDEX IF NOT EXISTS "idx_acon_staff_dept" ON "acon"."staff" ("department_id");
    CREATE INDEX IF NOT EXISTS "idx_acon_staff_status" ON "acon"."staff" ("status");
    CREATE INDEX IF NOT EXISTS "idx_acon_staff_active" ON "acon"."staff" ("active");

    -- 3. Academic Duty Rosters & Clinical Postings
    CREATE TABLE IF NOT EXISTS "acon"."rosters" (
      "id" SERIAL PRIMARY KEY,
      "staff_id" INTEGER NOT NULL REFERENCES "acon"."staff"("staff_id") ON DELETE CASCADE,
      "date" DATE NOT NULL,
      "duty_type" TEXT NOT NULL,
      "subject_id" INTEGER,
      "batch_id" INTEGER,
      "hospital_ward" TEXT,
      "start_time" TEXT NOT NULL,
      "end_time" TEXT NOT NULL,
      "room_or_lab" TEXT,
      "notes" TEXT,
      "created_at" TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS "idx_acon_rosters_staff_date" ON "acon"."rosters" ("staff_id", "date");
    CREATE INDEX IF NOT EXISTS "idx_acon_rosters_date" ON "acon"."rosters" ("date");
    CREATE INDEX IF NOT EXISTS "idx_acon_rosters_duty_type" ON "acon"."rosters" ("duty_type");

    -- 4. College Leave Management
    CREATE TABLE IF NOT EXISTS "acon"."leave_requests" (
      "id" SERIAL PRIMARY KEY,
      "request_no" TEXT NOT NULL UNIQUE,
      "staff_id" INTEGER NOT NULL REFERENCES "acon"."staff"("staff_id") ON DELETE CASCADE,
      "leave_type" TEXT NOT NULL,
      "start_date" DATE NOT NULL,
      "end_date" DATE NOT NULL,
      "is_half_day" BOOLEAN NOT NULL DEFAULT false,
      "reason" TEXT NOT NULL,
      "substitute_staff_id" INTEGER REFERENCES "acon"."staff"("staff_id") ON DELETE SET NULL,
      "status" TEXT NOT NULL DEFAULT 'Pending',
      "hod_reviewed_at" TIMESTAMP,
      "principal_reviewed_at" TIMESTAMP,
      "reviewer_note" TEXT,
      "reviewed_by_id" TEXT REFERENCES "user"("id") ON DELETE SET NULL,
      "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
      "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS "idx_acon_leaves_staff" ON "acon"."leave_requests" ("staff_id");
    CREATE INDEX IF NOT EXISTS "idx_acon_leaves_status" ON "acon"."leave_requests" ("status");
    CREATE INDEX IF NOT EXISTS "idx_acon_leaves_dates" ON "acon"."leave_requests" ("start_date", "end_date");

    -- 5. College Payroll & Payslips
    CREATE TABLE IF NOT EXISTS "acon"."payslips" (
      "id" SERIAL PRIMARY KEY,
      "payslip_no" TEXT NOT NULL UNIQUE,
      "staff_id" INTEGER NOT NULL REFERENCES "acon"."staff"("staff_id") ON DELETE CASCADE,
      "month" TEXT NOT NULL,
      "basic_salary" NUMERIC(12, 2) NOT NULL DEFAULT 0,
      "hra" NUMERIC(12, 2) NOT NULL DEFAULT 0,
      "conveyance" NUMERIC(12, 2) NOT NULL DEFAULT 0,
      "academic_allowance" NUMERIC(12, 2) NOT NULL DEFAULT 0,
      "exam_duty_honorarium" NUMERIC(12, 2) NOT NULL DEFAULT 0,
      "special_allowance" NUMERIC(12, 2) NOT NULL DEFAULT 0,
      "epf" NUMERIC(12, 2) NOT NULL DEFAULT 0,
      "esi" NUMERIC(12, 2) NOT NULL DEFAULT 0,
      "professional_tax" NUMERIC(12, 2) NOT NULL DEFAULT 0,
      "tds" NUMERIC(12, 2) NOT NULL DEFAULT 0,
      "leave_deductions" NUMERIC(12, 2) NOT NULL DEFAULT 0,
      "other_deductions" NUMERIC(12, 2) NOT NULL DEFAULT 0,
      "net_salary" NUMERIC(12, 2) NOT NULL DEFAULT 0,
      "status" TEXT NOT NULL DEFAULT 'Draft',
      "payment_mode" TEXT DEFAULT 'Bank Transfer',
      "disbursed_from_bank_account_id" INTEGER REFERENCES "bank_accounts"("id") ON DELETE SET NULL,
      "cheque_number" TEXT,
      "cheque_date" TEXT,
      "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
      "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS "idx_acon_payslips_staff_month" ON "acon"."payslips" ("staff_id", "month");
    CREATE INDEX IF NOT EXISTS "idx_acon_payslips_status" ON "acon"."payslips" ("status");

    -- 6. Hybrid Biometric Attendance
    CREATE TABLE IF NOT EXISTS "acon"."attendance" (
      "id" SERIAL PRIMARY KEY,
      "staff_id" INTEGER NOT NULL REFERENCES "acon"."staff"("staff_id") ON DELETE CASCADE,
      "date" DATE NOT NULL,
      "check_in" TEXT,
      "check_out" TEXT,
      "status" TEXT NOT NULL DEFAULT 'Present',
      "source" TEXT NOT NULL DEFAULT 'Biometric',
      "reconciliation_notes" TEXT,
      "reconciled_by_id" TEXT REFERENCES "user"("id") ON DELETE SET NULL,
      "created_at" TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS "idx_acon_attendance_staff_date" ON "acon"."attendance" ("staff_id", "date");
    CREATE INDEX IF NOT EXISTS "idx_acon_attendance_date" ON "acon"."attendance" ("date");
  `;

  await pool.query(ddl);
  console.log("ACON schema and tables created/verified successfully.");

  // Seed default academic departments if none exist
  const checkDepts = await pool.query(`SELECT COUNT(*) FROM "acon"."departments"`);
  if (parseInt(checkDepts.rows[0].count, 10) === 0) {
    console.log("Seeding standard ACON nursing academic departments...");
    const seedDeptsSql = `
      INSERT INTO "acon"."departments" ("code", "name", "description") VALUES
        ('NUR-FND', 'Department of Nursing Foundations', 'Fundamentals of nursing art and science, clinical procedures and ethics'),
        ('MSN', 'Department of Medical-Surgical Nursing', 'Adult health, critical care, operative nursing, and clinical management'),
        ('OBG-NUR', 'Department of Obstetric & Gynaecological Nursing', 'Maternal health, midwifery, neonatology, and reproductive health'),
        ('PAED-NUR', 'Department of Child Health Nursing', 'Pediatric nursing, child care, and pediatric developmental health'),
        ('CHN', 'Department of Community Health Nursing', 'Public health nursing, epidemiology, rural postings, and urban health'),
        ('MHN', 'Department of Mental Health Nursing', 'Psychiatric nursing, behavioral health, and counseling'),
        ('ADMIN', 'College Administration & Office', 'Principal office, academic records, accounts, library, and support services');
    `;
    await pool.query(seedDeptsSql);
    console.log("Default ACON academic departments seeded.");
  }

  // Seed default academic designations if none exist
  const checkDesigs = await pool.query(`SELECT COUNT(*) FROM "acon"."designations"`);
  if (parseInt(checkDesigs.rows[0].count, 10) === 0) {
    console.log("Seeding standard ACON academic designations...");
    const seedDesigsSql = `
      INSERT INTO "acon"."designations" ("name", "label", "faculty_type") VALUES
        ('Principal', 'Principal / Dean', 'Teaching'),
        ('Vice Principal', 'Vice Principal', 'Teaching'),
        ('Professor', 'Professor', 'Teaching'),
        ('Associate Professor', 'Associate Professor', 'Teaching'),
        ('Assistant Professor', 'Assistant Professor', 'Teaching'),
        ('Tutor', 'Tutor / Lecturer', 'Teaching'),
        ('Clinical Instructor', 'Clinical Instructor', 'Teaching'),
        ('Librarian', 'Librarian', 'Non-Teaching'),
        ('Accountant', 'Accountant / Cashier', 'Administrative'),
        ('Office Assistant', 'Office Assistant', 'Administrative'),
        ('Computer Operator', 'Computer Operator', 'Administrative'),
        ('Storekeeper', 'Storekeeper', 'Administrative'),
        ('Multi Tasking Staff', 'Multi Tasking Staff (MTS)', 'Administrative'),
        ('Housekeeping Staff', 'Housekeeping Staff', 'Administrative'),
        ('Security Guard', 'Security Guard', 'Administrative'),
        ('Driver', 'Driver', 'Administrative');
    `;
    await pool.query(seedDesigsSql);
    console.log("Default ACON academic designations seeded.");
  }
}

// Self-executing if run directly
if (process.argv[1]?.endsWith("setup-acon-db.ts")) {
  createAconSchemaAndTables()
    .then(() => {
      console.log("Phase 1 ACON database setup completed successfully.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("Failed to setup ACON database:", err);
      process.exit(1);
    });
}
