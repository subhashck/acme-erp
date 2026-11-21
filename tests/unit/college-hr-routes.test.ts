import { describe, it, expect, beforeAll } from "vitest";
import { Hono } from "hono";
import type { AuthEnv } from "../../server/auth.ts";
import { collegeHrRoutes } from "../../server/routes/college-hr.ts";
import { db } from "../../server/db/client.ts";
import { aconStaff, aconDepartments } from "../../server/db/schema-acon.ts";
import { user } from "../../server/db/schema.ts";
import { eq } from "drizzle-orm";

describe("ACON College HR API Endpoints", () => {
  const testApp = new Hono<AuthEnv>();

  beforeAll(async () => {
    // Find an actual admin user to satisfy foreign key constraints (reviewedById, reconciledById)
    const [adminUser] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.role, "admin"))
      .limit(1);

    const fallbackUserId = adminUser?.id || "admin";

    // Middleware to inject simulated admin session for Hono request testing
    testApp.use("*", async (c, next) => {
      c.set("session", {
        session: {
          id: "test-session-acon",
          userId: fallbackUserId,
          expiresAt: new Date(Date.now() + 86400000),
          createdAt: new Date(),
          updatedAt: new Date(),
          token: "test-token",
        },
        user: {
          id: fallbackUserId,
          email: "admin@acme.edu",
          name: "ACON Super Admin",
          role: "admin",
          emailVerified: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      });
      await next();
    });

    testApp.route("/", collegeHrRoutes);
  });

  let createdFacultyStaffId: number;
  let createdFacultyRowId: number;
  let createdRosterId: number;
  let createdLeaveId: number;

  it("1. GET /college/hr/departments — returns active academic departments", async () => {
    const res = await testApp.request("/college/hr/departments");
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data)).toBe(true);
    expect(data.length).toBeGreaterThanOrEqual(7);
    const codes = data.map((d: any) => d.code);
    expect(codes).toContain("NUR-FND");
    expect(codes).toContain("MSN");
  });

  it("2. GET /college/hr/faculty — lists migrated ACON staff", async () => {
    const res = await testApp.request("/college/hr/faculty");
    expect(res.status).toBe(200);
    const result = await res.json();
    expect(result).toHaveProperty("data");
    expect(result).toHaveProperty("pagination");
    expect(Array.isArray(result.data)).toBe(true);
    expect(result.data.length).toBeGreaterThan(0);
  });

  it("3. POST /college/hr/faculty — creates a new ACON faculty record", async () => {
    const [dept] = await db
      .select({ id: aconDepartments.id })
      .from(aconDepartments)
      .where(eq(aconDepartments.code, "NUR-FND"))
      .limit(1);

    const payload = {
      name: "Prof. Ananya Sharma",
      email: `ananya.sharma.${Date.now()}@acon.edu.in`,
      phone: "9876543210",
      designation: "Associate Professor",
      facultyType: "Teaching",
      departmentId: dept.id,
      rnNumber: "INC-RN-2026-9901",
      rmNumber: "MNRC-RM-4491",
      nursingCouncilState: "Manipur",
      highestQualification: "M.Sc. Nursing (Medical Surgical)",
      incTeacherCode: "INC-TCH-0099",
      teachingExperienceYears: 8,
      joiningDate: "2026-06-01",
      employmentType: "Permanent",
      salary: 88000,
      basicSalary: 65000,
      hra: 8000,
      conveyance: 5000,
      academicAllowance: 10000,
    };

    const res = await testApp.request("/college/hr/faculty", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    expect(res.status).toBe(201);
    const created = await res.json();
    expect(created).toHaveProperty("id");
    expect(created).toHaveProperty("staffId");
    expect(created.name).toBe("Prof. Ananya Sharma");
    expect(created.employeeCode).toMatch(/^ACON-EMP-/);
    expect(created.rnNumber).toBe("INC-RN-2026-9901");
    createdFacultyRowId = created.id;
    createdFacultyStaffId = created.staffId;
  });

  it("4. GET /college/hr/faculty/:id — returns 360 degree faculty profile", async () => {
    expect(createdFacultyStaffId).toBeDefined();
    const res = await testApp.request(`/college/hr/faculty/${createdFacultyStaffId}`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.faculty.staffId).toBe(createdFacultyStaffId);
    expect(data.faculty.name).toBe("Prof. Ananya Sharma");
    expect(data.faculty.departmentCode).toBe("NUR-FND");
    expect(Array.isArray(data.assignedSubjects)).toBe(true);
    expect(Array.isArray(data.recentRosters)).toBe(true);
    expect(Array.isArray(data.recentLeaves)).toBe(true);
    expect(Array.isArray(data.recentPayslips)).toBe(true);
  });

  it("5. POST /college/hr/roster — schedules an academic theory lecture session", async () => {
    const payload = {
      staffId: createdFacultyStaffId,
      date: "2026-11-20",
      dutyType: "Theory Lecture",
      startTime: "09:00",
      endTime: "11:00",
      roomOrLab: "Lecture Hall 101",
      notes: "Introduction to Nursing Theories and Nightingale Model",
    };

    const res = await testApp.request("/college/hr/roster", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    expect(res.status).toBe(201);
    const roster = await res.json();
    expect(roster.id).toBeDefined();
    expect(roster.dutyType).toBe("Theory Lecture");
    expect(roster.roomOrLab).toBe("Lecture Hall 101");
    createdRosterId = roster.id;
  });

  it("6. GET /college/hr/roster — queries scheduled sessions by date range", async () => {
    const res = await testApp.request("/college/hr/roster?startDate=2026-11-01&endDate=2026-11-30");
    expect(res.status).toBe(200);
    const list = await res.json();
    expect(Array.isArray(list)).toBe(true);
    const found = list.find((r: any) => r.id === createdRosterId);
    expect(found).toBeDefined();
    expect(found.staffName).toBe("Prof. Ananya Sharma");
  });

  it("7. POST /college/hr/leaves — applies for an academic leave", async () => {
    const payload = {
      staffId: createdFacultyStaffId,
      leaveType: "Exam Duty Leave",
      startDate: "2026-11-25",
      endDate: "2026-11-26",
      isHalfDay: false,
      reason: "Attending National Nursing Examination as external examiner",
    };

    const res = await testApp.request("/college/hr/leaves", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    expect(res.status).toBe(201);
    const leave = await res.json();
    expect(leave.id).toBeDefined();
    expect(leave.status).toBe("Pending");
    expect(leave.requestNo).toMatch(/^LV-ACON-/);
    createdLeaveId = leave.id;
  });

  it("8. POST /college/hr/leaves/:id/review — reviews and approves the leave request", async () => {
    expect(createdLeaveId).toBeDefined();
    const payload = {
      action: "PRINCIPAL_APPROVE",
      reviewerNote: "Duty leave approved for National Exam supervision.",
    };

    const res = await testApp.request(`/college/hr/leaves/${createdLeaveId}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    expect(res.status).toBe(200);
    const updated = await res.json();
    expect(updated.status).toBe("Principal Approved");
    expect(updated.principalReviewedAt).toBeDefined();
  });

  it("9. GET /college/hr/attendance — retrieves daily attendance muster", async () => {
    const res = await testApp.request("/college/hr/attendance?date=2026-11-18");
    expect(res.status).toBe(200);
    const muster = await res.json();
    expect(Array.isArray(muster)).toBe(true);
    const staffRow = muster.find((m: any) => m.staffId === createdFacultyStaffId);
    expect(staffRow).toBeDefined();
    expect(staffRow.name).toBe("Prof. Ananya Sharma");
  });

  it("10. POST /college/hr/attendance/reconcile — reconciles faculty attendance", async () => {
    const payload = {
      staffId: createdFacultyStaffId,
      date: "2026-11-18",
      status: "Present",
      checkIn: "08:55",
      checkOut: "17:05",
      notes: "On-campus theory lecture and lab supervision",
    };

    const res = await testApp.request("/college/hr/attendance/reconcile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    expect([200, 201]).toContain(res.status);
    const result = await res.json();
    expect(result.status).toBe("Present");
    expect(result.checkIn).toBe("08:55");
  });

  it("11. POST /college/hr/payroll/generate — creates monthly payroll batch for ACON", async () => {
    const payload = {
      month: "2026-11",
    };

    const res = await testApp.request("/college/hr/payroll/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    expect(res.status).toBe(200);
    const batchResult = await res.json();
    expect(batchResult.success).toBe(true);
    expect(batchResult.month).toBe("2026-11");
  });

  it("12. GET /college/hr/payroll/payslips — queries generated college payslips", async () => {
    const res = await testApp.request("/college/hr/payroll/payslips?month=2026-11");
    expect(res.status).toBe(200);
    const payslips = await res.json();
    expect(Array.isArray(payslips)).toBe(true);
    expect(payslips.length).toBeGreaterThan(0);

    const facultySlip = payslips.find((p: any) => p.staffId === createdFacultyStaffId);
    expect(facultySlip).toBeDefined();
    expect(facultySlip.status).toBe("Draft");
    expect(Number(facultySlip.netSalary)).toBeGreaterThan(0);
  });

  it("13. POST /college/hr/payroll/payslips/bulk-approve — approves draft payslips", async () => {
    const listRes = await testApp.request("/college/hr/payroll/payslips?month=2026-11");
    const payslips = await listRes.json();
    const ids = payslips.map((p: any) => p.id);

    const res = await testApp.request("/college/hr/payroll/payslips/bulk-approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ids,
        stage: "PRINCIPAL",
      }),
    });

    expect(res.status).toBe(200);
    const outcome = await res.json();
    expect(outcome.success).toBe(true);
    expect(outcome.count).toBe(ids.length);
  });

  it("14. DELETE /college/hr/roster/:id — removes scheduled session", async () => {
    expect(createdRosterId).toBeDefined();
    const res = await testApp.request(`/college/hr/roster/${createdRosterId}`, {
      method: "DELETE",
    });
    expect(res.status).toBe(200);
    const result = await res.json();
    expect(result.success).toBe(true);
  });
});
