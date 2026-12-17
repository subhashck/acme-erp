import { describe, it, expect, vi, beforeEach } from "vitest";
import { Hono } from "hono";
import {
  canTransitionAcrStage,
  clampScore,
  computeBiometricDisciplineStats,
  computeWeightedScore,
  getGradeFromScore,
  getNextAcrStage,
  inferStaffCategory,
  inferWorkflowTrack,
  sanitizeAcrReportForViewer,
} from "../../server/services/acr-engine";

// ---------------------------------------------------------------------------
// 1. Pure Domain Engine Tests
// ---------------------------------------------------------------------------
describe("ACR Scoring & Categorization Engine", () => {
  it("computes weighted percentage matching the Google Site specification", () => {
    // Example from spec: Laishram Bembem Chanu (n1:40%, n2:30%, n3:30%)
    // Reporting scores: 9.5, 9.2, 9.5 -> (0.95*40 + 0.92*30 + 0.95*30) = 38 + 27.6 + 28.5 = 94.1%
    const score = computeWeightedScore(
      [
        { weightage: 40, selfScore: 9.5, reportingScore: 9.5 },
        { weightage: 30, selfScore: 9.0, reportingScore: 9.2 },
        { weightage: 30, selfScore: 9.5, reportingScore: 9.5 },
      ],
      "reporting"
    );
    expect(score).toBe(94.1);

    // Self score: (0.95*40 + 0.90*30 + 0.95*30) = 38 + 27 + 28.5 = 93.5%
    const selfScore = computeWeightedScore(
      [
        { weightage: 40, selfScore: 9.5, reportingScore: 8.0 },
        { weightage: 30, selfScore: 9.0, reportingScore: 8.0 },
        { weightage: 30, selfScore: 9.5, reportingScore: 8.0 },
      ],
      "self"
    );
    expect(selfScore).toBe(93.5);
  });

  it("falls back to selfScore when reportingScore is null and clamps out-of-range values", () => {
    const score = computeWeightedScore(
      [
        { weightage: 50, selfScore: 8, reportingScore: null },
        { weightage: 50, selfScore: 12, reportingScore: 15 },
      ],
      "reporting"
    );
    // (8/10)*50 + (10/10)*50 = 40 + 50 = 90.0
    expect(score).toBe(90);
    expect(clampScore(-4)).toBe(0);
    expect(clampScore(14.5)).toBe(10);
  });

  it("maps scores to exact ACR grade bands", () => {
    expect(getGradeFromScore(90)).toBe("OUTSTANDING");
    expect(getGradeFromScore(89.9)).toBe("VERY_GOOD");
    expect(getGradeFromScore(75)).toBe("VERY_GOOD");
    expect(getGradeFromScore(74.9)).toBe("GOOD");
    expect(getGradeFromScore(60)).toBe("GOOD");
    expect(getGradeFromScore(59.9)).toBe("SATISFACTORY");
    expect(getGradeFromScore(50)).toBe("SATISFACTORY");
    expect(getGradeFromScore(49.9)).toBe("NEEDS_IMPROVEMENT");
  });

  it("infers staff categories accurately across Hospital and ACON", () => {
    expect(
      inferStaffCategory({
        entity: "ACME Fertility & HealthCare Centre",
        departmentName: "Clinical & Nursing",
        designation: "Senior IVF Staff Nurse",
      })
    ).toBe("NURSING");

    expect(
      inferStaffCategory({
        entity: "ACME Fertility & HealthCare Centre",
        departmentName: "Purchase & Store",
        designation: "Senior Store Executive",
      })
    ).toBe("PURCHASE_STORE");

    expect(
      inferStaffCategory({
        entity: "ACME Fertility & HealthCare Centre",
        departmentName: "MTS, Fleet & Maintenance",
        designation: "Senior Fleet & Facility Supervisor",
      })
    ).toBe("SUPPORT_FLEET_MAINTENANCE");

    expect(
      inferStaffCategory({
        entity: "ACME Fertility & HealthCare Centre",
        departmentName: "Paramedical & Lab",
        designation: "Senior Embryology & Lab Technologist",
      })
    ).toBe("PARAMEDICAL_LAB");

    expect(
      inferStaffCategory({
        entity: "ACME Fertility & HealthCare Centre",
        departmentName: "Obstetrics & Gynaecology",
        designation: "Resident Medical Officer",
      })
    ).toBe("MEDICAL_OFFICERS");

    expect(
      inferStaffCategory({
        entity: "ACME Fertility & HealthCare Centre",
        departmentName: "Front Office",
        designation: "Front-Desk & Patient Coordinator",
      })
    ).toBe("ADMIN_FRONT_OFFICE");

    expect(
      inferStaffCategory({
        entity: "Acme College of Nursing",
        departmentName: "Academic Faculty",
        designation: "Associate Professor (OBG Nursing)",
        facultyType: "Teaching",
      })
    ).toBe("TEACHING_FACULTY");
  });

  it("computes biometric discipline stats with grace period and approved leaves", () => {
    const stats = computeBiometricDisciplineStats({
      periodStart: "2026-04-01",
      periodEnd: "2026-04-06",
      attendanceRows: [
        { date: "2026-04-01", status: "Present", checkIn: "09:05" },
        { date: "2026-04-02", status: "Present", checkIn: "09:22" }, // late vs 09:00 shift (+15m grace)
        { date: "2026-04-03", status: "Absent" }, // covered by approved leave
        { date: "2026-04-04", status: "Absent" }, // unapproved absence
        { date: "2026-04-05", status: "Off Duty" }, // weekly off excluded
        { date: "2026-04-06", status: "Late", checkIn: "09:30" },
      ],
      rosterRows: [
        { date: "2026-04-01", startTime: "09:00", isOffDay: false },
        { date: "2026-04-02", startTime: "09:00", isOffDay: false },
        { date: "2026-04-03", startTime: "09:00", isOffDay: false },
        { date: "2026-04-04", startTime: "09:00", isOffDay: false },
        { date: "2026-04-05", startTime: "09:00", isOffDay: true },
        { date: "2026-04-06", startTime: "09:00", isOffDay: false },
      ],
      approvedLeaveRows: [
        { startDate: "2026-04-03", endDate: "2026-04-03", isHalfDay: false },
      ],
    });

    expect(stats.totalWorkingDays).toBe(5);
    expect(stats.daysPresent).toBe(3);
    expect(stats.unapprovedAbsences).toBe(1);
    expect(stats.lateMarksCount).toBe(2);
    expect(stats.approvedLeaveDays).toBe(1);
  });

  it("enforces valid stage transitions for clinical (dept.isClinical=true) and non-clinical (dept.isClinical=false) flows", () => {
    expect(inferWorkflowTrack({ isClinicalDept: true })).toBe("CLINICAL");
    expect(inferWorkflowTrack({ isClinicalDept: false })).toBe("GENERAL");
    expect(inferWorkflowTrack({ isClinicalDept: null })).toBe("GENERAL");

    // Clinical chain: Staff -> Dept In-Charge -> Nursing Super -> HR/AGM/GM (Parallel) -> MS/COO -> MD -> Completed
    expect(canTransitionAcrStage("SELF_APPRAISAL_PENDING", "DEPT_REVIEW_PENDING", "CLINICAL")).toBe(true);
    expect(canTransitionAcrStage("DEPT_REVIEW_PENDING", "NURSING_SUPER_REVIEW_PENDING", "CLINICAL")).toBe(true);
    expect(canTransitionAcrStage("NURSING_SUPER_REVIEW_PENDING", "HR_AGM_GM_REVIEW_PENDING", "CLINICAL")).toBe(true);
    expect(canTransitionAcrStage("HR_AGM_GM_REVIEW_PENDING", "MS_REVIEW_PENDING", "CLINICAL")).toBe(true);
    expect(canTransitionAcrStage("MS_REVIEW_PENDING", "MD_APPROVAL_PENDING", "CLINICAL")).toBe(true);
    expect(canTransitionAcrStage("MD_APPROVAL_PENDING", "COMPLETED", "CLINICAL")).toBe(true);
    expect(canTransitionAcrStage("COMPLETED", "MD_APPROVAL_PENDING", "CLINICAL")).toBe(false);

    // Non-Clinical chain: Staff -> Dept In-Charge -> HR/AGM/GM (Parallel) -> MS/COO -> MD -> Completed
    expect(canTransitionAcrStage("DEPT_REVIEW_PENDING", "HR_AGM_GM_REVIEW_PENDING", "GENERAL")).toBe(true);
    expect(canTransitionAcrStage("DEPT_REVIEW_PENDING", "MS_REVIEW_PENDING", "GENERAL")).toBe(false);
    expect(canTransitionAcrStage("HR_AGM_GM_REVIEW_PENDING", "MS_REVIEW_PENDING", "GENERAL")).toBe(true);
    expect(canTransitionAcrStage("MS_REVIEW_PENDING", "MD_APPROVAL_PENDING", "GENERAL")).toBe(true);
    expect(canTransitionAcrStage("MD_APPROVAL_PENDING", "COMPLETED", "GENERAL")).toBe(true);

    // HR Skip-stage helper advances strictly 1 step
    expect(getNextAcrStage("DEPT_REVIEW_PENDING", "CLINICAL")).toBe("NURSING_SUPER_REVIEW_PENDING");
    expect(getNextAcrStage("DEPT_REVIEW_PENDING", "GENERAL")).toBe("HR_AGM_GM_REVIEW_PENDING");
    expect(getNextAcrStage("NURSING_SUPER_REVIEW_PENDING", "CLINICAL")).toBe("HR_AGM_GM_REVIEW_PENDING");
    expect(getNextAcrStage("HR_AGM_GM_REVIEW_PENDING", "GENERAL")).toBe("MS_REVIEW_PENDING");
    expect(getNextAcrStage("DRAFT", "CLINICAL")).toBeNull();
    expect(getNextAcrStage("COMPLETED", "GENERAL")).toBeNull();

    const pendingReport = {
      status: "MS_REVIEW_PENDING",
      integrity: "Beyond Doubt",
      reportingRemarks: "Good work",
      nursingSuperRemarks: "Competent",
      hrRemarks: "Verified",
      executiveRemarks: "MGT Reviewed",
      agmRemarks: "Endorsed",
      gmRemarks: "Pending",
      msRemarks: "Approved",
      mdFinalRemarks: "",
    };

    const forEmployee = sanitizeAcrReportForViewer(pendingReport, { isOnlyAppraisee: true });
    expect(forEmployee.integrity).toBeNull();
    expect(forEmployee.reportingRemarks).toBe("");
    expect(forEmployee.nursingSuperRemarks).toBe("");
    expect(forEmployee.hrRemarks).toBe("");
    expect(forEmployee.executiveRemarks).toBe("");
    expect(forEmployee.agmRemarks).toBe("");
    expect(forEmployee.msRemarks).toBe("");

    const forEvaluator = sanitizeAcrReportForViewer(pendingReport, { isOnlyAppraisee: false });
    expect(forEvaluator.integrity).toBe("Beyond Doubt");
    expect(forEvaluator.reportingRemarks).toBe("Good work");
    expect(forEvaluator.executiveRemarks).toBe("MGT Reviewed");
  });
});

