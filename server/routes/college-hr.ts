import { and, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { AuthEnv } from "../auth.ts";
import { auth } from "../auth.ts";
import { db } from "../db/client.ts";
import {
  aconDepartments,
  aconStaff,
  aconRosters,
  aconLeaveRequests,
  aconPayslips,
  aconAttendance,
} from "../db/schema-acon.ts";
import {
  bankAccounts,
  nursingCourses,
  nursingBatches,
  nursingSubjects,
  user,
} from "../db/schema.ts";
import {
  getCurrentStaff,
  isManagementApprover,
  requireCollegeAccess,
} from "./shared.ts";
import { createAconSchemaAndTables } from "../db/setup-acon-db.ts";

let aconTablesInitialized = false;
let aconInitPromise: Promise<void> | null = null;
export async function ensureAconTablesExist() {
  if (aconTablesInitialized) return;
  if (!aconInitPromise) {
    aconInitPromise = createAconSchemaAndTables()
      .then(() => {
        aconTablesInitialized = true;
      })
      .catch((err) => {
        aconInitPromise = null;
        console.error("Failed to initialize ACON tables:", err);
      });
  }
  await aconInitPromise;
}

// ---------------------------------------------------------------------------
// Helpers & Permissions
// ---------------------------------------------------------------------------

/** Get current user's authenticated ACON staff record (if any) */
export async function getCurrentAconStaff(c: any) {
  const session = c.get("session") || (await auth.api.getSession({ headers: c.req.raw.headers }));
  const userId = session?.user?.id;
  const userEmail = session?.user?.email?.trim().toLowerCase();
  if (!userId && !userEmail) return null;

  const [row] = await db
    .select()
    .from(aconStaff)
    .where(
      and(
        eq(aconStaff.active, true),
        sql`(${aconStaff.userId} = ${userId ?? null} OR lower(${aconStaff.email}) = ${userEmail ?? null})`
      )
    )
    .limit(1);

  return row || null;
}

/** Check if requester is ACON Principal, Admin, or College Authority */
export async function isAconAuthority(c: any): Promise<boolean> {
  const session = c.get("session") || (await auth.api.getSession({ headers: c.req.raw.headers }));
  const role = (session?.user?.role || "").trim().toLowerCase();
  if (role === "admin" || role === "acon" || role === "acon_principal") return true;

  const staff = await getCurrentAconStaff(c);
  if (staff && /principal|vice principal|director/i.test(staff.designation)) return true;

  return false;
}

/** Check if requester is Accounts or Management Approver */
export async function isAconPayrollAuthority(c: any): Promise<boolean> {
  const session = c.get("session") || (await auth.api.getSession({ headers: c.req.raw.headers }));
  const role = (session?.user?.role || "").trim().toLowerCase();
  if (role === "admin" || role === "accounts" || role === "acon_principal") return true;

  if (await isManagementApprover(c)) return true;

  const staff = await getCurrentAconStaff(c);
  if (staff && /principal/i.test(staff.designation)) return true;

  return false;
}

export const collegeHrRoutes = new Hono<AuthEnv>()
  .use("/college/hr/*", async (c, next) => {
    await ensureAconTablesExist();
    return next();
  })
  .use("/college/hr/*", requireCollegeAccess)

  // =========================================================================
  // 1. Academic Departments
  // =========================================================================
  .get("/college/hr/departments", async (c) => {
    const rows = await db
      .select({
        id: aconDepartments.id,
        code: aconDepartments.code,
        name: aconDepartments.name,
        description: aconDepartments.description,
        headStaffId: aconDepartments.headStaffId,
        active: aconDepartments.active,
        createdAt: aconDepartments.createdAt,
      })
      .from(aconDepartments)
      .where(eq(aconDepartments.active, true))
      .orderBy(aconDepartments.name);

    return c.json(rows);
  })

  .post("/college/hr/departments", async (c) => {
    if (!(await isAconAuthority(c))) {
      return c.json({ error: "Only College Principal or Admin can manage departments." }, 403);
    }
    const body = await c.req.json();
    const schema = z.object({
      code: z.string().min(2),
      name: z.string().min(2),
      description: z.string().optional(),
      headStaffId: z.number().optional().nullable(),
    });
    const parsed = schema.parse(body);

    const [row] = await db
      .insert(aconDepartments)
      .values({
        code: parsed.code.trim().toUpperCase(),
        name: parsed.name.trim(),
        description: parsed.description?.trim() || null,
        headStaffId: parsed.headStaffId ?? null,
      })
      .returning();

    return c.json(row, 201);
  })

  // =========================================================================
  // 2. Faculty & Staff Directory
  // =========================================================================
  .get("/college/hr/faculty", async (c) => {
    const search = c.req.query("search")?.trim().toLowerCase();
    const departmentId = c.req.query("departmentId");
    const facultyType = c.req.query("facultyType");
    const status = c.req.query("status") || "Active";
    const page = Math.max(1, parseInt(c.req.query("page") ?? "1", 10));
    const pageSize = Math.min(100, Math.max(1, parseInt(c.req.query("pageSize") ?? "20", 10)));

    let query = db
      .select({
        id: aconStaff.id,
        staffId: aconStaff.staffId,
        employeeCode: aconStaff.employeeCode,
        name: aconStaff.name,
        designation: aconStaff.designation,
        facultyType: aconStaff.facultyType,
        departmentId: aconStaff.departmentId,
        departmentName: aconDepartments.name,
        rnNumber: aconStaff.rnNumber,
        rmNumber: aconStaff.rmNumber,
        highestQualification: aconStaff.highestQualification,
        incTeacherCode: aconStaff.incTeacherCode,
        teachingExperienceYears: aconStaff.teachingExperienceYears,
        phone: aconStaff.phone,
        email: aconStaff.email,
        status: aconStaff.status,
        employmentType: aconStaff.employmentType,
        joiningDate: aconStaff.joiningDate,
        salary: aconStaff.salary,
        basicSalary: aconStaff.basicSalary,
        hospitalStaffId: aconStaff.hospitalStaffId,
        photoUrl: aconStaff.photoUrl,
        active: aconStaff.active,
      })
      .from(aconStaff)
      .leftJoin(aconDepartments, eq(aconStaff.departmentId, aconDepartments.id))
      .$dynamic();

    const conditions: any[] = [];
    if (status !== "all") {
      conditions.push(eq(aconStaff.status, status));
    }
    if (departmentId) {
      conditions.push(eq(aconStaff.departmentId, parseInt(departmentId, 10)));
    }
    if (facultyType && facultyType !== "all") {
      conditions.push(eq(aconStaff.facultyType, facultyType));
    }
    if (search) {
      conditions.push(
        or(
          ilike(aconStaff.name, `%${search}%`),
          ilike(aconStaff.employeeCode, `%${search}%`),
          ilike(aconStaff.designation, `%${search}%`),
          ilike(aconStaff.email, `%${search}%`)
        )
      );
    }

    if (conditions.length > 0) {
      query = query.where(and(...conditions));
    }

    const allRows = await query.orderBy(aconStaff.name);
    const totalRecords = allRows.length;
    const totalPages = Math.ceil(totalRecords / pageSize);
    const paginated = allRows.slice((page - 1) * pageSize, page * pageSize);

    return c.json({
      data: paginated,
      pagination: {
        page,
        pageSize,
        totalRecords,
        totalPages,
      },
    });
  })

  // 360° Faculty Profile
  .get("/college/hr/faculty/:id", async (c) => {
    const staffId = parseInt(c.req.param("id"), 10);
    if (!staffId || isNaN(staffId)) {
      return c.json({ error: "Invalid faculty ID" }, 400);
    }

    const [faculty] = await db
      .select({
        id: aconStaff.id,
        staffId: aconStaff.staffId,
        employeeCode: aconStaff.employeeCode,
        name: aconStaff.name,
        designation: aconStaff.designation,
        facultyType: aconStaff.facultyType,
        departmentId: aconStaff.departmentId,
        departmentName: aconDepartments.name,
        departmentCode: aconDepartments.code,
        rnNumber: aconStaff.rnNumber,
        rmNumber: aconStaff.rmNumber,
        nursingCouncilState: aconStaff.nursingCouncilState,
        highestQualification: aconStaff.highestQualification,
        incTeacherCode: aconStaff.incTeacherCode,
        teachingExperienceYears: aconStaff.teachingExperienceYears,
        phone: aconStaff.phone,
        email: aconStaff.email,
        aadhar: aconStaff.aadhar,
        pan: aconStaff.pan,
        photoUrl: aconStaff.photoUrl,
        status: aconStaff.status,
        employmentType: aconStaff.employmentType,
        joiningDate: aconStaff.joiningDate,
        confirmationDate: aconStaff.confirmationDate,
        salary: aconStaff.salary,
        basicSalary: aconStaff.basicSalary,
        hra: aconStaff.hra,
        conveyance: aconStaff.conveyance,
        academicAllowance: aconStaff.academicAllowance,
        epfDeduct: aconStaff.epfDeduct,
        esiDeduct: aconStaff.esiDeduct,
        tdsPercent: aconStaff.tdsPercent,
        bankName: aconStaff.bankName,
        accountNumber: aconStaff.accountNumber,
        ifscCode: aconStaff.ifscCode,
        bankAccountName: aconStaff.bankAccountName,
        hospitalStaffId: aconStaff.hospitalStaffId,
        active: aconStaff.active,
        createdAt: aconStaff.createdAt,
      })
      .from(aconStaff)
      .leftJoin(aconDepartments, eq(aconStaff.departmentId, aconDepartments.id))
      .where(eq(aconStaff.staffId, staffId))
      .limit(1);

    if (!faculty) {
      return c.json({ error: "Faculty member not found" }, 404);
    }

    // Assigned Subjects in Curriculum
    const assignedSubjects = await db
      .select({
        id: nursingSubjects.id,
        code: nursingSubjects.code,
        name: nursingSubjects.name,
        year: nursingSubjects.year,
        semester: nursingSubjects.semester,
        courseId: nursingSubjects.courseId,
        courseName: nursingCourses.name,
      })
      .from(nursingSubjects)
      .leftJoin(nursingCourses, eq(nursingSubjects.courseId, nursingCourses.id))
      .where(sql`${nursingSubjects.id} IN (
        SELECT id FROM "acon"."subjects" WHERE faculty_staff_id = ${staffId}
      )`);

    // Recent duty rosters (last 30)
    const recentRosters = await db
      .select()
      .from(aconRosters)
      .where(eq(aconRosters.staffId, staffId))
      .orderBy(desc(aconRosters.date))
      .limit(30);

    // Recent leave requests
    const recentLeaves = await db
      .select()
      .from(aconLeaveRequests)
      .where(eq(aconLeaveRequests.staffId, staffId))
      .orderBy(desc(aconLeaveRequests.startDate))
      .limit(15);

    // Recent payslips
    const recentPayslips = await db
      .select()
      .from(aconPayslips)
      .where(eq(aconPayslips.staffId, staffId))
      .orderBy(desc(aconPayslips.month))
      .limit(12);

    return c.json({
      faculty,
      assignedSubjects,
      recentRosters,
      recentLeaves,
      recentPayslips,
    });
  })

  // Onboard New Faculty / Staff
  .post("/college/hr/faculty", async (c) => {
    if (!(await isAconAuthority(c))) {
      return c.json({ error: "Forbidden: Only College Principal or Admin can onboard faculty." }, 403);
    }
    const body = await c.req.json();
    const schema = z.object({
      name: z.string().min(2),
      designation: z.string().min(2),
      facultyType: z.enum(["Teaching", "Non-Teaching", "Administrative"]).default("Teaching"),
      departmentId: z.number().int().positive().optional().nullable(),
      rnNumber: z.string().optional().nullable(),
      rmNumber: z.string().optional().nullable(),
      nursingCouncilState: z.string().optional().nullable(),
      highestQualification: z.string().optional().nullable(),
      incTeacherCode: z.string().optional().nullable(),
      teachingExperienceYears: z.coerce.number().optional().default(0),
      phone: z.string().min(5),
      email: z.string().email(),
      aadhar: z.string().optional().default(""),
      pan: z.string().optional().default(""),
      photoUrl: z.string().optional().nullable(),
      status: z.string().default("Active"),
      employmentType: z.string().default("Permanent"),
      joiningDate: z.string().min(8),
      salary: z.coerce.number().default(0),
      basicSalary: z.coerce.number().default(0),
      hra: z.coerce.number().default(0),
      conveyance: z.coerce.number().default(0),
      academicAllowance: z.coerce.number().default(0),
      epfDeduct: z.boolean().default(true),
      esiDeduct: z.boolean().default(true),
      tdsPercent: z.coerce.number().default(0),
      bankName: z.string().optional().nullable(),
      accountNumber: z.string().optional().nullable(),
      ifscCode: z.string().optional().nullable(),
      bankAccountName: z.string().optional().nullable(),
      hospitalStaffId: z.number().int().positive().optional().nullable(),
    });

    const parsed = schema.parse(body);

    // Compute next staffId
    const maxStaffRes = await db
      .select({ maxId: sql<number>`coalesce(max(staff_id), 0)` })
      .from(aconStaff);
    const nextStaffId = Math.max(1001, (maxStaffRes[0]?.maxId || 0) + 1);

    // Compute next employeeCode
    const countRes = await db
      .select({ count: sql<number>`count(*)` })
      .from(aconStaff);
    const nextCode = `ACON-EMP-${String(Number(countRes[0]?.count || 0) + 1).padStart(3, "0")}`;

    const [created] = await db
      .insert(aconStaff)
      .values({
        staffId: nextStaffId,
        employeeCode: nextCode,
        name: parsed.name.trim(),
        designation: parsed.designation.trim(),
        facultyType: parsed.facultyType,
        departmentId: parsed.departmentId || null,
        rnNumber: parsed.rnNumber || null,
        rmNumber: parsed.rmNumber || null,
        nursingCouncilState: parsed.nursingCouncilState || "Manipur",
        highestQualification: parsed.highestQualification || null,
        incTeacherCode: parsed.incTeacherCode || null,
        teachingExperienceYears: String(parsed.teachingExperienceYears),
        phone: parsed.phone.trim(),
        email: parsed.email.trim().toLowerCase(),
        aadhar: parsed.aadhar,
        pan: parsed.pan,
        photoUrl: parsed.photoUrl || null,
        status: parsed.status,
        employmentType: parsed.employmentType,
        joiningDate: parsed.joiningDate,
        salary: String(parsed.salary),
        basicSalary: String(parsed.basicSalary),
        hra: String(parsed.hra),
        conveyance: String(parsed.conveyance),
        academicAllowance: String(parsed.academicAllowance),
        epfDeduct: parsed.epfDeduct,
        esiDeduct: parsed.esiDeduct,
        tdsPercent: String(parsed.tdsPercent),
        bankName: parsed.bankName || null,
        accountNumber: parsed.accountNumber || null,
        ifscCode: parsed.ifscCode || null,
        bankAccountName: parsed.bankAccountName || parsed.name.trim(),
        hospitalStaffId: parsed.hospitalStaffId || null,
      })
      .returning();

    return c.json(created, 201);
  })

  // Update Faculty Profile
  .put("/college/hr/faculty/:id", async (c) => {
    if (!(await isAconAuthority(c))) {
      return c.json({ error: "Forbidden: Only College Principal or Admin can update faculty." }, 403);
    }
    const staffId = parseInt(c.req.param("id"), 10);
    const body = await c.req.json();

    const [updated] = await db
      .update(aconStaff)
      .set({
        name: body.name?.trim(),
        designation: body.designation?.trim(),
        facultyType: body.facultyType,
        departmentId: body.departmentId ?? undefined,
        rnNumber: body.rnNumber,
        rmNumber: body.rmNumber,
        nursingCouncilState: body.nursingCouncilState,
        highestQualification: body.highestQualification,
        incTeacherCode: body.incTeacherCode,
        teachingExperienceYears: body.teachingExperienceYears ? String(body.teachingExperienceYears) : undefined,
        phone: body.phone?.trim(),
        email: body.email?.trim().toLowerCase(),
        aadhar: body.aadhar,
        pan: body.pan,
        photoUrl: body.photoUrl,
        status: body.status,
        employmentType: body.employmentType,
        joiningDate: body.joiningDate,
        confirmationDate: body.confirmationDate,
        salary: body.salary != null ? String(body.salary) : undefined,
        basicSalary: body.basicSalary != null ? String(body.basicSalary) : undefined,
        hra: body.hra != null ? String(body.hra) : undefined,
        conveyance: body.conveyance != null ? String(body.conveyance) : undefined,
        academicAllowance: body.academicAllowance != null ? String(body.academicAllowance) : undefined,
        epfDeduct: body.epfDeduct != null ? Boolean(body.epfDeduct) : undefined,
        esiDeduct: body.esiDeduct != null ? Boolean(body.esiDeduct) : undefined,
        tdsPercent: body.tdsPercent != null ? String(body.tdsPercent) : undefined,
        bankName: body.bankName,
        accountNumber: body.accountNumber,
        ifscCode: body.ifscCode,
        bankAccountName: body.bankAccountName,
        hospitalStaffId: body.hospitalStaffId,
      })
      .where(eq(aconStaff.staffId, staffId))
      .returning();

    if (!updated) {
      return c.json({ error: "Faculty member not found" }, 404);
    }

    return c.json(updated);
  })

  // Assign Faculty to Subjects
  .post("/college/hr/faculty/:id/assign-subjects", async (c) => {
    if (!(await isAconAuthority(c))) {
      return c.json({ error: "Forbidden: Only College Principal or Admin can assign faculty to subjects." }, 403);
    }
    const staffId = parseInt(c.req.param("id"), 10);
    const body = await c.req.json();
    const schema = z.object({ subjectIds: z.array(z.number().int().positive()) });
    const { subjectIds } = schema.parse(body);

    // Unassign old subjects
    await db.execute(sql`
      UPDATE "acon"."subjects" 
      SET faculty_staff_id = NULL 
      WHERE faculty_staff_id = ${staffId}
    `);

    // Assign new subjects
    if (subjectIds.length > 0) {
      await db.execute(sql`
        UPDATE "acon"."subjects" 
        SET faculty_staff_id = ${staffId} 
        WHERE id IN (${sql.raw(subjectIds.join(","))})
      `);
    }

    return c.json({ success: true, assignedSubjectIds: subjectIds });
  })

  // =========================================================================
  // 3. Academic Duty Rostering
  // =========================================================================
  .get("/college/hr/roster", async (c) => {
    const startDate = c.req.query("startDate");
    const endDate = c.req.query("endDate");
    const staffId = c.req.query("staffId");
    const departmentId = c.req.query("departmentId");
    const dutyType = c.req.query("dutyType");

    let query = db
      .select({
        id: aconRosters.id,
        staffId: aconRosters.staffId,
        staffName: aconStaff.name,
        staffDesignation: aconStaff.designation,
        departmentName: aconDepartments.name,
        date: aconRosters.date,
        dutyType: aconRosters.dutyType,
        subjectId: aconRosters.subjectId,
        batchId: aconRosters.batchId,
        hospitalWard: aconRosters.hospitalWard,
        startTime: aconRosters.startTime,
        endTime: aconRosters.endTime,
        roomOrLab: aconRosters.roomOrLab,
        notes: aconRosters.notes,
        createdAt: aconRosters.createdAt,
      })
      .from(aconRosters)
      .innerJoin(aconStaff, eq(aconRosters.staffId, aconStaff.staffId))
      .leftJoin(aconDepartments, eq(aconStaff.departmentId, aconDepartments.id))
      .$dynamic();

    const conditions: any[] = [];
    if (startDate) conditions.push(sql`${aconRosters.date} >= ${startDate}`);
    if (endDate) conditions.push(sql`${aconRosters.date} <= ${endDate}`);
    if (staffId) conditions.push(eq(aconRosters.staffId, parseInt(staffId, 10)));
    if (departmentId) conditions.push(eq(aconStaff.departmentId, parseInt(departmentId, 10)));
    if (dutyType && dutyType !== "all") conditions.push(eq(aconRosters.dutyType, dutyType));

    if (conditions.length > 0) {
      query = query.where(and(...conditions));
    }

    const rows = await query.orderBy(aconRosters.date, aconRosters.startTime);
    return c.json(rows);
  })

  .post("/college/hr/roster", async (c) => {
    if (!(await isAconAuthority(c))) {
      return c.json({ error: "Only College Principal or designated coordinators can schedule rosters." }, 403);
    }
    const body = await c.req.json();
    const schema = z.object({
      staffId: z.number().int().positive(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      dutyType: z.enum([
        "Theory Lecture",
        "Skill Lab",
        "Hospital Clinical Ward",
        "Exam Invigilation",
        "Weekly Off",
      ]),
      subjectId: z.number().int().positive().optional().nullable(),
      batchId: z.number().int().positive().optional().nullable(),
      hospitalWard: z.string().optional().nullable(),
      startTime: z.string().default("09:00"),
      endTime: z.string().default("16:00"),
      roomOrLab: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
    });

    const parsed = schema.parse(body);

    const [row] = await db
      .insert(aconRosters)
      .values({
        staffId: parsed.staffId,
        date: parsed.date,
        dutyType: parsed.dutyType,
        subjectId: parsed.subjectId || null,
        batchId: parsed.batchId || null,
        hospitalWard: parsed.hospitalWard || null,
        startTime: parsed.startTime,
        endTime: parsed.endTime,
        roomOrLab: parsed.roomOrLab || null,
        notes: parsed.notes || null,
      })
      .returning();

    return c.json(row, 201);
  })

  .delete("/college/hr/roster/:id", async (c) => {
    if (!(await isAconAuthority(c))) {
      return c.json({ error: "Forbidden: Only College Principal or Admin can delete roster sessions." }, 403);
    }
    const id = parseInt(c.req.param("id"), 10);
    await db.delete(aconRosters).where(eq(aconRosters.id, id));
    return c.json({ success: true, deletedId: id });
  })

  // =========================================================================
  // 4. Leave Management & Academic Approvals
  // =========================================================================
  .get("/college/hr/leaves", async (c) => {
    const status = c.req.query("status");
    const leaveType = c.req.query("leaveType");
    const currentAcon = await getCurrentAconStaff(c);
    const isAuthority = await isAconAuthority(c);

    let query = db
      .select({
        id: aconLeaveRequests.id,
        requestNo: aconLeaveRequests.requestNo,
        staffId: aconLeaveRequests.staffId,
        staffName: aconStaff.name,
        staffDesignation: aconStaff.designation,
        departmentName: aconDepartments.name,
        leaveType: aconLeaveRequests.leaveType,
        startDate: aconLeaveRequests.startDate,
        endDate: aconLeaveRequests.endDate,
        isHalfDay: aconLeaveRequests.isHalfDay,
        reason: aconLeaveRequests.reason,
        substituteStaffId: aconLeaveRequests.substituteStaffId,
        status: aconLeaveRequests.status,
        reviewerNote: aconLeaveRequests.reviewerNote,
        hodReviewedAt: aconLeaveRequests.hodReviewedAt,
        principalReviewedAt: aconLeaveRequests.principalReviewedAt,
        createdAt: aconLeaveRequests.createdAt,
      })
      .from(aconLeaveRequests)
      .innerJoin(aconStaff, eq(aconLeaveRequests.staffId, aconStaff.staffId))
      .leftJoin(aconDepartments, eq(aconStaff.departmentId, aconDepartments.id))
      .$dynamic();

    const conditions: any[] = [];
    if (!isAuthority) {
      if (!currentAcon) return c.json([]);
      // Regular faculty only sees their own leaves
      conditions.push(eq(aconLeaveRequests.staffId, currentAcon.staffId));
    }
    if (status && status !== "all") {
      conditions.push(eq(aconLeaveRequests.status, status));
    }
    if (leaveType && leaveType !== "all") {
      conditions.push(eq(aconLeaveRequests.leaveType, leaveType));
    }

    if (conditions.length > 0) {
      query = query.where(and(...conditions));
    }

    const rows = await query.orderBy(desc(aconLeaveRequests.createdAt));
    return c.json(rows);
  })

  .post("/college/hr/leaves", async (c) => {
    const body = await c.req.json();
    const currentAcon = await getCurrentAconStaff(c);
    const isAuthority = await isAconAuthority(c);

    const schema = z.object({
      staffId: z.number().int().positive().optional(),
      leaveType: z.enum([
        "Casual",
        "Medical",
        "Summer Vacation",
        "Winter Vacation",
        "Study Leave",
        "Exam Duty Leave",
      ]),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      isHalfDay: z.boolean().default(false),
      reason: z.string().min(3),
      substituteStaffId: z.number().int().positive().optional().nullable(),
    });

    const parsed = schema.parse(body);
    const effectiveStaffId = isAuthority && parsed.staffId ? parsed.staffId : currentAcon?.staffId;
    if (!effectiveStaffId) {
      return c.json({ error: "Employee identification required to apply for leave." }, 400);
    }

    // Generate request number
    const countRes = await db
      .select({ count: sql<number>`count(*)` })
      .from(aconLeaveRequests);
    const year = new Date().getFullYear();
    const requestNo = `LV-ACON-${year}-${String(Number(countRes[0]?.count || 0) + 1).padStart(4, "0")}`;

    const [row] = await db
      .insert(aconLeaveRequests)
      .values({
        requestNo,
        staffId: effectiveStaffId,
        leaveType: parsed.leaveType,
        startDate: parsed.startDate,
        endDate: parsed.endDate,
        isHalfDay: parsed.isHalfDay,
        reason: parsed.reason.trim(),
        substituteStaffId: parsed.substituteStaffId || null,
        status: "Pending",
      })
      .returning();

    return c.json(row, 201);
  })

  // Review & Approval Action (HOD or Principal)
  .post("/college/hr/leaves/:id/review", async (c) => {
    if (!(await isAconAuthority(c))) {
      return c.json({ error: "Forbidden: Only College Principal, HOD, or Admin can review leaves." }, 403);
    }
    const id = parseInt(c.req.param("id"), 10);
    const session = c.get("session") || (await auth.api.getSession({ headers: c.req.raw.headers }));
    const body = await c.req.json();
    const schema = z.object({
      action: z.enum(["HOD_APPROVE", "PRINCIPAL_APPROVE", "REJECT"]),
      reviewerNote: z.string().optional(),
    });
    const { action, reviewerNote } = schema.parse(body);

    const targetStatus =
      action === "PRINCIPAL_APPROVE"
        ? "Principal Approved"
        : action === "HOD_APPROVE"
        ? "HOD Approved"
        : "Rejected";

    const updateSet: any = {
      status: targetStatus,
      reviewerNote: reviewerNote || null,
      reviewedById: session?.user?.id || null,
    };

    if (action === "HOD_APPROVE") updateSet.hodReviewedAt = new Date();
    if (action === "PRINCIPAL_APPROVE") updateSet.principalReviewedAt = new Date();

    const [updated] = await db
      .update(aconLeaveRequests)
      .set(updateSet)
      .where(eq(aconLeaveRequests.id, id))
      .returning();

    if (!updated) {
      return c.json({ error: "Leave request not found" }, 404);
    }

    return c.json(updated);
  })

  // =========================================================================
  // 5. Hybrid Biometric Attendance & Muster
  // =========================================================================
  .get("/college/hr/attendance", async (c) => {
    const targetDate = c.req.query("date") || new Date().toISOString().slice(0, 10);
    const departmentId = c.req.query("departmentId");

    // All active faculty
    let facultyQuery = db
      .select({
        staffId: aconStaff.staffId,
        employeeCode: aconStaff.employeeCode,
        name: aconStaff.name,
        designation: aconStaff.designation,
        departmentId: aconStaff.departmentId,
        departmentName: aconDepartments.name,
      })
      .from(aconStaff)
      .leftJoin(aconDepartments, eq(aconStaff.departmentId, aconDepartments.id))
      .where(eq(aconStaff.active, true))
      .$dynamic();

    if (departmentId) {
      facultyQuery = facultyQuery.where(eq(aconStaff.departmentId, parseInt(departmentId, 10)));
    }
    const facultyList = await facultyQuery.orderBy(aconStaff.name);

    // Punch logs for date
    const attendanceLogs = await db
      .select()
      .from(aconAttendance)
      .where(eq(aconAttendance.date, targetDate));

    const logMap = new Map<number, any>();
    attendanceLogs.forEach((l) => logMap.set(l.staffId, l));

    const result = facultyList.map((f) => {
      const log = logMap.get(f.staffId);
      return {
        ...f,
        date: targetDate,
        attendanceId: log?.id || null,
        checkIn: log?.checkIn || null,
        checkOut: log?.checkOut || null,
        status: log?.status || "Absent",
        source: log?.source || "None",
        reconciliationNotes: log?.reconciliationNotes || null,
      };
    });

    return c.json(result);
  })

  // Manual reconciliation
  .post("/college/hr/attendance/reconcile", async (c) => {
    if (!(await isAconAuthority(c))) {
      return c.json({ error: "Only College Principal or Admin can reconcile attendance." }, 403);
    }
    const session = c.get("session") || (await auth.api.getSession({ headers: c.req.raw.headers }));
    const body = await c.req.json();
    const schema = z.object({
      staffId: z.number().int().positive(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      status: z.enum(["Present", "Absent", "Half Day", "On Field Duty", "On Leave"]),
      checkIn: z.string().optional().nullable(),
      checkOut: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
    });
    const parsed = schema.parse(body);

    const existing = await db
      .select()
      .from(aconAttendance)
      .where(and(eq(aconAttendance.staffId, parsed.staffId), eq(aconAttendance.date, parsed.date)))
      .limit(1);

    if (existing.length > 0) {
      const [updated] = await db
        .update(aconAttendance)
        .set({
          status: parsed.status,
          checkIn: parsed.checkIn || existing[0].checkIn,
          checkOut: parsed.checkOut || existing[0].checkOut,
          source: "Manual Reconciliation",
          reconciliationNotes: parsed.notes || existing[0].reconciliationNotes,
          reconciledById: session?.user?.id || null,
        })
        .where(eq(aconAttendance.id, existing[0].id))
        .returning();
      return c.json(updated);
    } else {
      const [inserted] = await db
        .insert(aconAttendance)
        .values({
          staffId: parsed.staffId,
          date: parsed.date,
          status: parsed.status,
          checkIn: parsed.checkIn || null,
          checkOut: parsed.checkOut || null,
          source: "Manual Reconciliation",
          reconciliationNotes: parsed.notes || null,
          reconciledById: session?.user?.id || null,
        })
        .returning();
      return c.json(inserted, 201);
    }
  })

  // =========================================================================
  // 6. College Payroll & Payslips
  // =========================================================================
  .get("/college/hr/payroll/payslips", async (c) => {
    const month = c.req.query("month");
    const status = c.req.query("status");
    const isAuthority = await isAconPayrollAuthority(c);
    const currentAcon = await getCurrentAconStaff(c);

    let query = db
      .select({
        id: aconPayslips.id,
        payslipNo: aconPayslips.payslipNo,
        staffId: aconPayslips.staffId,
        staffName: aconStaff.name,
        employeeCode: aconStaff.employeeCode,
        designation: aconStaff.designation,
        departmentName: aconDepartments.name,
        month: aconPayslips.month,
        basicSalary: aconPayslips.basicSalary,
        hra: aconPayslips.hra,
        conveyance: aconPayslips.conveyance,
        academicAllowance: aconPayslips.academicAllowance,
        examDutyHonorarium: aconPayslips.examDutyHonorarium,
        specialAllowance: aconPayslips.specialAllowance,
        epf: aconPayslips.epf,
        esi: aconPayslips.esi,
        professionalTax: aconPayslips.professionalTax,
        tds: aconPayslips.tds,
        leaveDeductions: aconPayslips.leaveDeductions,
        otherDeductions: aconPayslips.otherDeductions,
        netSalary: aconPayslips.netSalary,
        status: aconPayslips.status,
        paymentMode: aconPayslips.paymentMode,
        disbursedFromBankAccountId: aconPayslips.disbursedFromBankAccountId,
        bankName: aconStaff.bankName,
        accountNumber: aconStaff.accountNumber,
        ifscCode: aconStaff.ifscCode,
        createdAt: aconPayslips.createdAt,
      })
      .from(aconPayslips)
      .innerJoin(aconStaff, eq(aconPayslips.staffId, aconStaff.staffId))
      .leftJoin(aconDepartments, eq(aconStaff.departmentId, aconDepartments.id))
      .$dynamic();

    const conditions: any[] = [];
    if (!isAuthority) {
      if (!currentAcon) return c.json([]);
      conditions.push(eq(aconPayslips.staffId, currentAcon.staffId));
    }
    if (month) conditions.push(eq(aconPayslips.month, month));
    if (status && status !== "all") conditions.push(eq(aconPayslips.status, status));

    if (conditions.length > 0) {
      query = query.where(and(...conditions));
    }

    const rows = await query.orderBy(desc(aconPayslips.month), aconStaff.name);
    return c.json(rows);
  })

  // Generate Monthly Draft Payroll Batch
  .post("/college/hr/payroll/generate", async (c) => {
    if (!(await isAconPayrollAuthority(c))) {
      return c.json({ error: "Only College Principal, Accounts, or Admin can generate payroll." }, 403);
    }
    const body = await c.req.json();
    const schema = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/, "Format: YYYY-MM") });
    const { month } = schema.parse(body);

    // Active ACON staff
    const activeStaff = await db
      .select()
      .from(aconStaff)
      .where(and(eq(aconStaff.active, true), eq(aconStaff.status, "Active")));

    let createdCount = 0;
    const yearMonth = month.replace("-", "");

    for (const s of activeStaff) {
      // Check if payslip already exists for this staff and month
      const existing = await db
        .select()
        .from(aconPayslips)
        .where(and(eq(aconPayslips.staffId, s.staffId), eq(aconPayslips.month, month)))
        .limit(1);

      if (existing.length === 0) {
        const basic = Number(s.basicSalary) || 0;
        const hra = Number(s.hra) || 0;
        const conveyance = Number(s.conveyance) || 0;
        const academic = Number(s.academicAllowance) || 0;
        const gross = basic + hra + conveyance + academic;

        const epf = s.epfDeduct && basic > 0 ? Math.round(basic * 0.12) : 0;
        const esi = s.esiDeduct && gross > 0 ? Math.round(gross * 0.0075) : 0;
        const pt = gross >= 10000 ? 200 : 0;
        const tds = Math.round(gross * ((Number(s.tdsPercent) || 0) / 100));
        const totalDeductions = epf + esi + pt + tds;
        const netSalary = Math.max(0, gross - totalDeductions);

        const payslipNo = `PAY-ACON-${yearMonth}-${String(s.staffId).padStart(4, "0")}`;

        await db.insert(aconPayslips).values({
          payslipNo,
          staffId: s.staffId,
          month,
          basicSalary: String(basic),
          hra: String(hra),
          conveyance: String(conveyance),
          academicAllowance: String(academic),
          epf: String(epf),
          esi: String(esi),
          professionalTax: String(pt),
          tds: String(tds),
          netSalary: String(netSalary),
          status: "Draft",
        });
        createdCount++;
      }
    }

    return c.json({
      success: true,
      month,
      createdCount,
      totalActiveFaculty: activeStaff.length,
    });
  })

  // Multi-tier Approval Action
  .post("/college/hr/payroll/payslips/:id/approve", async (c) => {
    if (!(await isAconPayrollAuthority(c))) {
      return c.json({ error: "Forbidden: Not authorized to approve payroll." }, 403);
    }
    const id = parseInt(c.req.param("id"), 10);
    const body = await c.req.json();
    const schema = z.object({ stage: z.enum(["PRINCIPAL", "MANAGEMENT"]) });
    const { stage } = schema.parse(body);

    const [existing] = await db.select().from(aconPayslips).where(eq(aconPayslips.id, id));
    if (!existing) return c.json({ error: "Payslip not found" }, 404);

    const newStatus = stage === "PRINCIPAL" ? "Approved by Principal" : "Approved by Management";

    const [updated] = await db
      .update(aconPayslips)
      .set({ status: newStatus })
      .where(eq(aconPayslips.id, id))
      .returning();

    return c.json(updated);
  })

  // Bulk Approval
  .post("/college/hr/payroll/payslips/bulk-approve", async (c) => {
    if (!(await isAconPayrollAuthority(c))) {
      return c.json({ error: "Forbidden: Not authorized to approve payroll." }, 403);
    }
    const body = await c.req.json();
    const schema = z.object({
      ids: z.array(z.number().int().positive()),
      stage: z.enum(["PRINCIPAL", "MANAGEMENT"]),
    });
    const { ids, stage } = schema.parse(body);
    const newStatus = stage === "PRINCIPAL" ? "Approved by Principal" : "Approved by Management";

    await db
      .update(aconPayslips)
      .set({ status: newStatus })
      .where(inArray(aconPayslips.id, ids));

    return c.json({ success: true, count: ids.length, status: newStatus });
  })

  // Disburse and Mark as Paid
  .post("/college/hr/payroll/payslips/:id/disburse", async (c) => {
    if (!(await isAconPayrollAuthority(c))) {
      return c.json({ error: "Only Accounts or Management can disburse payroll." }, 403);
    }
    const id = parseInt(c.req.param("id"), 10);
    const body = await c.req.json();
    const schema = z.object({
      paymentMode: z.enum(["Bank Transfer", "Cheque", "Cash"]).default("Bank Transfer"),
      disbursedFromBankAccountId: z.number().int().positive().optional().nullable(),
      chequeNumber: z.string().optional().nullable(),
      chequeDate: z.string().optional().nullable(),
    });
    const parsed = schema.parse(body);

    const [updated] = await db
      .update(aconPayslips)
      .set({
        status: "Paid",
        paymentMode: parsed.paymentMode,
        disbursedFromBankAccountId: parsed.disbursedFromBankAccountId || null,
        chequeNumber: parsed.chequeNumber || null,
        chequeDate: parsed.chequeDate || null,
      })
      .where(eq(aconPayslips.id, id))
      .returning();

    return c.json(updated);
  });
