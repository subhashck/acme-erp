import { pool } from "./client.ts";

export async function migrateAconPhase2() {
  console.log("Starting Phase 2: ACON Table Consolidation & Staff Extraction...");

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Ensure target schema exists before migrating tables or running ALTERs
    await client.query(`CREATE SCHEMA IF NOT EXISTS "acon";`);

    // =========================================================================
    // STEP 1: Consolidate Academic/Student Tables into acon schema
    // =========================================================================
    console.log("Step 1: Consolidating nursing academic tables into acon schema...");

    const tableMappings: Array<{ oldTable: string; newTable: string }> = [
      { oldTable: "nursing_courses", newTable: "courses" },
      { oldTable: "nursing_batches", newTable: "batches" },
      { oldTable: "nursing_academic_schedules", newTable: "academic_schedules" },
      { oldTable: "nursing_subjects", newTable: "subjects" },
      { oldTable: "nursing_referrers", newTable: "referrers" },
      { oldTable: "nursing_referrer_payments", newTable: "referrer_payments" },
      { oldTable: "nursing_referrer_payment_allocations", newTable: "referrer_payment_allocations" },
      { oldTable: "nursing_applicants", newTable: "applicants" },
      { oldTable: "nursing_students", newTable: "students" },
      { oldTable: "nursing_student_documents", newTable: "student_documents" },
      { oldTable: "nursing_student_fee_frequencies", newTable: "student_fee_frequencies" },
      { oldTable: "nursing_fee_structures", newTable: "fee_structures" },
      { oldTable: "nursing_fee_transactions", newTable: "fee_transactions" },
      { oldTable: "nursing_attendance_records", newTable: "attendance_records" },
      { oldTable: "nursing_audit_logs", newTable: "audit_logs" },
    ];

    for (const mapping of tableMappings) {
      // Check if table is currently in public schema as a base table
      const checkBase = await client.query(`
        SELECT table_name 
        FROM information_schema.tables 
        WHERE table_schema = 'public' 
          AND table_name = $1 
          AND table_type = 'BASE TABLE'
      `, [mapping.oldTable]);

      if (checkBase.rows.length > 0) {
        console.log(`  Moving public.${mapping.oldTable} -> acon.${mapping.newTable}...`);
        
        // 1. Move table to acon schema
        await client.query(`ALTER TABLE "public"."${mapping.oldTable}" SET SCHEMA "acon"`);
        
        // 2. Rename inside acon schema
        await client.query(`ALTER TABLE "acon"."${mapping.oldTable}" RENAME TO "${mapping.newTable}"`);
        
        // 3. Create backward-compatible updatable view in public schema
        await client.query(`
          CREATE OR REPLACE VIEW "public"."${mapping.oldTable}" AS 
          SELECT * FROM "acon"."${mapping.newTable}"
        `);
        console.log(`  Created backward-compatible view public.${mapping.oldTable}`);
      } else {
        // Check if acon table exists and view in public exists
        const checkAcon = await client.query(`
          SELECT table_name 
          FROM information_schema.tables 
          WHERE table_schema = 'acon' AND table_name = $1
        `, [mapping.newTable]);

        if (checkAcon.rows.length > 0) {
          // Ensure view exists in public
          await client.query(`
            CREATE OR REPLACE VIEW "public"."${mapping.oldTable}" AS 
            SELECT * FROM "acon"."${mapping.newTable}"
          `);
          console.log(`  acon.${mapping.newTable} already exists. View public.${mapping.oldTable} verified.`);
        }
      }
    }

    // Step 1b: Ensure all 15 ACON academic tables exist on fresh DBs where public.nursing_* was never created
    await client.query(`
      CREATE TABLE IF NOT EXISTS "acon"."courses" (
        "id" SERIAL PRIMARY KEY,
        "code" TEXT NOT NULL UNIQUE,
        "name" TEXT NOT NULL,
        "duration_years" INTEGER NOT NULL DEFAULT 3,
        "total_seats" INTEGER NOT NULL DEFAULT 60,
        "regulatory_body" TEXT NOT NULL DEFAULT 'INC / State Council',
        "active" BOOLEAN NOT NULL DEFAULT true,
        "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS "acon"."batches" (
        "id" SERIAL PRIMARY KEY,
        "course_id" INTEGER NOT NULL REFERENCES "acon"."courses"("id") ON DELETE CASCADE,
        "academic_year" TEXT NOT NULL,
        "section" TEXT NOT NULL DEFAULT 'A',
        "max_seats" INTEGER NOT NULL DEFAULT 60,
        "start_date" TEXT,
        "end_date" TEXT,
        "active" BOOLEAN NOT NULL DEFAULT true,
        "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS "acon"."referrers" (
        "id" SERIAL PRIMARY KEY,
        "name" TEXT NOT NULL,
        "phone" TEXT,
        "email" TEXT,
        "address" TEXT,
        "comments" TEXT,
        "active" BOOLEAN NOT NULL DEFAULT true,
        "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS "acon"."applicants" (
        "id" SERIAL PRIMARY KEY,
        "application_no" TEXT NOT NULL UNIQUE,
        "batch_id" INTEGER REFERENCES "acon"."batches"("id") ON DELETE SET NULL,
        "course_id" INTEGER NOT NULL REFERENCES "acon"."courses"("id"),
        "academic_year" TEXT NOT NULL,
        "name" TEXT NOT NULL,
        "email" TEXT NOT NULL,
        "phone" TEXT NOT NULL,
        "aadhar_no" TEXT,
        "gender" TEXT NOT NULL DEFAULT 'Female',
        "dob" TEXT,
        "blood_group" TEXT,
        "address" TEXT,
        "referrer_id" INTEGER REFERENCES "acon"."referrers"("id") ON DELETE SET NULL,
        "referral_amount" TEXT,
        "referral_comments" TEXT,
        "father_deceased" BOOLEAN DEFAULT false,
        "father_name" TEXT,
        "father_phone" TEXT,
        "father_aadhar_no" TEXT,
        "father_occupation" TEXT,
        "father_organization" TEXT,
        "father_annual_income" NUMERIC(14, 2),
        "mother_deceased" BOOLEAN DEFAULT false,
        "mother_name" TEXT,
        "mother_phone" TEXT,
        "mother_aadhar_no" TEXT,
        "mother_occupation" TEXT,
        "mother_organization" TEXT,
        "mother_annual_income" NUMERIC(14, 2),
        "has_guardian" BOOLEAN DEFAULT false,
        "guardian_name" TEXT,
        "guardian_relation" TEXT,
        "guardian_phone" TEXT,
        "guardian_aadhar_no" TEXT,
        "guardian_occupation" TEXT,
        "guardian_organization" TEXT,
        "guardian_annual_income" NUMERIC(14, 2),
        "present_address" TEXT,
        "present_district" TEXT,
        "present_pincode" TEXT,
        "present_state" TEXT,
        "permanent_address" TEXT,
        "permanent_district" TEXT,
        "permanent_pincode" TEXT,
        "permanent_state" TEXT,
        "academic_history" JSONB,
        "entrance_merit_score" NUMERIC(5, 2) NOT NULL DEFAULT 0,
        "quota_category" TEXT NOT NULL DEFAULT 'general',
        "status" TEXT NOT NULL DEFAULT 'pending',
        "notes" TEXT,
        "seat_booking_amount" NUMERIC(12, 2) DEFAULT 0,
        "seat_booking_status" TEXT DEFAULT 'none',
        "seat_booking_receipt_no" TEXT,
        "seat_booking_date" TEXT,
        "seat_booking_payment_mode" TEXT,
        "seat_booking_notes" TEXT,
        "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS "acon"."students" (
        "id" SERIAL PRIMARY KEY,
        "applicant_id" INTEGER REFERENCES "acon"."applicants"("id") ON DELETE SET NULL,
        "batch_id" INTEGER NOT NULL REFERENCES "acon"."batches"("id"),
        "enrollment_no" TEXT NOT NULL UNIQUE,
        "name" TEXT NOT NULL,
        "email" TEXT NOT NULL,
        "phone" TEXT NOT NULL,
        "aadhar_no" TEXT,
        "gender" TEXT NOT NULL DEFAULT 'Female',
        "dob" TEXT,
        "blood_group" TEXT,
        "address" TEXT,
        "referrer_id" INTEGER REFERENCES "acon"."referrers"("id") ON DELETE SET NULL,
        "referral_amount" TEXT,
        "referral_comments" TEXT,
        "father_deceased" BOOLEAN DEFAULT false,
        "father_name" TEXT,
        "father_phone" TEXT,
        "father_aadhar_no" TEXT,
        "father_occupation" TEXT,
        "father_organization" TEXT,
        "father_annual_income" NUMERIC(14, 2),
        "mother_deceased" BOOLEAN DEFAULT false,
        "mother_name" TEXT,
        "mother_phone" TEXT,
        "mother_aadhar_no" TEXT,
        "mother_occupation" TEXT,
        "mother_organization" TEXT,
        "mother_annual_income" NUMERIC(14, 2),
        "has_guardian" BOOLEAN DEFAULT false,
        "guardian_name" TEXT,
        "guardian_relation" TEXT,
        "guardian_phone" TEXT,
        "guardian_aadhar_no" TEXT,
        "guardian_occupation" TEXT,
        "guardian_organization" TEXT,
        "guardian_annual_income" NUMERIC(14, 2),
        "present_address" TEXT,
        "present_district" TEXT,
        "present_pincode" TEXT,
        "present_state" TEXT,
        "permanent_address" TEXT,
        "permanent_district" TEXT,
        "permanent_pincode" TEXT,
        "permanent_state" TEXT,
        "academic_history" JSONB,
        "status" TEXT NOT NULL DEFAULT 'active',
        "admission_date" TEXT,
        "photo_url" TEXT,
        "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS "acon"."student_documents" (
        "id" SERIAL PRIMARY KEY,
        "applicant_id" INTEGER REFERENCES "acon"."applicants"("id") ON DELETE CASCADE,
        "student_id" INTEGER REFERENCES "acon"."students"("id") ON DELETE CASCADE,
        "document_type" TEXT NOT NULL,
        "title" TEXT NOT NULL,
        "file_url" TEXT NOT NULL,
        "verification_status" TEXT NOT NULL DEFAULT 'pending',
        "verified_by" TEXT REFERENCES "public"."user"("id"),
        "verified_at" TIMESTAMP,
        "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS "acon"."fee_structures" (
        "id" SERIAL PRIMARY KEY,
        "course_id" INTEGER NOT NULL REFERENCES "acon"."courses"("id") ON DELETE CASCADE,
        "quota_category" TEXT NOT NULL DEFAULT 'general',
        "academic_year" TEXT NOT NULL,
        "fee_type" TEXT NOT NULL DEFAULT 'Tuition & Composite Fee',
        "payment_frequency" TEXT NOT NULL DEFAULT 'yearly',
        "one_time_rebate_percent" NUMERIC(5, 2) NOT NULL DEFAULT 0,
        "tuition_fee" NUMERIC(12, 2) NOT NULL DEFAULT 0,
        "admission_fee" NUMERIC(12, 2) NOT NULL DEFAULT 0,
        "security_deposit" NUMERIC(12, 2) NOT NULL DEFAULT 0,
        "uniform_fee" NUMERIC(12, 2) NOT NULL DEFAULT 0,
        "hostel_fee" NUMERIC(12, 2) NOT NULL DEFAULT 0,
        "hostel_mess_monthly_fee" NUMERIC(12, 2) NOT NULL DEFAULT 0,
        "exam_fee" NUMERIC(12, 2) NOT NULL DEFAULT 0,
        "misc_fee" NUMERIC(12, 2) NOT NULL DEFAULT 0,
        "rebates_config" TEXT,
        "surcharges_config" TEXT,
        "components_config" TEXT,
        "total_amount" NUMERIC(12, 2) NOT NULL DEFAULT 0,
        "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS "nursing_fee_structures_course_year_quota_idx"
        ON "acon"."fee_structures" ("course_id", "academic_year", "quota_category");

      CREATE TABLE IF NOT EXISTS "acon"."fee_transactions" (
        "id" SERIAL PRIMARY KEY,
        "student_id" INTEGER REFERENCES "acon"."students"("id") ON DELETE CASCADE,
        "applicant_id" INTEGER REFERENCES "acon"."applicants"("id") ON DELETE SET NULL,
        "fee_structure_id" INTEGER REFERENCES "acon"."fee_structures"("id"),
        "invoice_no" TEXT NOT NULL,
        "receipt_number" TEXT NOT NULL UNIQUE,
        "fee_type" TEXT,
        "payment_frequency" TEXT,
        "amount" NUMERIC(12, 0) NOT NULL DEFAULT 0,
        "payment_mode" TEXT NOT NULL DEFAULT 'cash',
        "payment_date" TEXT NOT NULL,
        "status" TEXT NOT NULL DEFAULT 'paid',
        "remarks" JSONB,
        "collected_by" TEXT REFERENCES "public"."user"("id"),
        "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS "acon"."student_fee_frequencies" (
        "id" SERIAL PRIMARY KEY,
        "student_id" INTEGER NOT NULL REFERENCES "acon"."students"("id") ON DELETE CASCADE,
        "academic_year" TEXT NOT NULL,
        "component_id" TEXT,
        "component_name" TEXT NOT NULL,
        "frequency_key" TEXT NOT NULL,
        "frequency_label" TEXT,
        "installment_count" INTEGER NOT NULL DEFAULT 1,
        "base_amount" NUMERIC(12, 2) NOT NULL DEFAULT 0,
        "installment_amount" NUMERIC(12, 2) NOT NULL DEFAULT 0,
        "locked_at" TIMESTAMP NOT NULL DEFAULT NOW(),
        "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS "nursing_student_fee_frequencies_unique_idx"
        ON "acon"."student_fee_frequencies" ("student_id", "academic_year", "component_name");

      CREATE TABLE IF NOT EXISTS "acon"."attendance_records" (
        "id" SERIAL PRIMARY KEY,
        "student_id" INTEGER NOT NULL REFERENCES "acon"."students"("id") ON DELETE CASCADE,
        "batch_id" INTEGER NOT NULL REFERENCES "acon"."batches"("id") ON DELETE CASCADE,
        "session_date" DATE NOT NULL,
        "subject_name" TEXT,
        "session_type" TEXT NOT NULL DEFAULT 'theory',
        "status" TEXT NOT NULL DEFAULT 'present',
        "marked_by" TEXT REFERENCES "public"."user"("id"),
        "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS "acon"."audit_logs" (
        "id" SERIAL PRIMARY KEY,
        "entity" TEXT NOT NULL,
        "entity_id" TEXT NOT NULL,
        "action" TEXT NOT NULL,
        "changed_by" TEXT REFERENCES "public"."user"("id"),
        "diff" JSONB,
        "changed_at" TIMESTAMP NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS "acon"."subjects" (
        "id" SERIAL PRIMARY KEY,
        "course_id" INTEGER NOT NULL REFERENCES "acon"."courses"("id") ON DELETE CASCADE,
        "code" TEXT NOT NULL UNIQUE,
        "name" TEXT NOT NULL,
        "year" INTEGER NOT NULL DEFAULT 1,
        "semester" INTEGER NOT NULL DEFAULT 1,
        "theory_max_marks" INTEGER NOT NULL DEFAULT 75,
        "practical_max_marks" INTEGER NOT NULL DEFAULT 25,
        "credits" INTEGER NOT NULL DEFAULT 0,
        "active" BOOLEAN NOT NULL DEFAULT true,
        "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS "acon"."academic_schedules" (
        "id" SERIAL PRIMARY KEY,
        "batch_id" INTEGER NOT NULL REFERENCES "acon"."batches"("id") ON DELETE CASCADE,
        "academic_year" TEXT NOT NULL,
        "semester" INTEGER NOT NULL DEFAULT 1,
        "start_date" TEXT NOT NULL,
        "end_date" TEXT NOT NULL,
        "fee_due_date" TEXT,
        "fee_due_offset_days" INTEGER NOT NULL DEFAULT 15,
        "remarks" TEXT,
        "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS "acon"."referrer_payments" (
        "id" SERIAL PRIMARY KEY,
        "referrer_id" INTEGER NOT NULL REFERENCES "acon"."referrers"("id") ON DELETE CASCADE,
        "voucher_no" TEXT NOT NULL UNIQUE,
        "payment_date" TEXT NOT NULL,
        "amount" NUMERIC(12, 2) NOT NULL DEFAULT 0,
        "payment_mode" TEXT NOT NULL DEFAULT 'cash',
        "reference_number" TEXT,
        "paid_by" TEXT REFERENCES "public"."user"("id"),
        "notes" TEXT,
        "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS "acon"."referrer_payment_allocations" (
        "id" SERIAL PRIMARY KEY,
        "payment_id" INTEGER NOT NULL REFERENCES "acon"."referrer_payments"("id") ON DELETE CASCADE,
        "student_id" INTEGER REFERENCES "acon"."students"("id") ON DELETE SET NULL,
        "applicant_id" INTEGER REFERENCES "acon"."applicants"("id") ON DELETE SET NULL,
        "amount" NUMERIC(12, 2) NOT NULL DEFAULT 0,
        "notes" TEXT,
        "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
      );
    `);

    // Add faculty_staff_id to acon.subjects if not present before creating/refreshing views
    await client.query(`
      DO $$ BEGIN
        IF to_regclass('"acon"."subjects"') IS NOT NULL THEN
          ALTER TABLE "acon"."subjects"
          ADD COLUMN IF NOT EXISTS "faculty_staff_id" INTEGER REFERENCES "acon"."staff"("staff_id") ON DELETE SET NULL;
        END IF;
      END $$;
    `);
    console.log("  acon.subjects faculty assignment column verified.");

    for (const mapping of tableMappings) {
      await client.query(`
        CREATE OR REPLACE VIEW "public"."${mapping.oldTable}" AS
        SELECT * FROM "acon"."${mapping.newTable}"
      `);
    }

    // =========================================================================
    // STEP 2: Extract Department 24 (ACON) Staff into acon.staff
    // =========================================================================
    console.log("\nStep 2: Extracting ACON staff from public.staff into acon.staff...");

    // Get ADMIN department ID from acon.departments
    const adminDeptRes = await client.query(`SELECT id FROM "acon"."departments" WHERE "code" = 'ADMIN' LIMIT 1`);
    const defaultAconDeptId = adminDeptRes.rows[0]?.id || 1;

    // Select latest active staff records belonging to department 'ACON'
    const aconStaffQuery = `
      SELECT DISTINCT ON (s.staff_id)
        s.staff_id,
        s.employee_code,
        s.user_id,
        s.name,
        TRIM(s.role) AS designation,
        s.phone,
        s.email,
        s.aadhar,
        s.pan,
        s.photo_url,
        s.status,
        s.employment_type,
        s.effective_date,
        s.created_at,
        s.salary,
        sal.basic_salary,
        sal.hra,
        sal.conveyance,
        sal.skill_allowance,
        sal.epf,
        sal.esi,
        sal.tds_percent,
        sal.bank_name,
        sal.account_number,
        sal.ifsc_code,
        sal.bank_account_name,
        hr.education_history,
        hr.mnc_registration_no
      FROM "public"."staff" s
      INNER JOIN "public"."staff_departments" sd ON s.staff_id = sd.staff_id AND sd.status = 'Active'
      INNER JOIN "public"."departments" d ON sd.department_id = d.id
      LEFT JOIN "public"."staff_salaries" sal ON s.staff_id = sal.staff_id AND s.version = sal.staff_version
      LEFT JOIN "public"."staff_hr_profiles" hr ON s.staff_id = hr.staff_id AND s.version = hr.staff_version
      WHERE d.name = 'ACON' AND s.active = true
      ORDER BY s.staff_id, s.version DESC;
    `;

    const staffRows = await client.query(aconStaffQuery);
    console.log(`  Found ${staffRows.rows.length} active staff records in ACON department.`);

    let codeIndex = 1;
    for (const s of staffRows.rows) {
      // Check if already in acon.staff
      const exists = await client.query(`
        SELECT staff_id FROM "acon"."staff" WHERE staff_id = $1 OR email = $2
      `, [s.staff_id, s.email]);

      if (exists.rows.length === 0) {
        const aconCode = `ACON-EMP-${String(codeIndex).padStart(3, "0")}`;
        const joiningDate = s.effective_date || (s.created_at ? new Date(s.created_at).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10));
        const isTeaching = /tutor|professor|instructor|lecturer/i.test(s.designation);
        const qual = Array.isArray(s.education_history) && s.education_history.length > 0
          ? (s.education_history[s.education_history.length - 1]?.degree || s.education_history[s.education_history.length - 1]?.course || null)
          : null;

        await client.query(`
          INSERT INTO "acon"."staff" (
            "staff_id",
            "employee_code",
            "user_id",
            "hospital_staff_id",
            "name",
            "designation",
            "faculty_type",
            "department_id",
            "rn_number",
            "highest_qualification",
            "phone",
            "email",
            "aadhar",
            "pan",
            "photo_url",
            "status",
            "employment_type",
            "joining_date",
            "salary",
            "basic_salary",
            "hra",
            "conveyance",
            "academic_allowance",
            "epf_deduct",
            "esi_deduct",
            "tds_percent",
            "bank_name",
            "account_number",
            "ifsc_code",
            "bank_account_name",
            "active"
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
            $11, $12, $13, $14, $15, $16, $17, $18, $19, $20,
            $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, true
          )
        `, [
          s.staff_id,
          aconCode,
          s.user_id || null,
          s.staff_id, // hospital_staff_id link
          s.name,
          s.designation || "Staff",
          isTeaching ? "Teaching" : "Administrative",
          defaultAconDeptId,
          s.mnc_registration_no || null,
          qual,
          s.phone || "",
          s.email || "",
          s.aadhar || "",
          s.pan || "",
          s.photo_url || null,
          s.status || "Active",
          s.employment_type || "Permanent",
          joiningDate,
          Number(s.salary) || 0,
          Number(s.basic_salary) || 0,
          Number(s.hra) || 0,
          Number(s.conveyance) || 0,
          Number(s.skill_allowance) || 0,
          Number(s.epf) > 0,
          Number(s.esi) > 0,
          Number(s.tds_percent) || 0,
          s.bank_name || null,
          s.account_number || null,
          s.ifsc_code || null,
          s.bank_account_name || s.name,
        ]);
        console.log(`  Migrated: ${s.name} (${s.designation}) -> ${aconCode}`);
        codeIndex++;
      } else {
        console.log(`  Skipped (already exists): ${s.name} (${s.staff_id})`);
      }
    }

    await client.query("COMMIT");
    console.log("\nPhase 2 Migration successfully committed!");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Phase 2 Migration failed. Rolled back changes.", err);
    throw err;
  } finally {
    client.release();
  }
}

// Self-executing if run directly
if (process.argv[1]?.endsWith("migrate-acon-phase2.ts")) {
  migrateAconPhase2()
    .then(() => {
      console.log("Phase 2 completed successfully.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("Migration script failed:", err);
      process.exit(1);
    });
}