// ---------------------------------------------------------------------------
// 2. Route RBAC & Workflow Integration-Style Unit Tests
// ---------------------------------------------------------------------------
const mockState = vi.hoisted(() => ({
  sessionUser: { id: "u-emp", name: "Sanatombi", email: "sana@acme.test", role: "staff" } as any,
  currentStaff: {
    staffId: 108,
    employeeCode: "EMP-108",
    name: "Ningthoujam Sanatombi Devi",
    role: "Senior Store Executive",
    userId: "u-emp",
  } as any,
  selectQueue: [] as any[][],
  updatedPayloads: [] as any[],
  insertedPayloads: [] as any[],
  deleteReturningQueue: [] as any[][],
  deleteCalls: 0,
}));

vi.mock("../../server/db/setup-acr-db.ts", () => ({
  setupAcrDb: vi.fn(async () => {}),
}));

vi.mock("../../server/utils/notifier.ts", () => ({
  sendNotification: vi.fn(async () => ({ id: 1 })),
}));

vi.mock("../../server/routes/shared.ts", () => ({
  idParam: { parse: (p: any) => ({ id: Number(p.id) }) },
  getCurrentStaff: vi.fn(async () => mockState.currentStaff),
  jsonBody: vi.fn(async (c: any, schema: any) => schema.parse(await c.req.json())),
}));

vi.mock("../../server/db/client.ts", () => {
  const makeSelectChain = () => {
    const chain: any = {
      from: () => chain,
      innerJoin: () => chain,
      leftJoin: () => chain,
      where: () => chain,
      orderBy: () => chain,
      limit: () => Promise.resolve(mockState.selectQueue.shift() ?? []),
      then: (resolve: any, reject: any) =>
        Promise.resolve(mockState.selectQueue.shift() ?? []).then(resolve, reject),
    };
    return chain;
  };

  return {
    db: {
      select: () => makeSelectChain(),
      update: () => ({
        set: (vals: any) => {
          mockState.updatedPayloads.push(vals);
          return {
            where: () => ({
              returning: async () => [{ id: 14, ...vals }],
              then: (resolve: any) => Promise.resolve([]).then(resolve),
            }),
          };
        },
      }),
      insert: () => ({
        values: (vals: any) => {
          mockState.insertedPayloads.push(vals);
          return {
            returning: async () => [{ id: 1, ...vals }],
            then: (resolve: any) => Promise.resolve([]).then(resolve),
          };
        },
      }),
      delete: () => ({
        where: () => {
          mockState.deleteCalls += 1;
          const rows = mockState.deleteReturningQueue.shift() ?? [];
          return {
            returning: async () => rows,
            then: (resolve: any, reject: any) => Promise.resolve(rows).then(resolve, reject),
          };
        },
      }),
    },
    pool: {
      query: vi.fn(async () => ({ rows: [{ next_val: 1 }] })),
    },
  };
});

import { acrRoutes } from "../../server/routes/acr";

