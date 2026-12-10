import { and, desc, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { AuthEnv } from "../auth.ts";
import { db } from "../db/client.ts";
import {
  departments,
  staff,
  staffDepartments,
  staffHrProfiles,
  staffSalaries,
  staffTransfers,
} from "../db/schema.ts";
import { aconDepartments, aconStaff } from "../db/schema-acon.ts";
import { requireAdminOrHr } from "./shared.ts";

let ensureTablePromise: Promise<void> | null = null;

/** Ensures `public.staff_transfers` and its indexes exist before querying or logging transfers. */
function ensureStaffTransfersTable(): Promise<void> {
  if (!ensureTablePromise) {
    ensureTablePromise = db
      .execute(sql`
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
          effectivedate TEXT NOT NULL DEFAULT CURRENT_DATE::text,
          dual_appointment BOOLEAN NOT NULL DEFAULT FALSE,
          remarks TEXT,
          transferred_by TEXT,
          created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_staff_transfers_hospital ON public.staff_transfers(hospital_staff_id);
        CREATE INDEX IF NOT EXISTS idx_staff_transfers_college ON public.staff_transfers(college_staff_id);
      `)
      .then(() => undefined)
      .catch((err) => {
        ensureTablePromise = null;
        throw err;
      });
  }
  return ensureTablePromise;
}

export const staffTransferRoutes = new Hono<AuthEnv>()
  /**
   * GET /api/hr/transfers
   * Returns complete history of inter-institutional transfers between Acme and ACON.
   */
  .get("/hr/transfers", async (c) => {
    await ensureStaffTransfersTable();
    const rows = await db
      .select()
      .from(staffTransfers)
      .orderBy(desc(staffTransfers.createdAt));

    return c.json(rows);
  })

  /**
   * POST /api/hr/transfers/hospital-to-college
   * Transfers a hospital employee to the Nursing College (ACON).
   */
  .post("/hr/transfers/hospital-to-college", requireAdminOrHr, async (c) => {
    await ensureStaffTransfersTable();
    const session = c.get("session");
    const body = await c.req.json();

    const schema = z.object({
      hospitalStaffId: z.number().int().positive("Select a valid hospital staff member"),
      designation: z.string().min(2, "Designation is required"),
      facultyType: z.enum(["Teaching", "Non-Teaching", "Administrative"]).default("Teaching"),
      collegeDepartmentId: z.number().int().positive().optional().nullable(),
      salary: z.coerce.number().default(0),
      basicSalary: z.coerce.number().default(0),
      hra: z.coerce.number().default(0),
      conveyance: z.coerce.number().default(0),
      academicAllowance: z.coerce.number().default(0),
      rnNumber: z.string().optional().nullable(),
      highestQualification: z.string().optional().nullable(),
      effectiveDate: z.string().min(8, "Effective date is required"),
      dualAppointment: z.boolean().default(false),
      remarks: z.string().optional().nullable(),
    });

    const parsed = schema.parse(body);

    // 1. Fetch current active hospital staff
    const [hospitalRecord] = await db
      .select({
        staffId: staff.staffId,
        version: staff.version,
        name: staff.name,
        role: staff.role,
        phone: staff.phone,
        email: staff.email,
        aadhar: staff.aadhar,
        pan: staff.pan,
        photoUrl: staff.photoUrl,
        departmentId: staffDepartments.departmentId,
        departmentName: departments.name,
        bankName: staffSalaries.bankName,
        accountNumber: staffSalaries.accountNumber,
        ifscCode: staffSalaries.ifscCode,
        bankAccountName: staffSalaries.bankAccountName,
        userId: staff.userId,
      })
      .from(staff)
      .leftJoin(
        staffDepartments,
        sql`${staff.staffId} = ${staffDepartments.staffId}
          AND ${staff.version} = ${staffDepartments.staffVersion}
          AND ${staffDepartments.status} = 'Active'`
      )
      .leftJoin(departments, eq(staffDepartments.departmentId, departments.id))
      .leftJoin(
        staffSalaries,
        sql`${staff.staffId} = ${staffSalaries.staffId} AND ${staff.version} = ${staffSalaries.staffVersion}`
      )
      .where(and(eq(staff.staffId, parsed.hospitalStaffId), eq(staff.active, true)))
      .limit(1);

    if (!hospitalRecord) {
      return c.json({ error: "Hospital staff member not found or is inactive" }, 404);
    }

    // 2. Fetch destination college department name if provided
    let toDeptName = "General Nursing";
    if (parsed.collegeDepartmentId) {
      const [cDept] = await db
        .select({ name: aconDepartments.name })
        .from(aconDepartments)
        .where(eq(aconDepartments.id, parsed.collegeDepartmentId))
        .limit(1);
      if (cDept) toDeptName = cDept.name;
    }

    // 3. Check if college staff record already exists
    const [existingCollege] = await db
      .select()
      .from(aconStaff)
      .where(
        sql`${aconStaff.hospitalStaffId} = ${parsed.hospitalStaffId} OR ${aconStaff.staffId} = ${parsed.hospitalStaffId}`
      )
      .limit(1);

    let targetCollegeStaffId: number;

    const totalSalary =
      parsed.salary ||
      parsed.basicSalary + parsed.hra + parsed.conveyance + parsed.academicAllowance;

    if (existingCollege) {
      targetCollegeStaffId = existingCollege.staffId;
      await db
        .update(aconStaff)
        .set({
          designation: parsed.designation,
          facultyType: parsed.facultyType,
          departmentId: parsed.collegeDepartmentId || null,
          salary: String(totalSalary),
          basicSalary: String(parsed.basicSalary),
          hra: String(parsed.hra),
          conveyance: String(parsed.conveyance),
          academicAllowance: String(parsed.academicAllowance),
          rnNumber: parsed.rnNumber || existingCollege.rnNumber,
          highestQualification: parsed.highestQualification || existingCollege.highestQualification,
          status: "Active",
          active: true,
          hospitalStaffId: parsed.hospitalStaffId,
          photoUrl: hospitalRecord.photoUrl || existingCollege.photoUrl,
        })
        .where(eq(aconStaff.staffId, targetCollegeStaffId));
    } else {
      // Compute next staffId
      const maxRes = await db
        .select({ maxId: sql<number>`coalesce(max(staff_id), 1000)` })
        .from(aconStaff);
      targetCollegeStaffId = Number(maxRes[0]?.maxId || 1000) + 1;

      const countRes = await db
        .select({ count: sql<number>`count(*)` })
        .from(aconStaff);
      const nextCode = `ACON-EMP-${String(Number(countRes[0]?.count || 0) + 1).padStart(3, "0")}`;

      await db.insert(aconStaff).values({
        staffId: targetCollegeStaffId,
        employeeCode: nextCode,
        hospitalStaffId: parsed.hospitalStaffId,
        userId: hospitalRecord.userId || null,
        name: hospitalRecord.name,
        designation: parsed.designation,
        facultyType: parsed.facultyType,
        departmentId: parsed.collegeDepartmentId || null,
        rnNumber: parsed.rnNumber || null,
        highestQualification: parsed.highestQualification || null,
        phone: hospitalRecord.phone,
        email: hospitalRecord.email,
        aadhar: hospitalRecord.aadhar || "",
        pan: hospitalRecord.pan || "",
        photoUrl: hospitalRecord.photoUrl || null,
        status: "Active",
        employmentType: "Permanent",
        joiningDate: parsed.effectiveDate,
        salary: String(totalSalary),
        basicSalary: String(parsed.basicSalary),
        hra: String(parsed.hra),
        conveyance: String(parsed.conveyance),
        academicAllowance: String(parsed.academicAllowance),
        bankName: hospitalRecord.bankName || null,
        accountNumber: hospitalRecord.accountNumber || null,
        ifscCode: hospitalRecord.ifscCode || null,
        bankAccountName: hospitalRecord.bankAccountName || hospitalRecord.name,
        active: true,
      });
    }

    // 4. Update Hospital status if not a dual appointment
    if (!parsed.dualAppointment) {
      await db
        .update(staff)
        .set({ status: "Resigned" })
        .where(eq(staff.staffId, parsed.hospitalStaffId));
    }

    // 5. Write Transfer Audit Log
    const [transferLog] = await db
      .insert(staffTransfers)
      .values({
        transferType: "HOSPITAL_TO_COLLEGE",
        hospitalStaffId: parsed.hospitalStaffId,
        collegeStaffId: targetCollegeStaffId,
        staffName: hospitalRecord.name,
        fromInstitution: "Acme Fertility & Healthcare Center",
        toInstitution: "Acme College of Nursing",
        fromDepartment: hospitalRecord.departmentName || "Hospital",
        toDepartment: toDeptName,
        fromDesignation: hospitalRecord.role,
        toDesignation: parsed.designation,
        effectiveDate: parsed.effectiveDate,
        dualAppointment: parsed.dualAppointment,
        remarks: parsed.remarks || null,
        transferredBy: session?.user?.name || session?.user?.email || "Admin",
      })
      .returning();

    return c.json({
      success: true,
      message: `Successfully transferred ${hospitalRecord.name} to Acme College of Nursing`,
      transfer: transferLog,
      collegeStaffId: targetCollegeStaffId,
    });
  })

  /**
   * POST /api/hr/transfers/college-to-hospital
   * Transfers a Nursing College faculty/staff member to Acme Hospital.
   */
  .post("/hr/transfers/college-to-hospital", requireAdminOrHr, async (c) => {
    await ensureStaffTransfersTable();
    const session = c.get("session");
    const body = await c.req.json();

    const schema = z.object({
      collegeStaffId: z.number().int().positive("Select a valid college staff member"),
      hospitalDepartmentId: z.number().int().positive("Select a valid hospital department"),
      role: z.string().min(2, "Hospital role/designation is required"),
      basicSalary: z.coerce.number().default(0),
      effectiveDate: z.string().min(8, "Effective date is required"),
      dualAppointment: z.boolean().default(false),
      remarks: z.string().optional().nullable(),
    });

    const parsed = schema.parse(body);

    // 1. Fetch college staff
    const [collegeRecord] = await db
      .select({
        id: aconStaff.id,
        staffId: aconStaff.staffId,
        employeeCode: aconStaff.employeeCode,
        hospitalStaffId: aconStaff.hospitalStaffId,
        name: aconStaff.name,
        designation: aconStaff.designation,
        departmentId: aconStaff.departmentId,
        departmentName: aconDepartments.name,
        phone: aconStaff.phone,
        email: aconStaff.email,
        aadhar: aconStaff.aadhar,
        pan: aconStaff.pan,
        photoUrl: aconStaff.photoUrl,
        bankName: aconStaff.bankName,
        accountNumber: aconStaff.accountNumber,
        ifscCode: aconStaff.ifscCode,
        bankAccountName: aconStaff.bankAccountName,
        userId: aconStaff.userId,
      })
      .from(aconStaff)
      .leftJoin(aconDepartments, eq(aconStaff.departmentId, aconDepartments.id))
      .where(eq(aconStaff.staffId, parsed.collegeStaffId))
      .limit(1);

    if (!collegeRecord) {
      return c.json({ error: "College staff member not found" }, 404);
    }

    // 2. Fetch destination hospital department
    const [hDept] = await db
      .select({ id: departments.id, name: departments.name })
      .from(departments)
      .where(eq(departments.id, parsed.hospitalDepartmentId))
      .limit(1);

    if (!hDept) {
      return c.json({ error: "Invalid hospital department" }, 400);
    }

    let targetHospitalStaffId = collegeRecord.hospitalStaffId;

    if (targetHospitalStaffId) {
      // Reinstate existing hospital record
      const [latestStaff] = await db
        .select()
        .from(staff)
        .where(eq(staff.staffId, targetHospitalStaffId))
        .orderBy(desc(staff.version))
        .limit(1);

      if (latestStaff) {
        const nextVersion = latestStaff.version + 1;

        // Deactivate older versions
        await db
          .update(staff)
          .set({ active: false })
          .where(eq(staff.staffId, targetHospitalStaffId));

        // Insert new active version
        await db.insert(staff).values({
          staffId: targetHospitalStaffId,
          version: nextVersion,
          employeeCode: latestStaff.employeeCode,
          name: collegeRecord.name,
          role: parsed.role,
          phone: collegeRecord.phone,
          email: collegeRecord.email,
          status: "Active",
          active: true,
          aadhar: collegeRecord.aadhar || latestStaff.aadhar,
          pan: collegeRecord.pan || latestStaff.pan,
          photoUrl: collegeRecord.photoUrl || latestStaff.photoUrl,
          userId: collegeRecord.userId || latestStaff.userId,
        });

        // Update department assignment
        await db.insert(staffDepartments).values({
          staffId: targetHospitalStaffId,
          staffVersion: nextVersion,
          departmentId: parsed.hospitalDepartmentId,
          status: "Active",
        });

        // Update salary
        await db.insert(staffSalaries).values({
          staffId: targetHospitalStaffId,
          staffVersion: nextVersion,
          basicSalary: String(parsed.basicSalary),
          bankName: collegeRecord.bankName || null,
          accountNumber: collegeRecord.accountNumber || null,
          ifscCode: collegeRecord.ifscCode || null,
          bankAccountName: collegeRecord.bankAccountName || collegeRecord.name,
        });
      }
    } else {
      // Create new hospital staff
      const maxStaffRes = await db
        .select({ maxId: sql<number>`coalesce(max(staff_id), 0)` })
        .from(staff);
      targetHospitalStaffId = Number(maxStaffRes[0]?.maxId || 0) + 1;

      const countRes = await db
        .select({ count: sql<number>`count(*)` })
        .from(staff);
      const nextEmpCode = `EMP-T${String(Number(countRes[0]?.count || 0) + 1).padStart(4, "0")}`;

      await db.insert(staff).values({
        staffId: targetHospitalStaffId,
        version: 1,
        employeeCode: nextEmpCode,
        name: collegeRecord.name,
        role: parsed.role,
        phone: collegeRecord.phone,
        email: collegeRecord.email,
        status: "Active",
        active: true,
        aadhar: collegeRecord.aadhar || "",
        pan: collegeRecord.pan || "",
        photoUrl: collegeRecord.photoUrl || null,
        userId: collegeRecord.userId || null,
      });

      await db.insert(staffDepartments).values({
        staffId: targetHospitalStaffId,
        staffVersion: 1,
        departmentId: parsed.hospitalDepartmentId,
        status: "Active",
      });

      await db.insert(staffSalaries).values({
        staffId: targetHospitalStaffId,
        staffVersion: 1,
        basicSalary: String(parsed.basicSalary),
        bankName: collegeRecord.bankName || null,
        accountNumber: collegeRecord.accountNumber || null,
        ifscCode: collegeRecord.ifscCode || null,
        bankAccountName: collegeRecord.bankAccountName || collegeRecord.name,
      });

      await db.insert(staffHrProfiles).values({
        staffId: targetHospitalStaffId,
        staffVersion: 1,
        dateOfJoining: parsed.effectiveDate,
      });

      // Link back in aconStaff
      await db
        .update(aconStaff)
        .set({ hospitalStaffId: targetHospitalStaffId })
        .where(eq(aconStaff.staffId, parsed.collegeStaffId));
    }

    // 3. Update College status if not a dual appointment
    if (!parsed.dualAppointment) {
      await db
        .update(aconStaff)
        .set({ status: "Resigned", active: false })
        .where(eq(aconStaff.staffId, parsed.collegeStaffId));
    }

    // 4. Write Transfer Audit Log
    const [transferLog] = await db
      .insert(staffTransfers)
      .values({
        transferType: "COLLEGE_TO_HOSPITAL",
        hospitalStaffId: targetHospitalStaffId,
        collegeStaffId: parsed.collegeStaffId,
        staffName: collegeRecord.name,
        fromInstitution: "Acme College of Nursing",
        toInstitution: "Acme Fertility & Healthcare Center",
        fromDepartment: collegeRecord.departmentName || "Nursing College",
        toDepartment: hDept.name,
        fromDesignation: collegeRecord.designation,
        toDesignation: parsed.role,
        effectiveDate: parsed.effectiveDate,
        dualAppointment: parsed.dualAppointment,
        remarks: parsed.remarks || null,
        transferredBy: session?.user?.name || session?.user?.email || "Admin",
      })
      .returning();

    return c.json({
      success: true,
      message: `Successfully transferred ${collegeRecord.name} to Acme Fertility & Healthcare Center`,
      transfer: transferLog,
      hospitalStaffId: targetHospitalStaffId,
    });
  });
