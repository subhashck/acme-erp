import { db } from "./client.ts";
import { sql } from "drizzle-orm";

export async function runStaffTransferMigration() {
  console.log("Running staff transfer table creation and ACON staff move...");

  // Ensure schemas exist before referencing public / acon tables
  await db.execute(sql`
    CREATE SCHEMA IF NOT EXISTS "public";
    CREATE SCHEMA IF NOT EXISTS "acon";
  `);

  // 1. Create staff_transfers table
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS public.staff_transfers (
      id SERIAL PRIMARY KEY,
      transfer_type TEXT NOT NULL,
      hospital_staff_id INTEGER,
      college_staff_id INTEGER,
      staff_name TEXT NOT NULL,
      from_institution TEXT NOT NULL,
      to_institution TEXT NOT NULL,
      from_department TEXT,
      to_department TEXT,
      from_designation TEXT,
      to_designation TEXT,
      effectiveDate TEXT NOT NULL DEFAULT CURRENT_DATE::text,
      dual_appointment BOOLEAN NOT NULL DEFAULT FALSE,
      remarks TEXT,
      transferred_by TEXT,
      created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_staff_transfers_hospital ON public.staff_transfers(hospital_staff_id);
    CREATE INDEX IF NOT EXISTS idx_staff_transfers_college ON public.staff_transfers(college_staff_id);
  `);

  // 2. Identify staff under dept ACON in public.staff
  const aconDeptRes = await db.execute(sql`
    SELECT id, name FROM public.departments WHERE name ILIKE '%acon%' LIMIT 1;
  `);
  const aconDeptId = aconDeptRes.rows[0]?.id;

  if (aconDeptId) {
    const aconStaffRows = await db.execute(sql`
      SELECT DISTINCT s.staff_id, s.name, s.role, s.employee_code, s.phone, s.email, d.name as dept_name
      FROM public.staff s
      JOIN public.staff_departments sd ON sd.staff_id = s.staff_id AND sd.staff_version = s.version
      JOIN public.departments d ON d.id = sd.department_id
      WHERE sd.department_id = ${aconDeptId} AND s.status = 'Active'
    `);

    console.log(`Found ${aconStaffRows.rows.length} active staff in dept ACON in public.staff.`);

    for (const row of aconStaffRows.rows as any[]) {
      const hStaffId = row.staff_id;
      console.log(`Moving staff ${hStaffId} (${row.name}) to Nursing College...`);

      // 1. Check if already in acon.staff
      const existingCollegeStaff = await db.execute(sql`
        SELECT staff_id, name, designation, department_id, employee_code
        FROM acon.staff
        WHERE hospital_staff_id = ${hStaffId} OR staff_id = ${hStaffId}
        LIMIT 1;
      `);

      let collegeStaffId = existingCollegeStaff.rows[0]?.staff_id;
      let collegeDesignation = existingCollegeStaff.rows[0]?.designation || row.role;

      if (!collegeStaffId) {
        // Compute next staffId
        const maxRes = await db.execute(sql`SELECT coalesce(max(staff_id), 1000) as max_id FROM acon.staff`);
        collegeStaffId = Number(maxRes.rows[0]?.max_id || 1000) + 1;
        const countRes = await db.execute(sql`SELECT count(*) as cnt FROM acon.staff`);
        const nextCode = `ACON-EMP-${String(Number(countRes.rows[0]?.cnt || 0) + 1).padStart(3, "0")}`;

        await db.execute(sql`
          INSERT INTO acon.staff (
            staff_id, employee_code, hospital_staff_id, name, designation, faculty_type,
            phone, email, status, active, joining_date
          ) VALUES (
            ${collegeStaffId}, ${nextCode}, ${hStaffId}, ${row.name}, ${row.role}, 'Administrative',
            ${row.phone}, ${row.email}, 'Active', true, CURRENT_DATE::text
          )
        `);
      } else {
        // Ensure active in acon.staff
        await db.execute(sql`
          UPDATE acon.staff
          SET status = 'Active', active = true, hospital_staff_id = ${hStaffId}
          WHERE staff_id = ${collegeStaffId}
        `);
      }

      // 2. Mark as Resigned (Transferred to College) in public.staff
      await db.execute(sql`
        UPDATE public.staff
        SET status = 'Resigned'
        WHERE staff_id = ${hStaffId}
      `);

      // 3. Log into public.staff_transfers
      await db.execute(sql`
        INSERT INTO public.staff_transfers (
          transfer_type, hospital_staff_id, college_staff_id, staff_name,
          from_institution, to_institution, from_department, to_department,
          from_designation, to_designation, effectivedate, dual_appointment,
          remarks, transferred_by
        ) VALUES (
          'HOSPITAL_TO_COLLEGE', ${hStaffId}, ${collegeStaffId}, ${row.name},
          'Acme Fertility & Healthcare Center', 'Acme College of Nursing', 'ACON', 'Administrative / Support',
          ${row.role}, ${collegeDesignation}, CURRENT_DATE::text, false,
          'Department ACON staff moved to Acme College of Nursing', 'system_migration'
        )
      `);
    }
  }

  console.log("Migration completed successfully.");
}

if (import.meta.url.endsWith(process.argv[1]) || process.argv[1]?.includes("migrate-acon-staff-transfer")) {
  runStaffTransferMigration()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