describe("ACR Routes RBAC", () => {
  beforeEach(() => {
    mockState.selectQueue = [];
    mockState.updatedPayloads = [];
    mockState.insertedPayloads = [];
    mockState.deleteReturningQueue = [];
    mockState.deleteCalls = 0;
  });

  function buildApp() {
    const app = new Hono<any>();
    app.use("*", async (c, next) => {
      c.set("session", { user: mockState.sessionUser });
      await next();
    });
    app.route("/api", acrRoutes);
    return app;
  }

  it("blocks regular employee from creating an ACR cycle", async () => {
    mockState.sessionUser = { id: "u-emp", name: "Sanatombi", email: "sana@acme.test", role: "staff" };
    mockState.currentStaff = { staffId: 108, role: "Senior Store Executive", name: "Sanatombi" };
    // getAcrActor queries: aconStaff, managementApprovers, acrSettings, departmentLeaders, staffSupervisors, nursingSupers, acrReports
    mockState.selectQueue.push([], [], [], [], [], [], [], [], []);

    const app = buildApp();
    const res = await app.request("/api/acr/cycles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: "FY-2027-28",
        title: "FY 2027-28",
        startDate: "2027-04-01",
        endDate: "2028-03-31",
      }),
    });

    expect(res.status).toBe(403);
  });

  it("blocks employee from submitting someone else's self-appraisal", async () => {
    mockState.sessionUser = { id: "u-emp", name: "Sanatombi", email: "sana@acme.test", role: "staff" };
    mockState.currentStaff = { staffId: 108, role: "Senior Store Executive", name: "Sanatombi" };
    // getAcrActor queries (8): aconStaff, managementApprovers, acrSettings, departmentLeaders, staffSupervisors, nursingSupers, acrReports(staffId), acrReports(userId)
    mockState.selectQueue.push(
      [], // aconStaff
      [], // managementApprovers
      [], // acrSettings
      [], // nursingSupers
      [], // staffDepartments (MGT check)
      [], // departmentLeaders
      [], // staffSupervisors
      [], // acrReports (reportingStaffId)
      [], // acrReports (reportingUserId)
      [
        {
          id: 99,
          acrNumber: "ACR-2026-099",
          staffSource: "hospital",
          staffId: 999, // someone else!
          status: "SELF_APPRAISAL_PENDING",
          isLocked: false,
        },
      ]
    );

    const app = buildApp();
    const res = await app.request("/api/acr/reports/99/self-appraisal", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        keyAchievements: "Test",
        submit: true,
      }),
    });

    expect(res.status).toBe(403);
  });

  it("allows employee to submit self-appraisal with numeric self-scoring and routes to DEPT_REVIEW_PENDING", async () => {
    mockState.sessionUser = { id: "u-emp", name: "Sanatombi", email: "sana@acme.test", role: "staff" };
    mockState.currentStaff = { staffId: 108, role: "Senior Store Executive", name: "Sanatombi" };

    mockState.selectQueue.push(
      [], // aconStaff
      [], // managementApprovers
      [], // acrSettings
      [], // nursingSupers
      [], // staffDepartments (MGT check)
      [], // departmentLeaders
      [], // staffSupervisors
      [], // acrReports (reportingStaffId)
      [], // acrReports (reportingUserId)
      [
        {
          id: 14,
          acrNumber: "ACR-2026-014",
          staffSource: "hospital",
          staffId: 108,
          reportingStaffId: 50,
          reportingUserId: "u-rep",
          reportingOfficerName: "Maheshwar Akoijam",
          status: "SELF_APPRAISAL_PENDING",
          isLocked: false,
        },
      ],
      // updatedScores query inside PUT /self-appraisal
      [{ criterionCode: "p1", weightage: 100, selfScore: "9" }],
      // fetchFullReportById: report, scores, auditLogs
      [
        {
          id: 14,
          acrNumber: "ACR-2026-014",
          staffSource: "hospital",
          staffId: 108,
          status: "DEPT_REVIEW_PENDING",
          integrity: "Beyond Doubt",
          reportingRemarks: "",
          gmRemarks: "",
          mdFinalRemarks: "",
        },
      ],
      [{ criterionCode: "p1", weightage: 100, selfScore: "9" }],
      [{ id: 2, action: "SUBMITTED_SELF_APPRAISAL" }]
    );

    const app = buildApp();
    const res = await app.request("/api/acr/reports/14/self-appraisal", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        keyAchievements: "Zero stock-outs in IVF consumables.",
        nabhTrainingAttended: "NABH Cold-Chain Audit Workshop",
        challengesFaced: "",
        scores: [{ criterionCode: "p1", selfScore: 9 }],
        submit: true,
      }),
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe("DEPT_REVIEW_PENDING");
    // Confidential integrity is redacted for appraisee
    expect(json.integrity).toBeNull();
    const reportUpdate = mockState.updatedPayloads.find((u) => u.status === "DEPT_REVIEW_PENDING");
    expect(reportUpdate).toBeDefined();
    expect(reportUpdate.selfWeightedScore).toBe("90");
    // Ensure selfScore was written to acrReportScores
    expect(mockState.updatedPayloads.some((u) => u.selfScore === "9")).toBe(true);
  });

  it("routes clinical Dept. In-Charge evaluation to NURSING_SUPER_REVIEW_PENDING and advances through HR/AGM/GM (Parallel) -> MS -> MD", async () => {
    // 1. Clinical Dept In-Charge -> NURSING_SUPER_REVIEW_PENDING
    mockState.sessionUser = { id: "u-rep", name: "Sr. Ibemhal", email: "ibemhal@acme.test", role: "staff" };
    mockState.currentStaff = { staffId: 50, role: "Nursing In-Charge", name: "Sr. Hijam Ibemhal" };

    mockState.selectQueue.push(
      [], // aconStaff
      [], // managementApprovers
      [], // acrSettings
      [], // nursingSupers
      [], // staffDepartments (MGT check)
      [{ id: 1 }], // departmentLeaders
      [], // staffSupervisors
      [{ id: 7 }], // acrReports (reportingStaffId)
      [
        {
          id: 7,
          acrNumber: "ACR-2026-007",
          staffSource: "hospital",
          staffId: 54,
          workflowTrack: "CLINICAL",
          reportingStaffId: 50,
          reportingUserId: "u-rep",
          reportingOfficerName: "Sr. Hijam Ibemhal",
          nursingSuperOfficerName: "Nursing Superintendent",
          nursingSuperUserId: "u-ns",
          status: "DEPT_REVIEW_PENDING",
          isLocked: false,
        },
      ],
      [
        { criterionCode: "n1", weightage: 40, selfScore: "9.5", reportingScore: "9.5" },
        { criterionCode: "n2", weightage: 30, selfScore: "9", reportingScore: "9.2" },
        { criterionCode: "n3", weightage: 30, selfScore: "9.5", reportingScore: "9.5" },
      ],
      [
        {
          id: 7,
          acrNumber: "ACR-2026-007",
          workflowTrack: "CLINICAL",
          status: "NURSING_SUPER_REVIEW_PENDING",
          integrity: "Beyond Doubt",
          reportingRemarks: "Exemplary clinical nursing.",
        },
      ],
      [{ criterionCode: "n1", weightage: 40, selfScore: "9.5", reportingScore: "9.5" }],
      [{ id: 3, action: "DEPT_REVIEW_COMPLETED" }]
    );

    const app = buildApp();
    const res1 = await app.request("/api/acr/reports/7/dept-review", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reportingRemarks: "Exemplary clinical nursing.",
        integrity: "Beyond Doubt",
        scores: [
          { criterionCode: "n1", reportingScore: 9.5, evaluatorComment: "Precision" },
          { criterionCode: "n2", reportingScore: 9.2, evaluatorComment: "NABH compliant" },
          { criterionCode: "n3", reportingScore: 9.5, evaluatorComment: "Punctual" },
        ],
        submit: true,
      }),
    });

    expect(res1.status).toBe(200);
    const json1 = await res1.json();
    expect(json1.status).toBe("NURSING_SUPER_REVIEW_PENDING");

    // 2. Nursing Supervisor -> HR_AGM_GM_REVIEW_PENDING
    mockState.selectQueue = [];
    mockState.sessionUser = { id: "u-ns", name: "Matron", email: "ns@acme.test", role: "nursing_super" };
    mockState.currentStaff = { staffId: 60, role: "Nursing Superintendent", name: "Matron" };
    mockState.selectQueue.push(
      [], // aconStaff
      [], // managementApprovers
      [], // acrSettings
      [{ id: 1 }], // nursingSupers (sets isDeptIncharge=true, so reportingUserId check is skipped)
      [], // staffDepartments (MGT check)
      [], // departmentLeaders
      [], // staffSupervisors
      [], // acrReports (staffId)
      [
        {
          id: 7,
          acrNumber: "ACR-2026-007",
          workflowTrack: "CLINICAL",
          status: "NURSING_SUPER_REVIEW_PENDING",
          isLocked: false,
        },
      ],
      [
        {
          id: 7,
          acrNumber: "ACR-2026-007",
          workflowTrack: "CLINICAL",
          status: "HR_AGM_GM_REVIEW_PENDING",
        },
      ],
      [],
      [{ id: 4, action: "NURSING_SUPER_REVIEW_COMPLETED" }]
    );

    const res2 = await app.request("/api/acr/reports/7/nursing-super-review", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nursingSuperRemarks: "Clinical skills verified.",
        nursingSuperDecision: "Verified Competent",
        nursingSuperScore: 94.1,
        submit: true,
      }),
    });
    expect(res2.status).toBe(200);
    expect((await res2.json()).status).toBe("HR_AGM_GM_REVIEW_PENDING");

    // 3. Clinical GM Review (after HR & AGM already reviewed) -> MS_REVIEW_PENDING
    mockState.selectQueue = [];
    mockState.sessionUser = { id: "u-gm", name: "Subhash", email: "gm@acme.test", role: "staff" };
    mockState.currentStaff = { staffId: 70, role: "General Manager", name: "Subhash" };
    mockState.selectQueue.push(
      [], // aconStaff
      [], // managementApprovers
      [], // acrSettings
      [], // nursingSupers
      [], // staffDepartments (MGT check)
      [], // departmentLeaders
      [], // staffSupervisors
      [], // acrReports (staffId)
      [], // acrReports (userId)
      [
        {
          id: 7,
          acrNumber: "ACR-2026-007",
          workflowTrack: "CLINICAL",
          status: "HR_AGM_GM_REVIEW_PENDING",
          hrReviewedAt: new Date(),
          agmReviewedAt: new Date(),
          msOfficerName: "Medical Superintendent",
          msUserId: "u-ms",
          reportingWeightedScore: "94.1",
          isLocked: false,
        },
      ],
      [
        {
          id: 7,
          acrNumber: "ACR-2026-007",
          workflowTrack: "CLINICAL",
          status: "MS_REVIEW_PENDING",
        },
      ],
      [],
      [{ id: 7, action: "GM_REVIEW_COMPLETED" }]
    );

    const res3 = await app.request("/api/acr/reports/7/gm-review", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        gmRemarks: "Endorsed by GM.",
        gmAdjustedScore: 94.1,
        gmRecommendedGrade: "OUTSTANDING",
        recommendIncrement: true,
        recommendPromotion: true,
        submit: true,
      }),
    });
    expect(res3.status).toBe(200);
    expect((await res3.json()).status).toBe("MS_REVIEW_PENDING");
  });

  it("routes non-clinical Dept. In-Charge directly to HR/AGM/GM parallel stage and advances to MS/COO only when all 3 submit", async () => {
    // 1. Non-Clinical Dept In-Charge -> HR_AGM_GM_REVIEW_PENDING (no Executive step)
    mockState.sessionUser = { id: "u-rep", name: "Maheshwar", email: "mah@acme.test", role: "staff" };
    mockState.currentStaff = { staffId: 50, role: "Store In-Charge", name: "Maheshwar" };
    mockState.selectQueue.push(
      [], // aconStaff
      [], // managementApprovers
      [], // acrSettings
      [], // nursingSupers
      [], // staffDepartments (MGT check)
      [{ id: 1 }], // departmentLeaders
      [], // staffSupervisors
      [{ id: 14 }], // acrReports (reportingStaffId)
      [
        {
          id: 14,
          acrNumber: "ACR-2026-014",
          staffSource: "hospital",
          staffId: 108,
          workflowTrack: "GENERAL",
          reportingStaffId: 50,
          reportingUserId: "u-rep",
          reportingOfficerName: "Maheshwar",
          status: "DEPT_REVIEW_PENDING",
          isLocked: false,
        },
      ],
      [{ criterionCode: "p1", weightage: 100, selfScore: "9", reportingScore: "8.5" }],
      [
        {
          id: 14,
          acrNumber: "ACR-2026-014",
          workflowTrack: "GENERAL",
          status: "HR_AGM_GM_REVIEW_PENDING",
        },
      ],
      [{ criterionCode: "p1", weightage: 100, selfScore: "9", reportingScore: "8.5" }],
      [{ id: 3, action: "DEPT_REVIEW_COMPLETED" }]
    );

    const app = buildApp();
    const res1 = await app.request("/api/acr/reports/14/dept-review", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reportingRemarks: "Good store control.",
        integrity: "Beyond Doubt",
        scores: [{ criterionCode: "p1", reportingScore: 8.5, evaluatorComment: "OK" }],
        submit: true,
      }),
    });
    expect(res1.status).toBe(200);
    expect((await res1.json()).status).toBe("HR_AGM_GM_REVIEW_PENDING");

    // 2. GM submits first (HR & AGM still pending) -> remains HR_AGM_GM_REVIEW_PENDING
    mockState.selectQueue = [];
    mockState.sessionUser = { id: "u-gm", name: "Subhash", email: "gm@acme.test", role: "staff" };
    mockState.currentStaff = { staffId: 70, role: "General Manager", name: "Subhash" };
    mockState.selectQueue.push(
      [], [], [], [], [], [], [], [], [],
      [
        {
          id: 14,
          acrNumber: "ACR-2026-014",
          workflowTrack: "GENERAL",
          status: "HR_AGM_GM_REVIEW_PENDING",
          hrReviewedAt: null,
          agmReviewedAt: null,
          reportingWeightedScore: "85",
          isLocked: false,
        },
      ],
      [
        {
          id: 14,
          acrNumber: "ACR-2026-014",
          workflowTrack: "GENERAL",
          status: "HR_AGM_GM_REVIEW_PENDING",
          gmReviewedAt: new Date().toISOString(),
        },
      ],
      [],
      [{ id: 4, action: "GM_REVIEW_COMPLETED" }]
    );

    const gmFirst = await app.request("/api/acr/reports/14/gm-review", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        gmRemarks: "GM parallel calibration.",
        gmAdjustedScore: 85,
        gmRecommendedGrade: "VERY_GOOD",
        submit: true,
      }),
    });
    expect(gmFirst.status).toBe(200);
    expect((await gmFirst.json()).status).toBe("HR_AGM_GM_REVIEW_PENDING");

    // 3. AGM submits last (HR & GM already done) -> advances to MS_REVIEW_PENDING
    mockState.selectQueue = [];
    mockState.sessionUser = { id: "u-agm", name: "AGM User", email: "agm@acme.test", role: "staff" };
    mockState.currentStaff = { staffId: 75, role: "Assistant General Manager", name: "AGM User" };
    mockState.selectQueue.push(
      [], [], [], [], [], [], [], [], [],
      [
        {
          id: 14,
          acrNumber: "ACR-2026-014",
          workflowTrack: "GENERAL",
          status: "HR_AGM_GM_REVIEW_PENDING",
          hrReviewedAt: new Date(),
          gmReviewedAt: new Date(),
          msOfficerName: "MS / COO",
          msUserId: "u-ms",
          isLocked: false,
        },
      ],
      [
        {
          id: 14,
          acrNumber: "ACR-2026-014",
          workflowTrack: "GENERAL",
          status: "MS_REVIEW_PENDING",
        },
      ],
      [],
      [{ id: 5, action: "AGM_REVIEW_COMPLETED" }]
    );

    const agmLast = await app.request("/api/acr/reports/14/agm-review", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        agmRemarks: "AGM parallel endorsement.",
        agmRecommendedGrade: "VERY_GOOD",
        submit: true,
      }),
    });
    expect(agmLast.status).toBe(200);
    expect((await agmLast.json()).status).toBe("MS_REVIEW_PENDING");
  });

  it("blocks reviewers/HR from evaluating or skipping their own ACR dossier", async () => {
    mockState.sessionUser = { id: "u-hr", name: "HR Lead", email: "hr@acme.test", role: "hr" };
    mockState.currentStaff = { staffId: 88, role: "hr", name: "HR Lead" };

    // 1. HR trying to evaluate own ACR at Dept Review -> 403
    mockState.selectQueue.push(
      [], // aconStaff
      [], // managementApprovers
      [], // acrSettings
      [], // nursingSupers
      [], // staffDepartments
      [], // departmentLeaders
      [], // staffSupervisors
      [], // acrReports (staffId)
      [], // acrReports (userId)
      [
        {
          id: 88,
          acrNumber: "ACR-2026-088",
          staffSource: "hospital",
          staffId: 88, // own dossier!
          status: "DEPT_REVIEW_PENDING",
          isLocked: false,
        },
      ]
    );

    const app = buildApp();
    const evalRes = await app.request("/api/acr/reports/88/dept-review", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reportingRemarks: "Self review",
        integrity: "Beyond Doubt",
        scores: [],
        submit: true,
      }),
    });
    expect(evalRes.status).toBe(403);

    // 2. HR trying to skip stage on own ACR -> 403
    mockState.selectQueue = [];
    mockState.selectQueue.push([], [], [], [], [], [], [], [], [], [
      {
        id: 88,
        acrNumber: "ACR-2026-088",
        staffSource: "hospital",
        staffId: 88, // own dossier!
        workflowTrack: "GENERAL",
        status: "DEPT_REVIEW_PENDING",
        isLocked: false,
      },
    ]);
    const selfSkipRes = await app.request("/api/acr/reports/88/skip-stage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Bypass own stage" }),
    });
    expect(selfSkipRes.status).toBe(403);
  });

  it("allows HR to skip one workflow stage on another staff member's dossier with audit trail", async () => {
    // 1. Non-HR blocked (403)
    mockState.sessionUser = { id: "u-emp", name: "Staff", email: "emp@acme.test", role: "staff" };
    mockState.currentStaff = { staffId: 108, role: "Store Executive", name: "Staff" };
    mockState.selectQueue.push([], [], [], [], [], [], [], [], []);
    const app = buildApp();
    const forbidden = await app.request("/api/acr/reports/14/skip-stage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Skip please" }),
    });
    expect(forbidden.status).toBe(403);

    // 2. HR skips HR_AGM_GM_REVIEW_PENDING -> MS_REVIEW_PENDING
    mockState.selectQueue = [];
    mockState.sessionUser = { id: "u-hr", name: "Rohit", email: "rohit@acme.test", role: "hr" };
    mockState.currentStaff = { staffId: 88, role: "hr", name: "Rohit" };
    mockState.selectQueue.push(
      [], // aconStaff
      [], // managementApprovers
      [], // acrSettings
      [], // nursingSupers
      [], // staffDepartments
      [], // departmentLeaders
      [], // staffSupervisors
      [], // acrReports (staffId)
      [], // acrReports (userId)
      [
        {
          id: 14,
          acrNumber: "ACR-2026-014",
          staffSource: "hospital",
          staffId: 108,
          employeeName: "Sanatombi",
          workflowTrack: "GENERAL",
          status: "HR_AGM_GM_REVIEW_PENDING",
          msUserId: "u-ms",
          isLocked: false,
        },
      ],
      [
        {
          id: 14,
          acrNumber: "ACR-2026-014",
          staffSource: "hospital",
          staffId: 108,
          workflowTrack: "GENERAL",
          status: "MS_REVIEW_PENDING",
        },
      ],
      [],
      [{ id: 5, action: "SKIPPED_WORKFLOW_STAGE" }]
    );

    const res = await app.request("/api/acr/reports/14/skip-stage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Parallel reviewers unavailable before cycle close" }),
    });
    expect(res.status).toBe(200);
    expect((await res.json()).status).toBe("MS_REVIEW_PENDING");
    expect(
      mockState.insertedPayloads.some((p) => p.action === "SKIPPED_WORKFLOW_STAGE")
    ).toBe(true);
  });

  it("allows HR to exempt specific staff from the entire ACR process and restores them cleanly", async () => {
    // 1. Non-HR blocked (403)
    mockState.sessionUser = { id: "u-emp", name: "Staff", email: "emp@acme.test", role: "staff" };
    mockState.currentStaff = { staffId: 108, role: "Store Executive", name: "Staff" };
    mockState.selectQueue.push([], [], [], [], [], [], [], [], []);
    const app = buildApp();
    const forbidden = await app.request("/api/acr/exemptions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        staffSource: "hospital",
        staffId: 210,
        reason: "Visiting Consultant",
      }),
    });
    expect(forbidden.status).toBe(403);

    // 2. HR exempts staffId=210 and removes open unlocked dossier
    mockState.selectQueue = [];
    mockState.sessionUser = { id: "u-hr", name: "Rohit", email: "rohit@acme.test", role: "hr" };
    mockState.currentStaff = { staffId: 88, role: "hr", name: "Rohit" };
    mockState.selectQueue.push(
      [], // aconStaff
      [], // managementApprovers
      [], // acrSettings
      [], // nursingSupers
      [], // staffDepartments
      [], // departmentLeaders
      [], // staffSupervisors
      [], // acrReports (staffId)
      [], // acrReports (userId)
      [{ staffId: 210, employeeCode: "DR-210", name: "Dr. Visiting", role: "Visiting Consultant" }],
      [{ name: "Obstetrics & Gynaecology" }],
      [] // existing exemption
    );
    mockState.deleteReturningQueue.push([{ id: 55 }]);

    const exemptRes = await app.request("/api/acr/exemptions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        staffSource: "hospital",
        staffId: 210,
        reason: "Visiting Consultant exempt from annual ACR",
        removeOpenDossiers: true,
      }),
    });
    expect(exemptRes.status).toBe(201);
    const exemptJson = await exemptRes.json();
    expect(exemptJson.removedDossierCount).toBe(1);
    expect(exemptJson.exemption.employeeName).toBe("Dr. Visiting");
    expect(mockState.deleteCalls).toBe(1);

    // 3. Individual ACR creation for exempted staff is blocked (409)
    mockState.selectQueue = [];
    mockState.selectQueue.push(
      [], // aconStaff
      [], // managementApprovers
      [], // acrSettings
      [], // nursingSupers
      [], // staffDepartments
      [], // departmentLeaders
      [], // staffSupervisors
      [], // acrReports (staffId)
      [], // acrReports (userId)
      [{ id: 1, code: "FY-2026-27", startDate: "2026-04-01", endDate: "2027-03-31" }],
      [{ id: 9, staffSource: "hospital", staffId: 210, employeeName: "Dr. Visiting", reason: "Visiting Consultant exempt from annual ACR", active: true }]
    );
    const createBlockedRes = await app.request("/api/acr/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cycleId: 1,
        staffSource: "hospital",
        staffId: 210,
      }),
    });
    expect(createBlockedRes.status).toBe(409);

    // 4. HR restores staff member back to ACR process
    mockState.selectQueue = [];
    mockState.selectQueue.push([], [], [], [], [], [], [], [], []);
    const restoreRes = await app.request("/api/acr/exemptions/9", {
      method: "DELETE",
    });
    expect(restoreRes.status).toBe(200);
    const restoreJson = await restoreRes.json();
    expect(restoreJson.restored).toBe(true);
    expect(mockState.updatedPayloads.some((p) => p.active === false)).toBe(true);
  });

  it("skips exempted staff during bulk ACR cycle initialization", async () => {
    mockState.sessionUser = { id: "u-hr", name: "Rohit", email: "rohit@acme.test", role: "hr" };
    mockState.currentStaff = { staffId: 88, role: "hr", name: "Rohit" };
    mockState.selectQueue.push(
      [], // aconStaff
      [], // managementApprovers
      [], // acrSettings
      [], // nursingSupers
      [], // staffDepartments
      [], // departmentLeaders
      [], // staffSupervisors
      [], // acrReports (staffId)
      [], // acrReports (userId)
      [{ id: 1, code: "FY-2026-27", title: "FY 2026-27", startDate: "2026-04-01", endDate: "2027-03-31" }],
      [{ entity: "ACME Fertility & HealthCare Centre", gmName: "GM", mdName: "MD" }], // acrSettings
      [], // acrCriteria
      [], // existing acrReports in cycle
      [{ staffSource: "hospital", staffId: 210 }], // active acrExemptions
      // Hospital staff loop: 1 exempted (210), 1 enrolled (211)
      [
        { staffId: 210, version: 1, employeeCode: "DR-210", name: "Dr. Exempt", role: "Visiting Consultant", userId: null },
        { staffId: 211, version: 1, employeeCode: "EMP-211", name: "N. Active", role: "Store Executive", userId: null },
      ],
      [{ staffId: 211, departmentId: 5, departmentName: "Purchase & Store", departmentHead: "Head", isClinical: false }],
      [], // nursingSupers
      [], // departmentLeaders
      [], // staffSupervisors
      // computeBiometricAndCbtForStaff for staffId 211: attendance, rosters, leaveRequests, examAttempts
      [],
      [],
      [],
      []
    );

    const app = buildApp();
    const res = await app.request("/api/acr/cycles/1/initialize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entity: "ACME Fertility & HealthCare Centre",
        releaseImmediately: false,
      }),
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.exemptedCount).toBe(1);
    expect(json.createdCount).toBe(1);
  });

  it("blocks regular staff from customizing their own KPIs (HR/Admin only)", async () => {
    mockState.sessionUser = { id: "u-emp", name: "Sanatombi", email: "sana@acme.test", role: "staff" };
    mockState.currentStaff = { staffId: 108, role: "Senior Store Executive", name: "Sanatombi" };

    mockState.selectQueue.push([], [], [], [], [], [], [], [], []);
    const app = buildApp();
    const forbidden = await app.request("/api/acr/reports/14/kpis", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kpis: [{ criterionSection: "Ops", criterionTitle: "Inventory Accuracy", weightage: 100 }],
      }),
    });
    expect(forbidden.status).toBe(403);
  });

  it("allows HR/Admin to set department-specific KPIs and individual staff KPIs", async () => {
    mockState.sessionUser = { id: "u-hr", name: "Rohit", email: "rohit@acme.test", role: "hr" };
    mockState.currentStaff = { staffId: 88, role: "hr", name: "Rohit" };

    // 1. HR creates department-specific KPI
    mockState.selectQueue.push([], [], [], [], [], [], [], [], []);
    const app = buildApp();
    const createCritRes = await app.request("/api/acr/criteria", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        departmentId: 5,
        departmentName: "Purchase & Store",
        staffSource: "hospital",
        section: "Vendor SLA",
        title: "PO Turnaround within 24h",
        weightage: 100,
      }),
    });
    expect(createCritRes.status).toBe(201);
    const critInserted = mockState.insertedPayloads.find((p) => p.departmentId === 5);
    expect(critInserted).toBeDefined();
    expect(critInserted.staffSource).toBe("hospital");

    // 2. HR customizes KPIs for an individual staff dossier while preserving existing reportingScore
    mockState.selectQueue = [];
    mockState.selectQueue.push(
      [], [], [], [], [], [], [], [], [],
      [{ id: 14, staffSource: "hospital", staffId: 108, status: "DEPT_REVIEW_PENDING", isLocked: false }],
      [{ criterionCode: "p1", reportingScore: "9.0", evaluatorComment: "Strong control" }],
      [{ id: 14, staffSource: "hospital", staffId: 108, status: "DEPT_REVIEW_PENDING", reportingWeightedScore: "100" }],
      [{ criterionCode: "p1", weightage: 100, reportingScore: "9.0" }],
      [{ id: 11, action: "UPDATED_KPI_LIST" }]
    );

    const hrKpiRes = await app.request("/api/acr/reports/14/kpis", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kpis: [
          {
            criterionCode: "p1",
            criterionSection: "Store Control",
            criterionTitle: "Zero Stock-Out",
            weightage: 100,
          },
        ],
      }),
    });
    expect(hrKpiRes.status).toBe(200);
    const kpiRows = mockState.insertedPayloads.filter((p) => Array.isArray(p)).pop();
    expect(kpiRows[0].reportingScore).toBe("9.0");
  });

  it("deduplicates staff-options by staffId across hospital and acon", async () => {
    mockState.sessionUser = { id: "u-hr", name: "Rohit", email: "rohit@acme.test", role: "hr" };
    mockState.currentStaff = { staffId: 88, role: "hr", name: "Rohit" };
    mockState.selectQueue.push(
      [], // aconStaff
      [], // managementApprovers
      [], // acrSettings
      [], // nursingSupers
      [], // staffDepartments
      [], // departmentLeaders
      [], // staffSupervisors
      [], // acrReports (staffId)
      [], // acrReports (userId)
      // hospitalRows (with duplicate staffId 31)
      [
        { staffId: 31, employeeCode: "EMP-31", name: "Chungkham Nikita", designation: "Staff Nurse", departmentName: "Clinical" },
        { staffId: 31, employeeCode: "EMP-31", name: "Chungkham Nikita", designation: "Staff Nurse", departmentName: "Clinical" },
        { staffId: 32, employeeCode: "EMP-32", name: "Narmada Khomdram", designation: "Executive", departmentName: "Front Office" },
      ],
      // aconRows
      [
        { staffId: 10, employeeCode: "ACN-10", name: "Principal", designation: "Principal", departmentName: "Academic" },
        { staffId: 10, employeeCode: "ACN-10", name: "Principal", designation: "Principal", departmentName: "Academic" },
      ],
      // activeExemptions
      [{ staffSource: "hospital", staffId: 32, reason: "Exempted" }]
    );

    const app = buildApp();
    const res = await app.request("/api/acr/staff-options");
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.hospital).toHaveLength(2);
    expect(json.acon).toHaveLength(1);
    expect(json.hospital.find((s: any) => s.staffId === 32).isExempted).toBe(true);
  });

  it("enforces total weightage === 100% on PUT /api/acr/criteria/set for Dept and Category templates", async () => {
    mockState.sessionUser = { id: "u-hr", name: "Rohit", email: "rohit@acme.test", role: "hr" };
    mockState.currentStaff = { staffId: 88, role: "hr", name: "Rohit" };

    // 1. Rejects totalWeight != 100% (400)
    mockState.selectQueue.push([], [], [], [], [], [], [], [], []);
    const app = buildApp();
    const badRes = await app.request("/api/acr/criteria/set", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scope: "department",
        departmentId: 5,
        departmentName: "Purchase & Store",
        staffSource: "hospital",
        kpis: [
          { section: "SLA", title: "PO Turnaround", weightage: 40 },
          { section: "Audit", title: "Cold Chain Logs", weightage: 35 },
        ],
      }),
    });
    expect(badRes.status).toBe(400);

    // 2. Accepts totalWeight === 100% (200)
    mockState.selectQueue = [];
    mockState.selectQueue.push(
      [], [], [], [], [], [], [], [], [],
      [] // existingRows for scope
    );
    const okRes = await app.request("/api/acr/criteria/set", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scope: "department",
        departmentId: 5,
        departmentName: "Purchase & Store",
        staffSource: "hospital",
        kpis: [
          { section: "SLA", title: "PO Turnaround", weightage: 60 },
          { section: "Audit", title: "Cold Chain Logs", weightage: 40 },
        ],
      }),
    });
    expect(okRes.status).toBe(200);
    const json = await okRes.json();
    expect(json).toHaveLength(2);
  });

  it("evaluates HR KPI matrix on PUT /api/acr/reports/:id/hr-review with 100% weightage check", async () => {
    mockState.sessionUser = { id: "u-hr", name: "Rohit", email: "rohit@acme.test", role: "hr" };
    mockState.currentStaff = { staffId: 88, role: "hr", name: "Rohit" };

    // 1. Rejects HR KPIs not totaling 100%
    mockState.selectQueue.push([], [], [], [], [], [], [], [], []);
    const app = buildApp();
    const badRes = await app.request("/api/acr/reports/14/hr-review", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        hrRemarks: "Checking",
        hrBiometricVerified: true,
        hrKpis: [
          { code: "hr1", section: "Attendance", title: "Punctuality", weightage: 50, score: 8, comment: "" },
        ],
        submit: true,
      }),
    });
    expect(badRes.status).toBe(400);

    // 2. Computes weighted HR KPI score and saves without pre-filled scores
    mockState.selectQueue = [];
    mockState.selectQueue.push(
      [], [], [], [], [], [], [], [], [],
      [
        {
          id: 14,
          acrNumber: "ACR-2026-014",
          staffSource: "hospital",
          staffId: 108,
          status: "HR_AGM_GM_REVIEW_PENDING",
          agmReviewedAt: null,
          gmReviewedAt: null,
          isLocked: false,
        },
      ],
      [
        {
          id: 14,
          acrNumber: "ACR-2026-014",
          status: "HR_AGM_GM_REVIEW_PENDING",
          hrWeightedScore: "87",
        },
      ],
      [],
      [{ id: 12, action: "HR_REVIEW_COMPLETED" }]
    );

    const okRes = await app.request("/api/acr/reports/14/hr-review", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        hrRemarks: "Strong attendance and statutory compliance.",
        hrBiometricVerified: true,
        hrKpis: [
          { code: "hr1", section: "Attendance", title: "Biometric Attendance", weightage: 40, score: 9, comment: "Punctual" },
          { code: "hr2", section: "Leave", title: "Leave Discipline", weightage: 30, score: 8, comment: "Approved leaves only" },
          { code: "hr3", section: "Policy", title: "NABH Training", weightage: 30, score: 9, comment: "Completed" },
        ],
        submit: true,
      }),
    });
    expect(okRes.status).toBe(200);
    const reportUpdate = mockState.updatedPayloads.find((u) => "hrWeightedScore" in u);
    expect(reportUpdate).toBeDefined();
    // (0.9*40 + 0.8*30 + 0.9*30) = 36 + 24 + 27 = 87
    expect(reportUpdate.hrWeightedScore).toBe("87");
  });

  it("redacts staff selfScore from Dept. In-Charge and Nursing Supervisor (and incharge score from Nursing Supervisor), while keeping both visible for HR/Admin", async () => {
    const sampleReport = {
      id: 14,
      acrNumber: "ACR-2026-014",
      staffSource: "hospital",
      staffId: 108,
      workflowTrack: "CLINICAL",
      reportingStaffId: 55,
      reportingWeightedScore: "88",
      status: "DEPT_REVIEW_PENDING",
      isLocked: false,
    };
    const sampleScores = [
      { id: 1, reportId: 14, criterionCode: "k1", weightage: 100, selfScore: "9", reportingScore: "8.8" },
    ];

    // 1. Dept. In-Charge sees selfScore: null, but sees own reportingScore
    mockState.sessionUser = { id: "u-dept", name: "Dept Head", email: "head@acme.test", role: "staff" };
    mockState.currentStaff = { staffId: 55, role: "Head", name: "Dept Head" };
    mockState.selectQueue = [
      [], [], [], [], [], [], [], [],
      [sampleReport], // GET /acr/reports/:id
      [sampleReport], // fetchFullReportById -> report
      sampleScores,   // fetchFullReportById -> scores
      [],             // fetchFullReportById -> auditLogs
    ];
    const app = buildApp();
    const deptRes = await app.request("/api/acr/reports/14");
    expect(deptRes.status).toBe(200);
    const deptJson = await deptRes.json();
    expect(deptJson.scores[0].selfScore).toBeNull();
    expect(deptJson.scores[0].reportingScore).toBe("8.8");

    // 2. Nursing Supervisor sees selfScore: null AND reportingScore/reportingWeightedScore: null
    mockState.sessionUser = { id: "u-ns", name: "Matron", email: "ns@acme.test", role: "staff" };
    mockState.currentStaff = { staffId: 77, role: "Nursing Supervisor", name: "Matron" };
    mockState.selectQueue = [
      [], [], [], [{ staffId: 77 }], [], [], [], [],
      [sampleReport],
      [sampleReport],
      sampleScores,
      [],
    ];
    const nsRes = await app.request("/api/acr/reports/14");
    expect(nsRes.status).toBe(200);
    const nsJson = await nsRes.json();
    expect(nsJson.scores[0].selfScore).toBeNull();
    expect(nsJson.scores[0].reportingScore).toBeNull();
    expect(nsJson.reportingWeightedScore).toBeNull();

    // 3. HR sees both selfScore and reportingScore
    mockState.sessionUser = { id: "u-hr", name: "Rohit", email: "rohit@acme.test", role: "hr" };
    mockState.currentStaff = { staffId: 88, role: "hr", name: "Rohit" };
    mockState.selectQueue = [
      [], [], [], [], [], [], [], [], [],
      [sampleReport],
      [sampleReport],
      sampleScores,
      [],
    ];
    const hrRes = await app.request("/api/acr/reports/14");
    expect(hrRes.status).toBe(200);
    const hrJson = await hrRes.json();
    expect(hrJson.scores[0].selfScore).toBe("9");
    expect(hrJson.scores[0].reportingScore).toBe("8.8");
    expect(hrJson.reportingWeightedScore).toBe("88");
  });

  it("hides all higher-level scores and grades from the appraisee until status is COMPLETED", async () => {
    const inProgressReport = {
      id: 14,
      acrNumber: "ACR-2026-014",
      staffSource: "hospital",
      staffId: 108,
      workflowTrack: "CLINICAL",
      reportingStaffId: 55,
      status: "MS_REVIEW_PENDING",
      reportingWeightedScore: "88",
      nursingSuperDecision: "Verified Competent",
      nursingSuperScore: "90",
      hrWeightedScore: "85",
      hrKpiScores: [{ code: "hr1", section: "Attendance", title: "Punctuality", weightage: 100, score: 9, comment: "Good" }],
      agmRecommendedGrade: "VERY_GOOD",
      gmAdjustedScore: "87",
      gmRecommendedGrade: "VERY_GOOD",
      msClinicalEndorsement: "Endorsed",
      msRecommendedGrade: "VERY_GOOD",
      mdFinalGrade: "NA",
      isLocked: false,
    };
    const scores = [
      { id: 1, reportId: 14, criterionCode: "k1", weightage: 100, selfScore: "8", reportingScore: "9", nursingSuperScore: "8.5", evaluatorComment: "Strong" },
    ];

    // 1. Employee while in progress -> higher scores & grades redacted
    mockState.sessionUser = { id: "u-emp", name: "Staff", email: "emp@acme.test", role: "staff" };
    mockState.currentStaff = { staffId: 108, role: "Staff Nurse", name: "Staff" };
    mockState.selectQueue = [
      [], [], [], [], [], [], [], [], [],
      [inProgressReport],
      [inProgressReport],
      scores,
      [],
    ];
    const app = buildApp();
    const pendingRes = await app.request("/api/acr/reports/14");
    expect(pendingRes.status).toBe(200);
    const pendingJson = await pendingRes.json();
    expect(pendingJson.scores[0].selfScore).toBe("8");
    expect(pendingJson.scores[0].reportingScore).toBeNull();
    expect(pendingJson.scores[0].nursingSuperScore).toBeNull();
    expect(pendingJson.scores[0].evaluatorComment).toBe("");
    expect(pendingJson.reportingWeightedScore).toBeNull();
    expect(pendingJson.nursingSuperScore).toBeNull();
    expect(pendingJson.nursingSuperDecision).toBe("NA");
    expect(pendingJson.hrWeightedScore).toBeNull();
    expect(pendingJson.hrKpiScores[0].score).toBeNull();
    expect(pendingJson.agmRecommendedGrade).toBe("NA");
    expect(pendingJson.gmAdjustedScore).toBeNull();
    expect(pendingJson.gmRecommendedGrade).toBe("NA");
    expect(pendingJson.msRecommendedGrade).toBe("NA");
    expect(pendingJson.mdFinalGrade).toBe("NA");

    // 2. Employee once COMPLETED -> finalized scores & grades visible
    const completedReport = { ...inProgressReport, status: "COMPLETED", mdFinalGrade: "VERY_GOOD", isLocked: true };
    mockState.selectQueue = [
      [], [], [], [], [], [], [], [], [],
      [completedReport],
      [completedReport],
      scores,
      [],
    ];
    const doneRes = await app.request("/api/acr/reports/14");
    expect(doneRes.status).toBe(200);
    const doneJson = await doneRes.json();
    expect(doneJson.scores[0].reportingScore).toBe("9");
    expect(doneJson.reportingWeightedScore).toBe("88");
    expect(doneJson.gmAdjustedScore).toBe("87");
    expect(doneJson.mdFinalGrade).toBe("VERY_GOOD");
  });

  it("builds a multi-sheet ACR Excel workbook with native OOXML charts", async () => {
    const JSZip = (await import("jszip")).default;
    const { generateAcrExcelBuffer } = await import("../../src/lib/acr-excel-export");
    const sampleReports: any[] = [
      {
        id: 1,
        acrNumber: "ACR-2026-001",
        cycleId: 1,
        entity: "ACME Fertility & HealthCare Centre",
        staffSource: "hospital",
        staffId: 101,
        employeeCode: "EMP-101",
        employeeName: "Sister Anita",
        designation: "Staff Nurse",
        departmentId: 1,
        departmentName: "ICU",
        staffCategory: "NURSING_CLINICAL",
        workflowTrack: "CLINICAL",
        reportingOfficerName: "Matron",
        totalWorkingDays: 300,
        daysPresent: 290,
        unapprovedAbsences: 0,
        lateMarksCount: 2,
        gmAdjustedScore: 91,
        gmRecommendedGrade: "OUTSTANDING",
        msRecommendedGrade: "OUTSTANDING",
        mdFinalGrade: "OUTSTANDING",
        agmRecommendedGrade: "VERY_GOOD",
        recommendIncrement: true,
        recommendPromotion: true,
        status: "COMPLETED",
        scores: [
          {
            id: 1,
            reportId: 1,
            criterionId: 1,
            criterionCode: "k1",
            criterionSection: "Clinical",
            criterionTitle: "Patient Care",
            criterionDescription: "",
            weightage: 100,
            selfScore: 9,
            reportingScore: 9,
            nursingSuperScore: 9,
            evaluatorComment: "",
          },
        ],
      },
    ];

    const bytes = await generateAcrExcelBuffer(sampleReports, "FY-2026-27");
    const zip = await JSZip.loadAsync(bytes);
    expect(zip.file("xl/workbook.xml")).toBeTruthy();
    expect(zip.file("xl/charts/chart1.xml")).toBeTruthy();
    expect(zip.file("xl/charts/chart2.xml")).toBeTruthy();
    expect(zip.file("xl/charts/chart3.xml")).toBeTruthy();
    expect(zip.file("xl/drawings/drawing1.xml")).toBeTruthy();
    const chart1Xml = await zip.file("xl/charts/chart1.xml")!.async("string");
    expect(chart1Xml).toContain("Department Performance");
  });

  it("computes organization-level weighted composite score across Dept, Nursing Super, and HR KPIs", async () => {
    const { computeCompositeAcrScore } = await import("../../server/services/acr-engine");

    // Clinical: 70*0.4 + 100*0.4 + 70*0.2 = 28 + 40 + 14 = 82.0%
    expect(
      computeCompositeAcrScore(
        {
          workflowTrack: "CLINICAL",
          reportingWeightedScore: "70.0",
          nursingSuperScore: "100.0",
          hrWeightedScore: "70.0",
        },
        { deptWeightPct: 40, nursingSuperWeightPct: 40, hrWeightPct: 20 }
      )
    ).toBe(82);

    // Non-Clinical: normalizes across Dept (40) and HR (20) -> (60*40 + 90*20) / 60 = 70.0%
    expect(
      computeCompositeAcrScore(
        {
          workflowTrack: "GENERAL",
          reportingWeightedScore: "60.0",
          nursingSuperScore: null,
          hrWeightedScore: "90.0",
        },
        { deptWeightPct: 40, nursingSuperWeightPct: 40, hrWeightPct: 20 }
      )
    ).toBe(70);
  });

  it("enforces 100% total on organization-level score blend weights in PUT /api/acr/settings", async () => {
    mockState.sessionUser = { id: "u-hr", name: "Rohit", email: "rohit@acme.test", role: "hr" };
    mockState.currentStaff = { staffId: 88, role: "hr", name: "Rohit" };
    mockState.selectQueue = [[], [], [], [], [], [], [], [], []];

    const app = buildApp();
    const badRes = await app.request("/api/acr/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entity: "ACME Fertility & HealthCare Centre",
        gmName: "GM",
        mdName: "MD",
        deptWeightPct: 50,
        nursingSuperWeightPct: 40,
        hrWeightPct: 20,
      }),
    });
    expect(badRes.status).toBe(400);

    mockState.selectQueue = [
      [], [], [], [], [], [], [], [], [],
      [], [], [], [], [], [], // resolveUserIdForStaff x5 + existing settings check
    ];
    const okRes = await app.request("/api/acr/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entity: "ACME Fertility & HealthCare Centre",
        gmName: "GM",
        mdName: "MD",
        deptWeightPct: 50,
        nursingSuperWeightPct: 30,
        hrWeightPct: 20,
      }),
    });
    expect(okRes.status).toBe(200);
  });
});
