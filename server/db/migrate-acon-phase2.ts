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

    // Add faculty_staff_id to acon.subjects if not present
    await client.query(`
      DO $$ BEGIN
        IF to_regclass('"acon"."subjects"') IS NOT NULL THEN
          ALTER TABLE "acon"."subjects"
          ADD COLUMN IF NOT EXISTS "faculty_staff_id" INTEGER REFERENCES "acon"."staff"("staff_id") ON DELETE SET NULL;
        END IF;
      END $$;
    `);
    console.log("  acon.subjects faculty assignment column verified.");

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
