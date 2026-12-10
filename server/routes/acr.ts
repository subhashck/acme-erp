import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { z } from "zod";
import type { AuthEnv } from "../auth.ts";
import { db, pool } from "../db/client.ts";
import {
  acrAuditLogs,
  acrCriteria,
  acrCycles,
  acrExemptions,
  acrReports,
  acrReportScores,
  acrSettings,
} from "../db/schema-acr.ts";
import { setupAcrDb } from "../db/setup-acr-db.ts";
import {
  aconAttendance,
  aconDepartments,
  aconLeaveRequests,
  aconStaff,
} from "../db/schema-acon.ts";
import {
  attendance,
  departmentLeaders,
  departments,
  leaveRequests,
  managementApprovers,
  nursingSupers,
  rosters,
  shifts,
  staff,
  staffDepartments,
  staffSupervisors,
  user,
} from "../db/schema.ts";
import { examAttempts } from "../db/schema-skill-assessment.ts";
import { sendNotification } from "../utils/notifier.ts";
import { getCurrentStaff, idParam, jsonBody } from "./shared.ts";
import {
  ACR_CATEGORIES,
  ACR_ENTITIES,
  ACR_GRADES,
  ACR_INTEGRITY_OPTIONS,
  ACR_WORKFLOW_STAGES,
  ACR_WORKFLOW_TRACKS,
  DEFAULT_HR_ACR_KPIS,
  clampScore,
  computeBiometricDisciplineStats,
  computeHrKpiWeightedScore,
  computeWeightedScore,
  getGradeFromScore,
  getNextAcrStage,
  inferStaffCategory,
  inferWorkflowTrack,
  sanitizeAcrReportForViewer,
  type AcrActorRole,
  type AcrHrKpiItem,
  type AcrWorkflowStatus,
  type AcrWorkflowTrack,
} from "../services/acr-engine.ts";

let acrTablesInitialized = false;
let acrInitPromise: Promise<void> | null = null;

export async function ensureAcrTablesExist(): Promise<void> {
  if (acrTablesInitialized) return;
  if (!acrInitPromise) {
    acrInitPromise = setupAcrDb()
      .then(() => {
        acrTablesInitialized = true;
      })
      .catch((err) => {
        acrInitPromise = null;
        console.error("Failed to initialize ACR tables:", err);
      });
  }
  await acrInitPromise;
}

async function getCurrentAconStaff(c: Context<AuthEnv>) {
  const session = c.get("session");
  const userId = session?.user?.id;
  const userEmail = session?.user?.email?.trim().toLowerCase();
  if (!userId && !userEmail) return null;

  try {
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
    return row ?? null;
  } catch {
    return null;
  }
}

interface AcrActorContext {
  user: any;
  hospitalStaff: any | null;
  aconStaffRow: any | null;
  isAdmin: boolean;
  isHr: boolean;
  isNursingSuper: boolean;
  isExecutive: boolean;
  isAgm: boolean;
  isGm: boolean;
  isMs: boolean;
  isMd: boolean;
  isDeptIncharge: boolean;
  isManagementApprover: boolean;
  availableRoles: AcrActorRole[];
  displayName: string;
}

async function getAcrActor(c: Context<AuthEnv>): Promise<AcrActorContext> {
  const session = c.get("session");
  const sessionUser = session?.user;
  const userRole = (sessionUser?.role || "").trim().toLowerCase();
  const hospitalStaff = await getCurrentStaff(c);
  const aconStaffRow = await getCurrentAconStaff(c);

  const isAdmin = userRole === "admin";
  const isHr =
    isAdmin ||
    userRole === "hr" ||
    (hospitalStaff?.role || "").trim().toLowerCase() === "hr";

  let isMgmtApprover = false;
  if (hospitalStaff?.staffId) {
    const [approverRow] = await db
      .select({ id: managementApprovers.id })
      .from(managementApprovers)
      .where(
        and(
          eq(managementApprovers.staffId, hospitalStaff.staffId),
          eq(managementApprovers.active, true)
        )
      )
      .limit(1);
    isMgmtApprover = Boolean(approverRow);
  }

  const settingsRows = await db.select().from(acrSettings);
  const combinedRoleStr = `${userRole} ${hospitalStaff?.role || ""} ${aconStaffRow?.designation || ""}`;

  const matchesExecutiveSetting = settingsRows.some(
    (s) =>
      (s.executiveUserId && s.executiveUserId === sessionUser?.id) ||
      (s.executiveStaffId &&
        hospitalStaff?.staffId &&
        Number(s.executiveStaffId) === Number(hospitalStaff.staffId))
  );
  const matchesAgmSetting = settingsRows.some(
    (s) =>
      (s.agmUserId && s.agmUserId === sessionUser?.id) ||
      (s.agmStaffId &&
        hospitalStaff?.staffId &&
        Number(s.agmStaffId) === Number(hospitalStaff.staffId))
  );
  const matchesGmSetting = settingsRows.some(
    (s) =>
      (s.gmUserId && s.gmUserId === sessionUser?.id) ||
      (s.gmStaffId &&
        hospitalStaff?.staffId &&
        Number(s.gmStaffId) === Number(hospitalStaff.staffId))
  );
  const matchesMsSetting = settingsRows.some(
    (s) =>
      (s.msUserId && s.msUserId === sessionUser?.id) ||
      (s.msStaffId &&
        hospitalStaff?.staffId &&
        Number(s.msStaffId) === Number(hospitalStaff.staffId))
  );
  const matchesMdSetting = settingsRows.some(
    (s) =>
      (s.mdUserId && s.mdUserId === sessionUser?.id) ||
      (s.mdStaffId &&
        hospitalStaff?.staffId &&
        Number(s.mdStaffId) === Number(hospitalStaff.staffId))
  );

  let isNursingSuperFromTable = false;
  if (hospitalStaff?.staffId) {
    const [ns] = await db
      .select({ id: nursingSupers.id })
      .from(nursingSupers)
      .where(
        and(
          eq(nursingSupers.staffId, hospitalStaff.staffId),
          eq(nursingSupers.active, true)
        )
      )
      .limit(1);
    isNursingSuperFromTable = Boolean(ns);
  }

  let isMgtDeptStaff = false;
  if (hospitalStaff?.staffId) {
    const [mgtDeptRow] = await db
      .select({ id: staffDepartments.id })
      .from(staffDepartments)
      .innerJoin(departments, eq(staffDepartments.departmentId, departments.id))
      .where(
        and(
          eq(staffDepartments.staffId, hospitalStaff.staffId),
          eq(staffDepartments.status, "Active"),
          sql`LOWER(TRIM(${departments.name})) IN ('mgt', 'management')`
        )
      )
      .limit(1);
    isMgtDeptStaff = Boolean(mgtDeptRow);
  }

  const isExecutive =
    isAdmin ||
    matchesExecutiveSetting ||
    isMgtDeptStaff ||
    Boolean(hospitalStaff?.isExecutive) ||
    isMgmtApprover ||
    userRole === "management" ||
    userRole === "mgt";

  const isNursingSuper =
    isAdmin ||
    isNursingSuperFromTable ||
    /nursing\s*super|matron|nursing\s*director/i.test(combinedRoleStr);

  const isAgm =
    isAdmin ||
    matchesAgmSetting ||
    isMgmtApprover ||
    /assistant\s*general\s*manager|\bagm\b/i.test(combinedRoleStr);

  const isGm =
    isAdmin ||
    matchesGmSetting ||
    isMgmtApprover ||
    /(?<!assistant\s)general\s*manager|\bgm\b/i.test(combinedRoleStr);

  const isMs =
    isAdmin ||
    matchesMsSetting ||
    isMgmtApprover ||
    /medical\s*superintendent|\bms\b|medical\s*director|chief\s*operating\s*officer|\bcoo\b/i.test(
      combinedRoleStr
    );

  const isMd =
    isAdmin ||
    matchesMdSetting ||
    isMgmtApprover ||
    /managing\s*director|\bmd\b/i.test(combinedRoleStr);

  // Check if user is a Dept Incharge / ACON Principal / Assigned reporting officer
  let isDeptIncharge = isAdmin;
  if (!isDeptIncharge && hospitalStaff?.staffId) {
    const [leader] = await db
      .select({ id: departmentLeaders.id })
      .from(departmentLeaders)
      .where(
        or(
          eq(departmentLeaders.headStaffId, hospitalStaff.staffId),
          eq(departmentLeaders.subheadStaffId, hospitalStaff.staffId)
        )
      )
      .limit(1);
    const [sup] = await db
      .select({ id: staffSupervisors.id })
      .from(staffSupervisors)
      .where(
        or(
          eq(staffSupervisors.supervisor1Id, hospitalStaff.staffId),
          eq(staffSupervisors.supervisor2Id, hospitalStaff.staffId)
        )
      )
      .limit(1);
    const [assignedReport] = await db
      .select({ id: acrReports.id })
      .from(acrReports)
      .where(eq(acrReports.reportingStaffId, hospitalStaff.staffId))
      .limit(1);

    if (
      leader ||
      sup ||
      isNursingSuperFromTable ||
      assignedReport ||
      /incharge|in-charge|head|lead|supervisor|nursing\s*super|matron/i.test(
        hospitalStaff.role || ""
      )
    ) {
      isDeptIncharge = true;
    }
  }
  if (!isDeptIncharge && aconStaffRow) {
    const [aconDeptHead] = await db
      .select({ id: aconDepartments.id })
      .from(aconDepartments)
      .where(eq(aconDepartments.headStaffId, aconStaffRow.staffId))
      .limit(1);
    if (
      aconDeptHead ||
      /principal|vice\s*principal|hod/i.test(aconStaffRow.designation || "")
    ) {
      isDeptIncharge = true;
    }
  }
  if (!isDeptIncharge && sessionUser?.id) {
    const [assignedByUser] = await db
      .select({ id: acrReports.id })
      .from(acrReports)
      .where(eq(acrReports.reportingUserId, sessionUser.id))
      .limit(1);
    if (assignedByUser) isDeptIncharge = true;
  }

  const availableRoles: AcrActorRole[] = [];
  if (isHr) availableRoles.push("HR_ADMIN");
  if (hospitalStaff || aconStaffRow) availableRoles.push("EMPLOYEE");
  if (isDeptIncharge) availableRoles.push("DEPT_INCHARGE");
  if (isNursingSuper) availableRoles.push("NURSING_SUPER");
  if (isAgm) availableRoles.push("AGM");
  if (isGm) availableRoles.push("GM");
  if (isMs) availableRoles.push("MS");
  if (isMd) availableRoles.push("MD");

  if (availableRoles.length === 0) {
    availableRoles.push("EMPLOYEE");
  }

  const displayName =
    hospitalStaff?.name ||
    aconStaffRow?.name ||
    sessionUser?.name ||
    sessionUser?.email ||
    "System User";

  return {
    user: sessionUser,
    hospitalStaff,
    aconStaffRow,
    isAdmin,
    isHr,
    isNursingSuper,
    isExecutive,
    isAgm,
    isGm,
    isMs,
    isMd,
    isDeptIncharge,
    isManagementApprover: isMgmtApprover,
    availableRoles,
    displayName,
  };
}

function isAssignedReportingOfficer(actor: AcrActorContext, report: any): boolean {
  if (actor.isHr || actor.isAdmin) return true;
  if (actor.user?.id && report.reportingUserId === actor.user.id) return true;
  if (
    actor.hospitalStaff?.staffId &&
    report.reportingStaffId &&
    Number(actor.hospitalStaff.staffId) === Number(report.reportingStaffId)
  ) {
    return true;
  }
  if (
    actor.aconStaffRow?.staffId &&
    report.reportingStaffId &&
    report.staffSource === "acon" &&
    Number(actor.aconStaffRow.staffId) === Number(report.reportingStaffId)
  ) {
    return true;
  }
  return false;
}

function isOwnAcrReport(actor: AcrActorContext, report: any): boolean {
  if (
    report.staffSource === "hospital" &&
    actor.hospitalStaff?.staffId &&
    Number(actor.hospitalStaff.staffId) === Number(report.staffId)
  ) {
    return true;
  }
  if (
    report.staffSource === "acon" &&
    actor.aconStaffRow?.staffId &&
    Number(actor.aconStaffRow.staffId) === Number(report.staffId)
  ) {
    return true;
  }
  return false;
}

async function getNextAcrNumber(
  entity: string,
  year: number = new Date().getFullYear()
): Promise<string> {
  const isCollege = entity.toLowerCase().includes("college");
  const seqName = isCollege ? "acr.acr_acon_seq" : "acr.acr_hospital_seq";
  const prefix = isCollege ? "ACN" : "ACR";
  const res = await pool.query(`SELECT nextval('${seqName}') AS next_val`);
  const seq = parseInt(res.rows[0].next_val, 10);
  return `${prefix}-${year}-${String(seq).padStart(3, "0")}`;
}

async function computeBiometricAndCbtForStaff(params: {
  staffSource: string;
  staffId: number;
  startDate: string;
  endDate: string;
}) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const effectiveEnd = params.endDate < todayStr ? params.endDate : todayStr;

  if (params.staffSource === "acon") {
    let attRows: Array<{ date: string; status: string; checkIn: string | null; notes: string | null }> = [];
    let leaveRows: Array<{ startDate: string; endDate: string; isHalfDay: boolean }> = [];
    try {
      const rawAtt = await db
        .select({
          date: aconAttendance.date,
          status: aconAttendance.status,
          checkIn: aconAttendance.checkIn,
          notes: aconAttendance.reconciliationNotes,
        })
        .from(aconAttendance)
        .where(
          and(
            eq(aconAttendance.staffId, params.staffId),
            sql`${aconAttendance.date} >= ${params.startDate} AND ${aconAttendance.date} <= ${effectiveEnd}`
          )
        );
      attRows = rawAtt.map((r) => ({
        date: String(r.date).slice(0, 10),
        status: r.status,
        checkIn: r.checkIn,
        notes: r.notes,
      }));

      const rawLeaves = await db
        .select({
          startDate: aconLeaveRequests.startDate,
          endDate: aconLeaveRequests.endDate,
          isHalfDay: aconLeaveRequests.isHalfDay,
        })
        .from(aconLeaveRequests)
        .where(
          and(
            eq(aconLeaveRequests.staffId, params.staffId),
            inArray(aconLeaveRequests.status, ["Approved", "HOD Approved", "Principal Approved"]),
            sql`${aconLeaveRequests.endDate} >= ${params.startDate} AND ${aconLeaveRequests.startDate} <= ${effectiveEnd}`
          )
        );
      leaveRows = rawLeaves.map((l) => ({
        startDate: String(l.startDate).slice(0, 10),
        endDate: String(l.endDate).slice(0, 10),
        isHalfDay: Boolean(l.isHalfDay),
      }));
    } catch {
      // ACON tables might not be initialized yet
    }

    const bio = computeBiometricDisciplineStats({
      attendanceRows: attRows,
      approvedLeaveRows: leaveRows,
      periodStart: params.startDate,
      periodEnd: effectiveEnd,
    });
    return { ...bio, cbtAvgScore: null as number | null };
  }

  // Hospital staff
  const rawAtt = await db
    .select({
      date: attendance.date,
      status: attendance.status,
      checkIn: attendance.checkIn,
      notes: attendance.notes,
    })
    .from(attendance)
    .where(
      and(
        eq(attendance.staffId, params.staffId),
        sql`${attendance.date} >= ${params.startDate} AND ${attendance.date} <= ${effectiveEnd}`
      )
    );

  const rawRosters = await db
    .select({
      date: rosters.date,
      startTime: shifts.startTime,
      isOffDay: shifts.isOffDay,
    })
    .from(rosters)
    .innerJoin(shifts, eq(rosters.shiftId, shifts.id))
    .where(
      and(
        eq(rosters.staffId, params.staffId),
        sql`${rosters.date} >= ${params.startDate} AND ${rosters.date} <= ${effectiveEnd}`
      )
    );

  const rawLeaves = await db
    .select({
      startDate: leaveRequests.startDate,
      endDate: leaveRequests.endDate,
      isHalfDay: leaveRequests.isHalfDay,
    })
    .from(leaveRequests)
    .where(
      and(
        eq(leaveRequests.staffId, params.staffId),
        eq(leaveRequests.status, "Approved"),
        sql`${leaveRequests.endDate} >= ${params.startDate} AND ${leaveRequests.startDate} <= ${effectiveEnd}`
      )
    );

  const bio = computeBiometricDisciplineStats({
    attendanceRows: rawAtt.map((r) => ({
      date: String(r.date).slice(0, 10),
      status: r.status,
      checkIn: r.checkIn,
      notes: r.notes,
    })),
    rosterRows: rawRosters.map((r) => ({
      date: String(r.date).slice(0, 10),
      startTime: r.startTime,
      isOffDay: r.isOffDay,
    })),
    approvedLeaveRows: rawLeaves.map((l) => ({
      startDate: String(l.startDate).slice(0, 10),
      endDate: String(l.endDate).slice(0, 10),
      isHalfDay: Boolean(l.isHalfDay),
    })),
    periodStart: params.startDate,
    periodEnd: effectiveEnd,
  });

  // Check CBT exam attempts average if available
  let cbtAvgScore: number | null = null;
  try {
    const attempts = await db
      .select({
        score: examAttempts.score,
      })
      .from(examAttempts)
      .where(
        and(
          eq(examAttempts.staffId, params.staffId),
          inArray(examAttempts.status, ["completed", "timed_out"]),
          sql`${examAttempts.startedAt} >= ${params.startDate}::date AND ${examAttempts.startedAt} <= (${params.endDate}::date + interval '1 day')`
        )
      );
    if (attempts.length > 0) {
      const sum = attempts.reduce((acc, a) => acc + Number(a.score || 0), 0);
      cbtAvgScore = Number((sum / attempts.length).toFixed(2));
    }
  } catch {
    // Ignore if skill_assessment tables are unavailable
  }

  return { ...bio, cbtAvgScore };
}

function shouldHideSelfScoreFromViewer(
  actor: AcrActorContext,
  report: typeof acrReports.$inferSelect
): boolean {
  const hasHigherOrHrOrOwnAccess =
    actor.isHr ||
    actor.isAdmin ||
    actor.isAgm ||
    actor.isGm ||
    actor.isMs ||
    actor.isMd ||
    isOwnAcrReport(actor, report);
  if (hasHigherOrHrOrOwnAccess) return false;
  return (
    isAssignedReportingOfficer(actor, report) ||
    (actor.isNursingSuper && report.workflowTrack === "CLINICAL")
  );
}

function shouldHideInchargeScoreFromViewer(
  actor: AcrActorContext,
  report: typeof acrReports.$inferSelect
): boolean {
  const hasHigherOrOwnOrInchargeAccess =
    actor.isHr ||
    actor.isAdmin ||
    actor.isAgm ||
    actor.isGm ||
    actor.isMs ||
    actor.isMd ||
    isAssignedReportingOfficer(actor, report) ||
    isOwnAcrReport(actor, report);
  if (hasHigherOrOwnOrInchargeAccess) return false;
  return actor.isNursingSuper && report.workflowTrack === "CLINICAL";
}

function redactScoresForViewer<
  T extends {
    selfScore: string | number | null;
    reportingScore?: string | number | null;
    nursingSuperScore?: string | number | null;
    evaluatorComment?: string | null;
  },
>(
  scores: T[],
  options: {
    hideSelfScore: boolean;
    hideInchargeScore: boolean;
    hideHigherScores: boolean;
  }
): T[] {
  if (!options.hideSelfScore && !options.hideInchargeScore && !options.hideHigherScores) {
    return scores;
  }
  return scores.map((s) => ({
    ...s,
    ...(options.hideSelfScore ? { selfScore: null } : {}),
    ...(options.hideInchargeScore || options.hideHigherScores
      ? { reportingScore: null }
      : {}),
    ...(options.hideHigherScores ? { nursingSuperScore: null, evaluatorComment: "" } : {}),
  }));
}

async function fetchFullReportById(id: number, actor: AcrActorContext) {
  const [report] = await db
    .select()
    .from(acrReports)
    .where(eq(acrReports.id, id))
    .limit(1);
  if (!report) return null;

  const scores = await db
    .select()
    .from(acrReportScores)
    .where(eq(acrReportScores.reportId, id))
    .orderBy(asc(acrReportScores.id));

  const auditLogs = await db
    .select()
    .from(acrAuditLogs)
    .where(eq(acrAuditLogs.reportId, id))
    .orderBy(asc(acrAuditLogs.id));

  const isOnlyAppraisee =
    isOwnAcrReport(actor, report) &&
    !actor.isHr &&
    !actor.isAdmin &&
    !actor.isNursingSuper &&
    !actor.isExecutive &&
    !actor.isAgm &&
    !actor.isGm &&
    !actor.isMs &&
    !actor.isMd &&
    !isAssignedReportingOfficer(actor, report);

  const sanitized = sanitizeAcrReportForViewer(report, { isOnlyAppraisee });
  const hideSelfScore = shouldHideSelfScoreFromViewer(actor, report);
  const hideInchargeScore = shouldHideInchargeScoreFromViewer(actor, report);
  const hideHigherScores = isOnlyAppraisee && report.status !== "COMPLETED";
  return {
    ...sanitized,
    ...(hideInchargeScore ? { reportingWeightedScore: null } : {}),
    scores: redactScoresForViewer(scores, {
      hideSelfScore,
      hideInchargeScore,
      hideHigherScores,
    }),
    auditLogs,
  };
}

async function resolveUserIdForStaff(
  staffSource: string,
  staffId: number | null | undefined
): Promise<string | null> {
  if (!staffId) return null;
  if (staffSource === "acon") {
    const [row] = await db
      .select({ userId: aconStaff.userId, email: aconStaff.email })
      .from(aconStaff)
      .where(eq(aconStaff.staffId, staffId))
      .limit(1);
    if (row?.userId) return row.userId;
    if (row?.email) {
      const [u] = await db
        .select({ id: user.id })
        .from(user)
        .where(sql`lower(${user.email}) = ${row.email.trim().toLowerCase()}`)
        .limit(1);
      return u?.id ?? null;
    }
    return null;
  }

  const [row] = await db
    .select({ userId: staff.userId, email: staff.email })
    .from(staff)
    .where(and(eq(staff.staffId, staffId), eq(staff.active, true)))
    .limit(1);
  if (row?.userId) return row.userId;
  if (row?.email) {
    const [u] = await db
      .select({ id: user.id })
      .from(user)
      .where(sql`lower(${user.email}) = ${row.email.trim().toLowerCase()}`)
      .limit(1);
    return u?.id ?? null;
  }
  return null;
}

async function upsertStaffAcrExemption(params: {
  staffSource: "hospital" | "acon";
  staffId: number;
  reason: string;
  removeOpenDossiers: boolean;
  actor: AcrActorContext;
}) {
  let employeeCode = "";
  let employeeName = "";
  let designation = "";
  let departmentName = "";
  let entity =
    params.staffSource === "acon"
      ? "Acme College of Nursing"
      : "ACME Fertility & HealthCare Centre";

  if (params.staffSource === "acon") {
    const [emp] = await db
      .select()
      .from(aconStaff)
      .where(eq(aconStaff.staffId, params.staffId))
      .limit(1);
    if (!emp) return null;
    employeeCode = emp.employeeCode;
    employeeName = emp.name;
    designation = emp.designation;
    if (emp.departmentId) {
      const [dept] = await db
        .select({ name: aconDepartments.name })
        .from(aconDepartments)
        .where(eq(aconDepartments.id, emp.departmentId))
        .limit(1);
      departmentName = dept?.name || "";
    }
  } else {
    const [emp] = await db
      .select()
      .from(staff)
      .where(and(eq(staff.staffId, params.staffId), eq(staff.active, true)))
      .limit(1);
    if (!emp) return null;
    employeeCode = emp.employeeCode;
    employeeName = emp.name;
    designation = emp.role;
    const [dept] = await db
      .select({ name: departments.name })
      .from(staffDepartments)
      .innerJoin(departments, eq(staffDepartments.departmentId, departments.id))
      .where(
        and(
          eq(staffDepartments.staffId, emp.staffId),
          eq(staffDepartments.status, "Active")
        )
      )
      .limit(1);
    departmentName = dept?.name || "";
  }

  const [existing] = await db
    .select()
    .from(acrExemptions)
    .where(
      and(
        eq(acrExemptions.staffSource, params.staffSource),
        eq(acrExemptions.staffId, params.staffId)
      )
    )
    .limit(1);

  const payload = {
    employeeCode,
    employeeName,
    designation,
    departmentName,
    entity,
    reason: params.reason.trim(),
    active: true,
    exemptedByUserId: params.actor.user?.id ?? null,
    exemptedByName: params.actor.displayName,
  };

  let exemption;
  if (existing) {
    [exemption] = await db
      .update(acrExemptions)
      .set(payload)
      .where(eq(acrExemptions.id, existing.id))
      .returning();
  } else {
    [exemption] = await db
      .insert(acrExemptions)
      .values({
        staffSource: params.staffSource,
        staffId: params.staffId,
        ...payload,
      })
      .returning();
  }

  let removedDossierCount = 0;
  if (params.removeOpenDossiers) {
    const deleted = await db
      .delete(acrReports)
      .where(
        and(
          eq(acrReports.staffSource, params.staffSource),
          eq(acrReports.staffId, params.staffId),
          eq(acrReports.isLocked, false),
          ne(acrReports.status, "COMPLETED")
        )
      )
      .returning({ id: acrReports.id });
    removedDossierCount = deleted.length;
  }

  return { exemption, removedDossierCount };
}

function resolveCriteriaForStaff<
  T extends {
    id: number;
    code: string;
    staffCategory: string;
    departmentId: number | null;
    staffSource: string | null;
    section: string;
    title: string;
    description: string;
    weightage: number;
  },
>(
  allCriteria: T[],
  params: {
    staffSource: "hospital" | "acon";
    departmentId: number | null;
    staffCategory: string;
    fallbackCategory: string;
  }
): T[] {
  if (params.departmentId !== null) {
    const deptMatches = allCriteria.filter(
      (c) =>
        c.departmentId === params.departmentId &&
        (!c.staffSource || c.staffSource === params.staffSource)
    );
    if (deptMatches.length > 0) return deptMatches;
  }

  const categoryMatches = allCriteria.filter(
    (c) => c.departmentId === null && c.staffCategory === params.staffCategory
  );
  if (categoryMatches.length > 0) return categoryMatches;

  return allCriteria.filter(
    (c) => c.departmentId === null && c.staffCategory === params.fallbackCategory
  );
}

export const acrRoutes = new Hono<AuthEnv>()
  .use("/acr/*", async (_c, next) => {
    await ensureAcrTablesExist();
    return next();
  })

  // -------------------------------------------------------------------------
  // 1. Current Actor Capabilities & Queue Counts
  // -------------------------------------------------------------------------
  .get("/acr/me", async (c) => {
    const actor = await getAcrActor(c);
    const activeCycle = await db
      .select()
      .from(acrCycles)
      .where(eq(acrCycles.status, "active"))
      .orderBy(desc(acrCycles.id))
      .limit(1)
      .then((r) => r[0] ?? null);

    let pendingCounts = {
      selfAppraisal: 0,
      deptReview: 0,
      nursingSuperReview: 0,
      hrReview: 0,
      executiveReview: 0,
      agmReview: 0,
      gmReview: 0,
      msReview: 0,
      mdApproval: 0,
    };

    if (activeCycle) {
      const cycleReports = await db
        .select()
        .from(acrReports)
        .where(eq(acrReports.cycleId, activeCycle.id));

      for (const r of cycleReports) {
        const isOwn = isOwnAcrReport(actor, r);
        if (r.status === "SELF_APPRAISAL_PENDING" && isOwn) {
          pendingCounts.selfAppraisal += 1;
        }
        if (isOwn) continue;
        if (
          r.status === "DEPT_REVIEW_PENDING" &&
          (actor.isHr || isAssignedReportingOfficer(actor, r))
        ) {
          pendingCounts.deptReview += 1;
        }
        if (r.status === "NURSING_SUPER_REVIEW_PENDING" && actor.isNursingSuper) {
          pendingCounts.nursingSuperReview += 1;
        }
        if (r.status === "HR_AGM_GM_REVIEW_PENDING") {
          if (actor.isHr && !r.hrReviewedAt) pendingCounts.hrReview += 1;
          if (actor.isAgm && !r.agmReviewedAt) pendingCounts.agmReview += 1;
          if (actor.isGm && !r.gmReviewedAt) pendingCounts.gmReview += 1;
        }
        if (r.status === "MS_REVIEW_PENDING" && actor.isMs) {
          pendingCounts.msReview += 1;
        }
        if (r.status === "MD_APPROVAL_PENDING" && actor.isMd) {
          pendingCounts.mdApproval += 1;
        }
      }
    }

    return c.json({
      userId: actor.user?.id ?? null,
      displayName: actor.displayName,
      staffId: actor.hospitalStaff?.staffId ?? actor.aconStaffRow?.staffId ?? null,
      staffSource: actor.hospitalStaff ? "hospital" : actor.aconStaffRow ? "acon" : null,
      isAdmin: actor.isAdmin,
      isHr: actor.isHr,
      isNursingSuper: actor.isNursingSuper,
      isExecutive: actor.isExecutive,
      isAgm: actor.isAgm,
      isGm: actor.isGm,
      isMs: actor.isMs,
      isMd: actor.isMd,
      isDeptIncharge: actor.isDeptIncharge,
      availableRoles: actor.availableRoles,
      pendingCounts,
    });
  })

  // -------------------------------------------------------------------------
  // 2. Cycles Management
  // -------------------------------------------------------------------------
  .get("/acr/cycles", async (c) => {
    const rows = await db
      .select()
      .from(acrCycles)
      .orderBy(desc(acrCycles.startDate), desc(acrCycles.id));
    return c.json(rows);
  })

  .post("/acr/cycles", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr) {
      return c.json({ error: "Only HR or Admin can create ACR cycles." }, 403);
    }
    const body = await jsonBody(
      c,
      z.object({
        code: z.string().min(2).max(40),
        title: z.string().min(3),
        entity: z.enum(["ALL", ...ACR_ENTITIES]).default("ALL"),
        startDate: z.string().min(8),
        endDate: z.string().min(8),
        selfAppraisalDeadline: z.string().optional().nullable(),
        deptReviewDeadline: z.string().optional().nullable(),
        gmReviewDeadline: z.string().optional().nullable(),
        mdApprovalDeadline: z.string().optional().nullable(),
        status: z.enum(["draft", "active", "closed"]).default("active"),
        description: z.string().optional().nullable(),
      })
    );

    const [created] = await db
      .insert(acrCycles)
      .values({
        code: body.code.trim().toUpperCase(),
        title: body.title.trim(),
        entity: body.entity,
        startDate: body.startDate,
        endDate: body.endDate,
        selfAppraisalDeadline: body.selfAppraisalDeadline || null,
        deptReviewDeadline: body.deptReviewDeadline || null,
        gmReviewDeadline: body.gmReviewDeadline || null,
        mdApprovalDeadline: body.mdApprovalDeadline || null,
        status: body.status,
        description: body.description?.trim() || null,
        createdById: actor.user?.id ?? null,
      })
      .returning();

    return c.json(created, 201);
  })

  .patch("/acr/cycles/:id", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr) {
      return c.json({ error: "Only HR or Admin can update ACR cycles." }, 403);
    }
    const { id } = idParam.parse(c.req.param());
    const body = await jsonBody(
      c,
      z.object({
        title: z.string().min(3).optional(),
        status: z.enum(["draft", "active", "closed"]).optional(),
        selfAppraisalDeadline: z.string().optional().nullable(),
        deptReviewDeadline: z.string().optional().nullable(),
        gmReviewDeadline: z.string().optional().nullable(),
        mdApprovalDeadline: z.string().optional().nullable(),
        description: z.string().optional().nullable(),
      })
    );

    const [updated] = await db
      .update(acrCycles)
      .set({
        ...(body.title !== undefined ? { title: body.title.trim() } : {}),
        ...(body.status !== undefined ? { status: body.status } : {}),
        ...(body.selfAppraisalDeadline !== undefined
          ? { selfAppraisalDeadline: body.selfAppraisalDeadline }
          : {}),
        ...(body.deptReviewDeadline !== undefined
          ? { deptReviewDeadline: body.deptReviewDeadline }
          : {}),
        ...(body.gmReviewDeadline !== undefined
          ? { gmReviewDeadline: body.gmReviewDeadline }
          : {}),
        ...(body.mdApprovalDeadline !== undefined
          ? { mdApprovalDeadline: body.mdApprovalDeadline }
          : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
      })
      .where(eq(acrCycles.id, id))
      .returning();

    if (!updated) return c.json({ error: "Cycle not found" }, 404);
    return c.json(updated);
  })

  // -------------------------------------------------------------------------
  // 3. Bulk Initialize / Enroll Active Staff into an ACR Cycle
  // -------------------------------------------------------------------------
  .post("/acr/cycles/:id/initialize", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr) {
      return c.json({ error: "Only HR or Admin can initialize ACR dossiers." }, 403);
    }
    const { id: cycleId } = idParam.parse(c.req.param());
    const body = await jsonBody(
      c,
      z.object({
        entity: z.enum(["ALL", ...ACR_ENTITIES]).default("ALL"),
        releaseImmediately: z.boolean().default(true),
      })
    );

    const [cycle] = await db
      .select()
      .from(acrCycles)
      .where(eq(acrCycles.id, cycleId))
      .limit(1);
    if (!cycle) return c.json({ error: "ACR cycle not found" }, 404);

    const settingsList = await db.select().from(acrSettings);
    const settingsByEntity = new Map(settingsList.map((s) => [s.entity, s]));

    const allCriteria = await db
      .select()
      .from(acrCriteria)
      .where(eq(acrCriteria.active, true))
      .orderBy(asc(acrCriteria.displayOrder), asc(acrCriteria.id));

    const existingRows = await db
      .select({ staffSource: acrReports.staffSource, staffId: acrReports.staffId })
      .from(acrReports)
      .where(eq(acrReports.cycleId, cycleId));
    const existingSet = new Set(existingRows.map((r) => `${r.staffSource}:${r.staffId}`));

    const activeExemptions = await db
      .select({ staffSource: acrExemptions.staffSource, staffId: acrExemptions.staffId })
      .from(acrExemptions)
      .where(eq(acrExemptions.active, true));
    const exemptedSet = new Set(activeExemptions.map((e) => `${e.staffSource}:${e.staffId}`));

    const cycleYear = parseInt(String(cycle.startDate).slice(0, 4), 10) || new Date().getFullYear();
    const initialStatus: AcrWorkflowStatus = body.releaseImmediately
      ? "SELF_APPRAISAL_PENDING"
      : "DRAFT";

    let createdCount = 0;
    let skippedCount = 0;
    let exemptedCount = 0;

    // A. Hospital Staff (ACME Fertility & HealthCare Centre)
    if (body.entity === "ALL" || body.entity === "ACME Fertility & HealthCare Centre") {
      const entityName = "ACME Fertility & HealthCare Centre";
      const entitySettings = settingsByEntity.get(entityName);
      const activeHospitalStaff = await db
        .select()
        .from(staff)
        .where(and(eq(staff.active, true), eq(staff.status, "Active")));

      const staffById = new Map(activeHospitalStaff.map((s) => [s.staffId, s]));

      const activeDeptAssignments = await db
        .select({
          staffId: staffDepartments.staffId,
          departmentId: departments.id,
          departmentName: departments.name,
          departmentHead: departments.head,
          isClinical: departments.isClinical,
        })
        .from(staffDepartments)
        .innerJoin(departments, eq(staffDepartments.departmentId, departments.id))
        .where(eq(staffDepartments.status, "Active"));
      const deptByStaff = new Map(activeDeptAssignments.map((d) => [d.staffId, d]));

      const activeNursingSuperRows = await db
        .select({
          staffId: nursingSupers.staffId,
        })
        .from(nursingSupers)
        .where(eq(nursingSupers.active, true))
        .limit(1);
      const defaultNursingSuperStaff = activeNursingSuperRows[0]
        ? staffById.get(activeNursingSuperRows[0].staffId)
        : null;

      const leaders = await db.select().from(departmentLeaders);
      const leaderByDept = new Map(leaders.map((l) => [l.departmentId, l]));

      const sups = await db.select().from(staffSupervisors);
      const supByStaff = new Map(
        sups.map((s) => [`${s.staffId}:${s.staffVersion}`, s])
      );

      for (const emp of activeHospitalStaff) {
        if (exemptedSet.has(`hospital:${emp.staffId}`)) {
          exemptedCount += 1;
          continue;
        }
        if (existingSet.has(`hospital:${emp.staffId}`)) {
          skippedCount += 1;
          continue;
        }

        const deptInfo = deptByStaff.get(emp.staffId);
        const deptName = deptInfo?.departmentName || "General";

        // Skip ACON department from hospital entity if they belong strictly to College
        if (deptName.trim().toUpperCase() === "ACON") {
          continue;
        }

        const sup = supByStaff.get(`${emp.staffId}:${emp.version}`);
        const deptLeader = deptInfo?.departmentId
          ? leaderByDept.get(deptInfo.departmentId)
          : undefined;

        const reportingStaffId =
          sup?.supervisor1Id ||
          deptLeader?.headStaffId ||
          deptLeader?.subheadStaffId ||
          null;
        const reportingStaff = reportingStaffId
          ? staffById.get(reportingStaffId)
          : null;

        const reportingOfficerName =
          reportingStaff?.name ||
          deptInfo?.departmentHead ||
          entitySettings?.gmName ||
          "Dept. In-Charge";
        const reportingUserId =
          reportingStaff?.userId ||
          (await resolveUserIdForStaff("hospital", reportingStaffId));
        const reportingTitle = reportingStaff?.role || `${deptName} In-Charge`;

        const staffCategory = inferStaffCategory({
          entity: entityName,
          departmentName: deptName,
          designation: emp.role,
          role: emp.role,
        });
        const workflowTrack = inferWorkflowTrack({
          isClinicalDept: deptInfo?.isClinical ?? false,
        });

        const bio = await computeBiometricAndCbtForStaff({
          staffSource: "hospital",
          staffId: emp.staffId,
          startDate: String(cycle.startDate).slice(0, 10),
          endDate: String(cycle.endDate).slice(0, 10),
        });

        const acrNumber = await getNextAcrNumber(entityName, cycleYear);

        const [created] = await db
          .insert(acrReports)
          .values({
            acrNumber,
            cycleId,
            entity: entityName,
            staffSource: "hospital",
            staffId: emp.staffId,
            employeeCode: emp.employeeCode,
            employeeName: emp.name,
            designation: emp.role,
            departmentId: deptInfo?.departmentId ?? null,
            departmentName: deptName,
            staffCategory,
            workflowTrack,
            reportingStaffId,
            reportingUserId,
            reportingOfficerName,
            reportingTitle,
            nursingSuperStaffId: defaultNursingSuperStaff?.staffId ?? null,
            nursingSuperUserId: defaultNursingSuperStaff?.userId ?? null,
            nursingSuperOfficerName: defaultNursingSuperStaff?.name || "Nursing Supervisor",
            executiveStaffId: entitySettings?.executiveStaffId ?? null,
            executiveUserId: entitySettings?.executiveUserId ?? null,
            executiveOfficerName: entitySettings?.executiveName || "Management Executive (MGT)",
            agmStaffId: entitySettings?.agmStaffId ?? null,
            agmUserId: entitySettings?.agmUserId ?? null,
            agmOfficerName: entitySettings?.agmName || "Assistant General Manager (AGM)",
            reviewingStaffId: entitySettings?.gmStaffId ?? null,
            reviewingUserId: entitySettings?.gmUserId ?? null,
            reviewingOfficerName: entitySettings?.gmName || "Subhash (General Manager)",
            msStaffId: entitySettings?.msStaffId ?? null,
            msUserId: entitySettings?.msUserId ?? null,
            msOfficerName: entitySettings?.msName || "MS / COO",
            acceptingStaffId: entitySettings?.mdStaffId ?? null,
            acceptingUserId: entitySettings?.mdUserId ?? null,
            acceptingOfficerName: entitySettings?.mdName || "Managing Director",
            status: initialStatus,
            totalWorkingDays: bio.totalWorkingDays,
            daysPresent: bio.daysPresent,
            unapprovedAbsences: bio.unapprovedAbsences,
            lateMarksCount: bio.lateMarksCount,
            approvedLeaveDays: String(bio.approvedLeaveDays),
            cbtAvgScore: bio.cbtAvgScore !== null ? String(bio.cbtAvgScore) : null,
            biometricSyncedAt: new Date(),
          })
          .returning();

        const catCriteria = resolveCriteriaForStaff(allCriteria, {
          staffSource: "hospital",
          departmentId: deptInfo?.departmentId ?? null,
          staffCategory,
          fallbackCategory: "ADMIN_FRONT_OFFICE",
        });
        if (catCriteria.length > 0) {
          await db.insert(acrReportScores).values(
            catCriteria.map((cItem) => ({
              reportId: created.id,
              criterionId: cItem.id,
              criterionCode: cItem.code,
              criterionSection: cItem.section,
              criterionTitle: cItem.title,
              criterionDescription: cItem.description,
              weightage: cItem.weightage,
            }))
          );
        }

        await db.insert(acrAuditLogs).values({
          reportId: created.id,
          actorUserId: actor.user?.id ?? null,
          actorStaffId: actor.hospitalStaff?.staffId ?? null,
          actorName: actor.displayName,
          actorRole: "HR_ADMIN",
          action: "INITIATED_ACR_CYCLE",
          note: `Assigned ${staffCategory} KPI template for ${cycle.title}.${body.releaseImmediately ? " Released for Self-Appraisal." : " Saved as Draft."}`,
        });

        if (body.releaseImmediately) {
          const targetUid = emp.userId || (await resolveUserIdForStaff("hospital", emp.staffId));
          if (targetUid) {
            await sendNotification({
              userId: targetUid,
              title: `ACR Self-Appraisal Open (${acrNumber})`,
              message: `Your Annual Confidential Report for ${cycle.title} is ready. Please complete Part I & self-rating.`,
              type: "info",
              link: "/acr",
            });
          }
        }

        existingSet.add(`hospital:${emp.staffId}`);
        createdCount += 1;
      }
    }

    // B. Nursing College Staff (Acme College of Nursing)
    if (body.entity === "ALL" || body.entity === "Acme College of Nursing") {
      const entityName = "Acme College of Nursing";
      const entitySettings = settingsByEntity.get(entityName);
      try {
        const activeAconStaff = await db
          .select()
          .from(aconStaff)
          .where(and(eq(aconStaff.active, true), eq(aconStaff.status, "Active")));

        const aconById = new Map(activeAconStaff.map((s) => [s.staffId, s]));
        const aconDepts = await db.select().from(aconDepartments);
        const aconDeptById = new Map(aconDepts.map((d) => [d.id, d]));

        const principal = activeAconStaff.find((s) =>
          /principal/i.test(s.designation || "")
        );

        for (const emp of activeAconStaff) {
          if (exemptedSet.has(`acon:${emp.staffId}`)) {
            exemptedCount += 1;
            continue;
          }
          if (existingSet.has(`acon:${emp.staffId}`)) {
            skippedCount += 1;
            continue;
          }

          const dept = emp.departmentId ? aconDeptById.get(emp.departmentId) : null;
          const deptName = dept?.name || "Academic Faculty";

          let reportingStaffId: number | null = dept?.headStaffId ?? null;
          if (!reportingStaffId || reportingStaffId === emp.staffId) {
            reportingStaffId =
              principal && principal.staffId !== emp.staffId
                ? principal.staffId
                : null;
          }
          const reportingMember = reportingStaffId
            ? aconById.get(reportingStaffId)
            : null;
          const reportingOfficerName =
            reportingMember?.name ||
            principal?.name ||
            entitySettings?.gmName ||
            "Principal, Acme College of Nursing";
          const reportingTitle =
            reportingMember?.designation || "Principal, Acme College of Nursing";
          const reportingUserId =
            reportingMember?.userId ||
            (await resolveUserIdForStaff("acon", reportingStaffId));

          const staffCategory = inferStaffCategory({
            entity: entityName,
            departmentName: deptName,
            designation: emp.designation,
            facultyType: emp.facultyType,
          });
          const workflowTrack = inferWorkflowTrack({
            isClinicalDept: false,
          });

          const bio = await computeBiometricAndCbtForStaff({
            staffSource: "acon",
            staffId: emp.staffId,
            startDate: String(cycle.startDate).slice(0, 10),
            endDate: String(cycle.endDate).slice(0, 10),
          });

          const acrNumber = await getNextAcrNumber(entityName, cycleYear);

          const [created] = await db
            .insert(acrReports)
            .values({
              acrNumber,
              cycleId,
              entity: entityName,
              staffSource: "acon",
              staffId: emp.staffId,
              employeeCode: emp.employeeCode,
              employeeName: emp.name,
              designation: emp.designation,
              departmentId: emp.departmentId ?? null,
              departmentName: deptName,
              staffCategory,
              workflowTrack,
              reportingStaffId,
              reportingUserId,
              reportingOfficerName,
              reportingTitle,
              executiveStaffId: entitySettings?.executiveStaffId ?? null,
              executiveUserId: entitySettings?.executiveUserId ?? null,
              executiveOfficerName: entitySettings?.executiveName || "Management Executive (MGT)",
              agmStaffId: entitySettings?.agmStaffId ?? null,
              agmUserId: entitySettings?.agmUserId ?? null,
              agmOfficerName: entitySettings?.agmName || "Assistant General Manager (AGM)",
              reviewingStaffId: entitySettings?.gmStaffId ?? null,
              reviewingUserId: entitySettings?.gmUserId ?? null,
              reviewingOfficerName: entitySettings?.gmName || "Subhash (General Manager)",
              msStaffId: entitySettings?.msStaffId ?? null,
              msUserId: entitySettings?.msUserId ?? null,
              msOfficerName: entitySettings?.msName || "MS / COO",
              acceptingStaffId: entitySettings?.mdStaffId ?? null,
              acceptingUserId: entitySettings?.mdUserId ?? null,
              acceptingOfficerName: entitySettings?.mdName || "Managing Director",
              status: initialStatus,
              totalWorkingDays: bio.totalWorkingDays,
              daysPresent: bio.daysPresent,
              unapprovedAbsences: bio.unapprovedAbsences,
              lateMarksCount: bio.lateMarksCount,
              approvedLeaveDays: String(bio.approvedLeaveDays),
              cbtAvgScore: null,
              biometricSyncedAt: new Date(),
            })
            .returning();

          const catCriteria = resolveCriteriaForStaff(allCriteria, {
            staffSource: "acon",
            departmentId: emp.departmentId ?? null,
            staffCategory,
            fallbackCategory: "TEACHING_FACULTY",
          });
          if (catCriteria.length > 0) {
            await db.insert(acrReportScores).values(
              catCriteria.map((cItem) => ({
                reportId: created.id,
                criterionId: cItem.id,
                criterionCode: cItem.code,
                criterionSection: cItem.section,
                criterionTitle: cItem.title,
                criterionDescription: cItem.description,
                weightage: cItem.weightage,
              }))
            );
          }

          await db.insert(acrAuditLogs).values({
            reportId: created.id,
            actorUserId: actor.user?.id ?? null,
            actorStaffId: actor.hospitalStaff?.staffId ?? null,
            actorName: actor.displayName,
            actorRole: "HR_ADMIN",
            action: "INITIATED_ACR_CYCLE",
            note: `Initiated Nursing College ACR (${staffCategory}) for ${cycle.title}.`,
          });

          if (body.releaseImmediately) {
            const targetUid = emp.userId || (await resolveUserIdForStaff("acon", emp.staffId));
            if (targetUid) {
              await sendNotification({
                userId: targetUid,
                title: `ACR Self-Appraisal Open (${acrNumber})`,
                message: `Your Annual Confidential Report for ${cycle.title} is open for self-appraisal.`,
                type: "info",
                link: "/acr",
              });
            }
          }

          existingSet.add(`acon:${emp.staffId}`);
          createdCount += 1;
        }
      } catch (err) {
        console.warn("Skipping ACON staff initialization:", err);
      }
    }

    return c.json({
      cycleId,
      createdCount,
      skippedCount,
      exemptedCount,
      status: initialStatus,
    });
  })

  // Bulk release all DRAFT dossiers in a cycle
  .post("/acr/cycles/:id/release-all", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr) {
      return c.json({ error: "Only HR or Admin can release ACR drafts." }, 403);
    }
    const { id: cycleId } = idParam.parse(c.req.param());

    const drafts = await db
      .select()
      .from(acrReports)
      .where(and(eq(acrReports.cycleId, cycleId), eq(acrReports.status, "DRAFT")));

    if (drafts.length === 0) {
      return c.json({ releasedCount: 0 });
    }

    await db
      .update(acrReports)
      .set({ status: "SELF_APPRAISAL_PENDING" })
      .where(and(eq(acrReports.cycleId, cycleId), eq(acrReports.status, "DRAFT")));

    for (const d of drafts) {
      await db.insert(acrAuditLogs).values({
        reportId: d.id,
        actorUserId: actor.user?.id ?? null,
        actorStaffId: actor.hospitalStaff?.staffId ?? null,
        actorName: actor.displayName,
        actorRole: "HR_ADMIN",
        action: "RELEASED_TO_EMPLOYEE",
        note: `Released ${d.acrNumber} to ${d.employeeName} for Self-Appraisal.`,
      });
    }

    return c.json({ releasedCount: drafts.length });
  })

  // Bulk sync biometric & CBT stats for all non-locked dossiers in a cycle
  .post("/acr/cycles/:id/sync-biometrics", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr) {
      return c.json({ error: "Only HR or Admin can sync biometric records." }, 403);
    }
    const { id: cycleId } = idParam.parse(c.req.param());
    const [cycle] = await db
      .select()
      .from(acrCycles)
      .where(eq(acrCycles.id, cycleId))
      .limit(1);
    if (!cycle) return c.json({ error: "Cycle not found" }, 404);

    const openReports = await db
      .select()
      .from(acrReports)
      .where(and(eq(acrReports.cycleId, cycleId), eq(acrReports.isLocked, false)));

    for (const r of openReports) {
      const bio = await computeBiometricAndCbtForStaff({
        staffSource: r.staffSource,
        staffId: r.staffId,
        startDate: String(cycle.startDate).slice(0, 10),
        endDate: String(cycle.endDate).slice(0, 10),
      });
      await db
        .update(acrReports)
        .set({
          totalWorkingDays: bio.totalWorkingDays,
          daysPresent: bio.daysPresent,
          unapprovedAbsences: bio.unapprovedAbsences,
          lateMarksCount: bio.lateMarksCount,
          approvedLeaveDays: String(bio.approvedLeaveDays),
          cbtAvgScore: bio.cbtAvgScore !== null ? String(bio.cbtAvgScore) : null,
          biometricSyncedAt: new Date(),
        })
        .where(eq(acrReports.id, r.id));
    }

    return c.json({ syncedCount: openReports.length });
  })

  // -------------------------------------------------------------------------
  // 4. Criteria, Departments & Entity Settings
  // -------------------------------------------------------------------------
  .get("/acr/departments", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr && !actor.isGm && !actor.isMd) {
      return c.json({ error: "Forbidden" }, 403);
    }

    const hospitalDepts = await db
      .select({
        id: departments.id,
        name: departments.name,
        isClinical: departments.isClinical,
      })
      .from(departments)
      .orderBy(asc(departments.name));

    let aconDepts: Array<{ id: number; name: string }> = [];
    try {
      aconDepts = await db
        .select({
          id: aconDepartments.id,
          name: aconDepartments.name,
        })
        .from(aconDepartments)
        .orderBy(asc(aconDepartments.name));
    } catch {
      // ACON unavailable
    }

    return c.json({
      hospital: hospitalDepts.map((d) => ({
        ...d,
        staffSource: "hospital" as const,
        entity: "ACME Fertility & HealthCare Centre" as const,
      })),
      acon: aconDepts.map((d) => ({
        ...d,
        isClinical: false,
        staffSource: "acon" as const,
        entity: "Acme College of Nursing" as const,
      })),
    });
  })

  .get("/acr/criteria", async (c) => {
    const category = c.req.query("category");
    const departmentIdParam = c.req.query("departmentId");
    const staffSourceParam = c.req.query("staffSource");

    const rows = await db
      .select()
      .from(acrCriteria)
      .where(eq(acrCriteria.active, true))
      .orderBy(asc(acrCriteria.staffCategory), asc(acrCriteria.displayOrder), asc(acrCriteria.id));

    const filtered = rows.filter((r) => {
      if (departmentIdParam) {
        const deptId = Number(departmentIdParam);
        if (r.departmentId !== deptId) return false;
        if (staffSourceParam && r.staffSource && r.staffSource !== staffSourceParam) {
          return false;
        }
        return true;
      }
      if (category) {
        return r.departmentId === null && r.staffCategory === category;
      }
      return true;
    });

    return c.json(filtered);
  })

  .post("/acr/criteria", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr) {
      return c.json({ error: "Only HR or Admin can manage KPI criteria." }, 403);
    }
    const body = await jsonBody(
      c,
      z.object({
        code: z.string().min(2).max(40).optional(),
        staffCategory: z.enum(ACR_CATEGORIES).default("ADMIN_FRONT_OFFICE"),
        departmentId: z.number().int().positive().nullable().optional(),
        departmentName: z.string().nullable().optional(),
        staffSource: z.enum(["hospital", "acon"]).nullable().optional(),
        section: z.string().min(2),
        title: z.string().min(3),
        description: z.string().default(""),
        weightage: z.number().int().min(1).max(100),
        displayOrder: z.number().int().default(0),
      })
    );

    const generatedCode =
      body.code?.trim() ||
      `${body.departmentId ? `dept_${body.staffSource || "hospital"}_${body.departmentId}` : body.staffCategory.toLowerCase()}_${Date.now().toString(36)}`;

    const [created] = await db
      .insert(acrCriteria)
      .values({
        code: generatedCode,
        staffCategory: body.staffCategory,
        departmentId: body.departmentId ?? null,
        departmentName: body.departmentName?.trim() || null,
        staffSource: body.departmentId ? body.staffSource || "hospital" : null,
        section: body.section.trim(),
        title: body.title.trim(),
        description: body.description.trim(),
        weightage: body.weightage,
        displayOrder: body.displayOrder,
      })
      .returning();

    return c.json(created, 201);
  })

  .patch("/acr/criteria/:id", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr) {
      return c.json({ error: "Only HR or Admin can update KPI criteria." }, 403);
    }
    const { id } = idParam.parse(c.req.param());
    const body = await jsonBody(
      c,
      z.object({
        section: z.string().min(2).optional(),
        title: z.string().min(3).optional(),
        description: z.string().optional(),
        weightage: z.number().int().min(1).max(100).optional(),
        displayOrder: z.number().int().optional(),
        active: z.boolean().optional(),
      })
    );

    const [updated] = await db
      .update(acrCriteria)
      .set(body)
      .where(eq(acrCriteria.id, id))
      .returning();
    if (!updated) return c.json({ error: "Criterion not found" }, 404);
    return c.json(updated);
  })

  .delete("/acr/criteria/:id", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr) {
      return c.json({ error: "Only HR or Admin can delete KPI criteria." }, 403);
    }
    const { id } = idParam.parse(c.req.param());
    const [updated] = await db
      .update(acrCriteria)
      .set({ active: false })
      .where(eq(acrCriteria.id, id))
      .returning();
    if (!updated) return c.json({ error: "Criterion not found" }, 404);
    return c.json({ deleted: true, id });
  })

  .put("/acr/criteria/set", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr) {
      return c.json({ error: "Only HR or Admin can configure KPI templates." }, 403);
    }
    const body = await jsonBody(
      c,
      z.object({
        scope: z.enum(["department", "category"]),
        staffCategory: z.enum(ACR_CATEGORIES).default("ADMIN_FRONT_OFFICE"),
        departmentId: z.number().int().positive().nullable().optional(),
        departmentName: z.string().nullable().optional(),
        staffSource: z.enum(["hospital", "acon"]).nullable().optional(),
        kpis: z
          .array(
            z.object({
              id: z.number().int().positive().optional(),
              section: z.string().min(2, "KPI section is required").max(120),
              title: z.string().min(3, "KPI title is required").max(300),
              description: z.string().max(1000).default(""),
              weightage: z.number().int().min(1).max(100),
            })
          )
          .min(1, "At least one KPI item is required."),
      })
    );

    const totalWeight = body.kpis.reduce((acc, k) => acc + k.weightage, 0);
    if (totalWeight !== 100) {
      return c.json(
        { error: `Total KPI weightage must equal 100% (currently ${totalWeight}%).` },
        400
      );
    }

    if (body.scope === "department" && !body.departmentId) {
      return c.json({ error: "departmentId is required for department KPI scope." }, 400);
    }

    const scopeWhere =
      body.scope === "department"
        ? and(
            eq(acrCriteria.active, true),
            eq(acrCriteria.departmentId, body.departmentId!),
            body.staffSource
              ? eq(acrCriteria.staffSource, body.staffSource)
              : isNull(acrCriteria.staffSource)
          )
        : and(
            eq(acrCriteria.active, true),
            isNull(acrCriteria.departmentId),
            eq(acrCriteria.staffCategory, body.staffCategory)
          );

    const existingRows = await db.select().from(acrCriteria).where(scopeWhere);
    const keepIds = new Set(body.kpis.map((k) => k.id).filter((id): id is number => Boolean(id)));

    for (const row of existingRows) {
      if (!keepIds.has(row.id)) {
        await db.update(acrCriteria).set({ active: false }).where(eq(acrCriteria.id, row.id));
      }
    }

    const savedRows = [];
    for (let idx = 0; idx < body.kpis.length; idx++) {
      const item = body.kpis[idx];
      if (item.id && existingRows.some((r) => r.id === item.id)) {
        const [updated] = await db
          .update(acrCriteria)
          .set({
            section: item.section.trim(),
            title: item.title.trim(),
            description: item.description.trim(),
            weightage: item.weightage,
            displayOrder: idx + 1,
          })
          .where(eq(acrCriteria.id, item.id))
          .returning();
        if (updated) savedRows.push(updated);
      } else {
        const codePrefix =
          body.scope === "department"
            ? `dept_${body.staffSource || "hospital"}_${body.departmentId}`
            : body.staffCategory.toLowerCase();
        const [created] = await db
          .insert(acrCriteria)
          .values({
            code: `${codePrefix}_${idx + 1}_${Date.now().toString(36)}`,
            staffCategory: body.staffCategory,
            departmentId: body.scope === "department" ? body.departmentId! : null,
            departmentName: body.scope === "department" ? body.departmentName?.trim() || null : null,
            staffSource: body.scope === "department" ? body.staffSource || "hospital" : null,
            section: item.section.trim(),
            title: item.title.trim(),
            description: item.description.trim(),
            weightage: item.weightage,
            displayOrder: idx + 1,
          })
          .returning();
        if (created) savedRows.push(created);
      }
    }

    return c.json(savedRows);
  })

  .post("/acr/criteria/apply-department", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr) {
      return c.json({ error: "Only HR or Admin can apply department KPIs." }, 403);
    }
    const body = await jsonBody(
      c,
      z.object({
        departmentId: z.number().int().positive(),
        staffSource: z.enum(["hospital", "acon"]).default("hospital"),
        cycleId: z.number().int().positive().optional(),
      })
    );

    const deptCriteria = await db
      .select()
      .from(acrCriteria)
      .where(
        and(
          eq(acrCriteria.active, true),
          eq(acrCriteria.departmentId, body.departmentId)
        )
      )
      .orderBy(asc(acrCriteria.displayOrder), asc(acrCriteria.id));

    const matchingDeptCriteria = deptCriteria.filter(
      (item) => !item.staffSource || item.staffSource === body.staffSource
    );
    if (matchingDeptCriteria.length === 0) {
      return c.json(
        { error: "No active KPIs found for this department. Add department KPIs first." },
        400
      );
    }

    const totalWeight = matchingDeptCriteria.reduce((acc, k) => acc + Number(k.weightage || 0), 0);
    if (totalWeight !== 100) {
      return c.json(
        { error: `Department KPI weights must total 100% before applying (currently ${totalWeight}%).` },
        400
      );
    }

    const openDossiers = await db
      .select()
      .from(acrReports)
      .where(
        and(
          eq(acrReports.staffSource, body.staffSource),
          eq(acrReports.departmentId, body.departmentId),
          eq(acrReports.isLocked, false),
          inArray(acrReports.status, ["DRAFT", "SELF_APPRAISAL_PENDING"]),
          ...(body.cycleId ? [eq(acrReports.cycleId, body.cycleId)] : [])
        )
      );

    for (const rep of openDossiers) {
      await db.delete(acrReportScores).where(eq(acrReportScores.reportId, rep.id));
      await db.insert(acrReportScores).values(
        matchingDeptCriteria.map((cItem) => ({
          reportId: rep.id,
          criterionId: cItem.id,
          criterionCode: cItem.code,
          criterionSection: cItem.section,
          criterionTitle: cItem.title,
          criterionDescription: cItem.description,
          weightage: cItem.weightage,
        }))
      );
      await db.insert(acrAuditLogs).values({
        reportId: rep.id,
        actorUserId: actor.user?.id ?? null,
        actorStaffId: actor.hospitalStaff?.staffId ?? null,
        actorName: actor.displayName,
        actorRole: "HR_ADMIN",
        action: "APPLIED_DEPARTMENT_KPIS",
        note: `Applied ${matchingDeptCriteria.length} department KPIs (${rep.departmentName}).`,
      });
    }

    return c.json({ updatedCount: openDossiers.length });
  })

  .get("/acr/settings", async (c) => {
    const rows = await db.select().from(acrSettings).orderBy(asc(acrSettings.id));
    return c.json(rows);
  })

  .put("/acr/settings", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr) {
      return c.json({ error: "Only HR or Admin can update ACR officer settings." }, 403);
    }
    const body = await jsonBody(
      c,
      z.object({
        entity: z.enum(ACR_ENTITIES),
        executiveStaffId: z.number().int().nullable().optional(),
        executiveName: z.string().min(2).default("Management Executive (MGT)"),
        agmStaffId: z.number().int().nullable().optional(),
        agmName: z.string().min(2).default("Assistant General Manager (AGM)"),
        gmStaffId: z.number().int().nullable().optional(),
        gmName: z.string().min(2),
        msStaffId: z.number().int().nullable().optional(),
        msName: z.string().min(2).default("MS / COO"),
        mdStaffId: z.number().int().nullable().optional(),
        mdName: z.string().min(2),
        deptWeightPct: z.number().int().min(0).max(100).default(40),
        nursingSuperWeightPct: z.number().int().min(0).max(100).default(40),
        hrWeightPct: z.number().int().min(0).max(100).default(20),
      })
    );
    if (body.deptWeightPct + body.nursingSuperWeightPct + body.hrWeightPct !== 100) {
      return c.json(
        { error: "Score blend weights (Dept + Nursing Super + HR) must total 100%." },
        400
      );
    }

    const executiveUserId = await resolveUserIdForStaff("hospital", body.executiveStaffId ?? null);
    const agmUserId = await resolveUserIdForStaff("hospital", body.agmStaffId ?? null);
    const gmUserId = await resolveUserIdForStaff("hospital", body.gmStaffId ?? null);
    const msUserId = await resolveUserIdForStaff("hospital", body.msStaffId ?? null);
    const mdUserId = await resolveUserIdForStaff("hospital", body.mdStaffId ?? null);

    const [existing] = await db
      .select()
      .from(acrSettings)
      .where(eq(acrSettings.entity, body.entity))
      .limit(1);

    let saved;
    if (existing) {
      [saved] = await db
        .update(acrSettings)
        .set({
          executiveStaffId: body.executiveStaffId ?? null,
          executiveUserId,
          executiveName: body.executiveName.trim(),
          agmStaffId: body.agmStaffId ?? null,
          agmUserId,
          agmName: body.agmName.trim(),
          gmStaffId: body.gmStaffId ?? null,
          gmUserId,
          gmName: body.gmName.trim(),
          msStaffId: body.msStaffId ?? null,
          msUserId,
          msName: body.msName.trim(),
          mdStaffId: body.mdStaffId ?? null,
          mdUserId,
          mdName: body.mdName.trim(),
          deptWeightPct: body.deptWeightPct,
          nursingSuperWeightPct: body.nursingSuperWeightPct,
          hrWeightPct: body.hrWeightPct,
        })
        .where(eq(acrSettings.id, existing.id))
        .returning();
    } else {
      [saved] = await db
        .insert(acrSettings)
        .values({
          entity: body.entity,
          executiveStaffId: body.executiveStaffId ?? null,
          executiveUserId,
          executiveName: body.executiveName.trim(),
          agmStaffId: body.agmStaffId ?? null,
          agmUserId,
          agmName: body.agmName.trim(),
          gmStaffId: body.gmStaffId ?? null,
          gmUserId,
          gmName: body.gmName.trim(),
          msStaffId: body.msStaffId ?? null,
          msUserId,
          msName: body.msName.trim(),
          mdStaffId: body.mdStaffId ?? null,
          mdUserId,
          mdName: body.mdName.trim(),
          deptWeightPct: body.deptWeightPct,
          nursingSuperWeightPct: body.nursingSuperWeightPct,
          hrWeightPct: body.hrWeightPct,
        })
        .returning();
    }

    return c.json(saved);
  })

  .get("/acr/staff-options", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr && !actor.isGm && !actor.isMd) {
      return c.json({ error: "Forbidden" }, 403);
    }

    const hospitalRows = await db
      .select({
        staffId: staff.staffId,
        employeeCode: staff.employeeCode,
        name: staff.name,
        designation: staff.role,
        departmentName: departments.name,
      })
      .from(staff)
      .leftJoin(
        staffDepartments,
        and(
          eq(staff.staffId, staffDepartments.staffId),
          eq(staff.version, staffDepartments.staffVersion),
          eq(staffDepartments.status, "Active")
        )
      )
      .leftJoin(departments, eq(staffDepartments.departmentId, departments.id))
      .where(and(eq(staff.active, true), eq(staff.status, "Active")))
      .orderBy(asc(staff.name));

    let aconRows: Array<{
      staffId: number;
      employeeCode: string;
      name: string;
      designation: string;
      departmentName: string | null;
    }> = [];
    try {
      aconRows = await db
        .select({
          staffId: aconStaff.staffId,
          employeeCode: aconStaff.employeeCode,
          name: aconStaff.name,
          designation: aconStaff.designation,
          departmentName: aconDepartments.name,
        })
        .from(aconStaff)
        .leftJoin(aconDepartments, eq(aconStaff.departmentId, aconDepartments.id))
        .where(and(eq(aconStaff.active, true), eq(aconStaff.status, "Active")))
        .orderBy(asc(aconStaff.name));
    } catch {
      // Ignore if ACON unavailable
    }

    const activeExemptions = await db
      .select({
        staffSource: acrExemptions.staffSource,
        staffId: acrExemptions.staffId,
        reason: acrExemptions.reason,
      })
      .from(acrExemptions)
      .where(eq(acrExemptions.active, true));
    const exemptionMap = new Map(
      activeExemptions.map((e) => [`${e.staffSource}:${e.staffId}`, e.reason])
    );

    // Deduplicate by staffId in case a staff member has multiple active department rows
    const uniqueHospitalMap = new Map<number, (typeof hospitalRows)[number]>();
    for (const r of hospitalRows) {
      if (!uniqueHospitalMap.has(r.staffId)) {
        uniqueHospitalMap.set(r.staffId, r);
      }
    }
    const uniqueAconMap = new Map<number, (typeof aconRows)[number]>();
    for (const r of aconRows) {
      if (!uniqueAconMap.has(r.staffId)) {
        uniqueAconMap.set(r.staffId, r);
      }
    }

    return c.json({
      hospital: Array.from(uniqueHospitalMap.values()).map((r) => {
        const reason = exemptionMap.get(`hospital:${r.staffId}`) ?? null;
        return {
          ...r,
          staffSource: "hospital" as const,
          entity: "ACME Fertility & HealthCare Centre" as const,
          isExempted: reason !== null,
          exemptionReason: reason,
        };
      }),
      acon: Array.from(uniqueAconMap.values()).map((r) => {
        const reason = exemptionMap.get(`acon:${r.staffId}`) ?? null;
        return {
          ...r,
          staffSource: "acon" as const,
          entity: "Acme College of Nursing" as const,
          isExempted: reason !== null,
          exemptionReason: reason,
        };
      }),
    });
  })

  // -------------------------------------------------------------------------
  // 4B. Staff ACR Exemptions (Skip Entire ACR Process)
  // -------------------------------------------------------------------------
  .get("/acr/exemptions", async (c) => {
    const actor = await getAcrActor(c);
    if (
      !actor.isHr &&
      !actor.isAdmin &&
      !actor.isAgm &&
      !actor.isGm &&
      !actor.isMs &&
      !actor.isMd
    ) {
      return c.json({ error: "Forbidden" }, 403);
    }
    const rows = await db
      .select()
      .from(acrExemptions)
      .where(eq(acrExemptions.active, true))
      .orderBy(asc(acrExemptions.employeeName));
    return c.json(rows);
  })

  .post("/acr/exemptions", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr) {
      return c.json({ error: "Only HR or Admin can exempt staff from ACR." }, 403);
    }
    const body = await jsonBody(
      c,
      z.object({
        staffSource: z.enum(["hospital", "acon"]).default("hospital"),
        staffId: z.number().int().positive(),
        reason: z
          .string()
          .min(3, "Please provide a brief reason for ACR exemption.")
          .max(500)
          .default("Exempted from ACR process by HR"),
        removeOpenDossiers: z.boolean().default(true),
      })
    );

    const result = await upsertStaffAcrExemption({
      staffSource: body.staffSource,
      staffId: body.staffId,
      reason: body.reason,
      removeOpenDossiers: body.removeOpenDossiers,
      actor,
    });
    if (!result) {
      return c.json({ error: "Staff record not found or inactive." }, 404);
    }
    return c.json(result, 201);
  })

  .post("/acr/exemptions/bulk", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr) {
      return c.json({ error: "Only HR or Admin can exempt staff from ACR." }, 403);
    }
    const body = await jsonBody(
      c,
      z.object({
        items: z
          .array(
            z.object({
              staffSource: z.enum(["hospital", "acon"]).default("hospital"),
              staffId: z.number().int().positive(),
            })
          )
          .min(1, "Select at least one staff member to exempt."),
        reason: z
          .string()
          .min(3, "Please provide a brief reason for ACR exemption.")
          .max(500),
        removeOpenDossiers: z.boolean().default(true),
      })
    );

    const exemptions = [];
    let removedDossierCount = 0;
    for (const item of body.items) {
      const result = await upsertStaffAcrExemption({
        staffSource: item.staffSource,
        staffId: item.staffId,
        reason: body.reason,
        removeOpenDossiers: body.removeOpenDossiers,
        actor,
      });
      if (result) {
        exemptions.push(result.exemption);
        removedDossierCount += result.removedDossierCount;
      }
    }

    return c.json(
      {
        exemptedCount: exemptions.length,
        removedDossierCount,
        exemptions,
      },
      201
    );
  })

  .delete("/acr/exemptions/:id", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr) {
      return c.json({ error: "Only HR or Admin can remove ACR exemptions." }, 403);
    }
    const { id } = idParam.parse(c.req.param());
    const [updated] = await db
      .update(acrExemptions)
      .set({ active: false })
      .where(and(eq(acrExemptions.id, id), eq(acrExemptions.active, true)))
      .returning();
    if (!updated) {
      return c.json({ error: "ACR exemption record not found." }, 404);
    }
    return c.json({ restored: true, exemption: updated });
  })

  // -------------------------------------------------------------------------
  // 5. ACR Dossiers Listing & Creation
  // -------------------------------------------------------------------------
  .get("/acr/reports", async (c) => {
    const actor = await getAcrActor(c);
    const cycleIdParam = c.req.query("cycleId");
    const entity = c.req.query("entity");
    const status = c.req.query("status");
    const category = c.req.query("category");
    const search = c.req.query("search")?.trim().toLowerCase();
    const scope = c.req.query("scope") || "all";

    let cycleId = cycleIdParam ? parseInt(cycleIdParam, 10) : null;
    if (!cycleId) {
      const [activeCycle] = await db
        .select()
        .from(acrCycles)
        .where(eq(acrCycles.status, "active"))
        .orderBy(desc(acrCycles.id))
        .limit(1);
      cycleId = activeCycle?.id ?? null;
    }
    if (!cycleId) {
      return c.json({ reports: [], stageCounts: {}, cycleId: null });
    }

    const allReports = await db
      .select()
      .from(acrReports)
      .where(eq(acrReports.cycleId, cycleId))
      .orderBy(asc(acrReports.acrNumber));

    // RBAC Visibility Filter
    const visibleReports = allReports.filter((r) => {
      const isOwn = isOwnAcrReport(actor, r);
      if (scope === "mine") return isOwn;
      if (scope === "team") return !isOwn && isAssignedReportingOfficer(actor, r);
      if (scope === "nursing_super")
        return !isOwn && actor.isNursingSuper && r.workflowTrack === "CLINICAL";
      if (scope === "executive")
        return !isOwn && actor.isExecutive && r.workflowTrack === "GENERAL";
      if (
        actor.isHr ||
        actor.isAdmin ||
        actor.isAgm ||
        actor.isGm ||
        actor.isMs ||
        actor.isMd
      ) {
        return true;
      }
      return (
        isOwn ||
        isAssignedReportingOfficer(actor, r) ||
        (actor.isNursingSuper && r.workflowTrack === "CLINICAL") ||
        (actor.isExecutive && r.workflowTrack === "GENERAL")
      );
    });

    // Entity filter for stage counts
    const entityScoped =
      entity && entity !== "ALL"
        ? visibleReports.filter((r) => r.entity === entity)
        : visibleReports;

    const stageCounts: Record<string, number> = {};
    for (const s of ACR_WORKFLOW_STAGES) stageCounts[s] = 0;
    for (const r of entityScoped) {
      stageCounts[r.status] = (stageCounts[r.status] || 0) + 1;
    }

    const filtered = entityScoped.filter((r) => {
      if (status && status !== "ALL" && r.status !== status) return false;
      if (category && category !== "ALL" && r.staffCategory !== category) return false;
      if (search) {
        const hay = `${r.acrNumber} ${r.employeeName} ${r.employeeCode} ${r.departmentName} ${r.designation} ${r.reportingOfficerName}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    // Load scores and audit logs in batch for filtered reports
    const reportIds = filtered.map((r) => r.id);
    const scoresByReport = new Map<number, any[]>();
    const logsByReport = new Map<number, any[]>();

    if (reportIds.length > 0) {
      const scoreRows = await db
        .select()
        .from(acrReportScores)
        .where(inArray(acrReportScores.reportId, reportIds))
        .orderBy(asc(acrReportScores.id));
      for (const s of scoreRows) {
        const arr = scoresByReport.get(s.reportId) ?? [];
        arr.push(s);
        scoresByReport.set(s.reportId, arr);
      }

      const logRows = await db
        .select()
        .from(acrAuditLogs)
        .where(inArray(acrAuditLogs.reportId, reportIds))
        .orderBy(asc(acrAuditLogs.id));
      for (const l of logRows) {
        const arr = logsByReport.get(l.reportId) ?? [];
        arr.push(l);
        logsByReport.set(l.reportId, arr);
      }
    }

    const enriched = filtered.map((r) => {
      const isOnlyAppraisee =
        isOwnAcrReport(actor, r) &&
        !actor.isHr &&
        !actor.isAdmin &&
        !actor.isNursingSuper &&
        !actor.isExecutive &&
        !actor.isAgm &&
        !actor.isGm &&
        !actor.isMs &&
        !actor.isMd &&
        !isAssignedReportingOfficer(actor, r);

      const safe = sanitizeAcrReportForViewer(r, { isOnlyAppraisee });
      const hideSelfScore = shouldHideSelfScoreFromViewer(actor, r);
      const hideInchargeScore = shouldHideInchargeScoreFromViewer(actor, r);
      const hideHigherScores = isOnlyAppraisee && r.status !== "COMPLETED";
      return {
        ...safe,
        ...(hideInchargeScore ? { reportingWeightedScore: null } : {}),
        scores: redactScoresForViewer(scoresByReport.get(r.id) ?? [], {
          hideSelfScore,
          hideInchargeScore,
          hideHigherScores,
        }),
        auditLogs: logsByReport.get(r.id) ?? [],
      };
    });

    return c.json({
      cycleId,
      stageCounts,
      reports: enriched,
    });
  })

  .get("/acr/reports/:id", async (c) => {
    const actor = await getAcrActor(c);
    const { id } = idParam.parse(c.req.param());
    const [raw] = await db
      .select()
      .from(acrReports)
      .where(eq(acrReports.id, id))
      .limit(1);
    if (!raw) return c.json({ error: "ACR dossier not found" }, 404);

    const canAccess =
      actor.isHr ||
      actor.isAdmin ||
      actor.isAgm ||
      actor.isGm ||
      actor.isMs ||
      actor.isMd ||
      (actor.isNursingSuper && raw.workflowTrack === "CLINICAL") ||
      (actor.isExecutive && raw.workflowTrack === "GENERAL") ||
      isOwnAcrReport(actor, raw) ||
      isAssignedReportingOfficer(actor, raw);
    if (!canAccess) {
      return c.json({ error: "Forbidden" }, 403);
    }

    const full = await fetchFullReportById(id, actor);
    return c.json(full);
  })

  .post("/acr/reports", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr) {
      return c.json({ error: "Only HR or Admin can create individual ACR dossiers." }, 403);
    }
    const body = await jsonBody(
      c,
      z.object({
        cycleId: z.number().int().positive(),
        staffSource: z.enum(["hospital", "acon"]),
        staffId: z.number().int().positive(),
        staffCategory: z.enum(ACR_CATEGORIES).optional(),
        reportingStaffId: z.number().int().nullable().optional(),
        reportingOfficerName: z.string().optional(),
        reportingTitle: z.string().optional(),
        releaseImmediately: z.boolean().default(true),
        overrideExemption: z.boolean().default(false),
      })
    );

    const [cycle] = await db
      .select()
      .from(acrCycles)
      .where(eq(acrCycles.id, body.cycleId))
      .limit(1);
    if (!cycle) return c.json({ error: "ACR cycle not found" }, 404);

    if (!body.overrideExemption) {
      const [exempt] = await db
        .select()
        .from(acrExemptions)
        .where(
          and(
            eq(acrExemptions.staffSource, body.staffSource),
            eq(acrExemptions.staffId, body.staffId),
            eq(acrExemptions.active, true)
          )
        )
        .limit(1);
      if (exempt) {
        return c.json(
          {
            error: `${exempt.employeeName} is set to skip the entire ACR process (${exempt.reason}). Remove their ACR exemption first before enrolling.`,
          },
          409
        );
      }
    }

    const [existing] = await db
      .select()
      .from(acrReports)
      .where(
        and(
          eq(acrReports.cycleId, body.cycleId),
          eq(acrReports.staffSource, body.staffSource),
          eq(acrReports.staffId, body.staffId)
        )
      )
      .limit(1);
    if (existing) {
      return c.json(
        { error: `ACR dossier ${existing.acrNumber} already exists for this employee in this cycle.` },
        409
      );
    }

    let entityName: string =
      body.staffSource === "acon"
        ? "Acme College of Nursing"
        : "ACME Fertility & HealthCare Centre";
    let employeeCode = "";
    let employeeName = "";
    let designation = "";
    let departmentId: number | null = null;
    let departmentName = "General";
    let isClinicalDept = false;
    let facultyType: string | null = null;

    if (body.staffSource === "acon") {
      const [emp] = await db
        .select()
        .from(aconStaff)
        .where(eq(aconStaff.staffId, body.staffId))
        .limit(1);
      if (!emp) return c.json({ error: "ACON staff record not found" }, 404);
      employeeCode = emp.employeeCode;
      employeeName = emp.name;
      designation = emp.designation;
      departmentId = emp.departmentId;
      facultyType = emp.facultyType;
      if (emp.departmentId) {
        const [d] = await db
          .select()
          .from(aconDepartments)
          .where(eq(aconDepartments.id, emp.departmentId))
          .limit(1);
        if (d) departmentName = d.name;
      }
    } else {
      const [emp] = await db
        .select()
        .from(staff)
        .where(and(eq(staff.staffId, body.staffId), eq(staff.active, true)))
        .limit(1);
      if (!emp) return c.json({ error: "Staff record not found" }, 404);
      employeeCode = emp.employeeCode;
      employeeName = emp.name;
      designation = emp.role;
      const [deptRow] = await db
        .select({
          departmentId: departments.id,
          departmentName: departments.name,
          isClinical: departments.isClinical,
        })
        .from(staffDepartments)
        .innerJoin(departments, eq(staffDepartments.departmentId, departments.id))
        .where(
          and(
            eq(staffDepartments.staffId, emp.staffId),
            eq(staffDepartments.staffVersion, emp.version),
            eq(staffDepartments.status, "Active")
          )
        )
        .limit(1);
      if (deptRow) {
        departmentId = deptRow.departmentId;
        departmentName = deptRow.departmentName;
        isClinicalDept = Boolean(deptRow.isClinical);
      }
    }

    const [entitySettings] = await db
      .select()
      .from(acrSettings)
      .where(eq(acrSettings.entity, entityName))
      .limit(1);

    const staffCategory =
      body.staffCategory ||
      inferStaffCategory({
        entity: entityName,
        departmentName,
        designation,
        role: designation,
        facultyType,
      });
    const workflowTrack = inferWorkflowTrack({
      isClinicalDept,
    });

    const reportingUserId = await resolveUserIdForStaff(
      body.staffSource,
      body.reportingStaffId ?? null
    );
    const bio = await computeBiometricAndCbtForStaff({
      staffSource: body.staffSource,
      staffId: body.staffId,
      startDate: String(cycle.startDate).slice(0, 10),
      endDate: String(cycle.endDate).slice(0, 10),
    });

    const cycleYear =
      parseInt(String(cycle.startDate).slice(0, 4), 10) || new Date().getFullYear();
    const acrNumber = await getNextAcrNumber(entityName, cycleYear);

    const [created] = await db
      .insert(acrReports)
      .values({
        acrNumber,
        cycleId: body.cycleId,
        entity: entityName,
        staffSource: body.staffSource,
        staffId: body.staffId,
        employeeCode,
        employeeName,
        designation,
        departmentId,
        departmentName,
        staffCategory,
        workflowTrack,
        reportingStaffId: body.reportingStaffId ?? null,
        reportingUserId,
        reportingOfficerName:
          body.reportingOfficerName?.trim() ||
          entitySettings?.gmName ||
          "Dept. In-Charge",
        reportingTitle: body.reportingTitle?.trim() || `${departmentName} In-Charge`,
        executiveStaffId: entitySettings?.executiveStaffId ?? null,
        executiveUserId: entitySettings?.executiveUserId ?? null,
        executiveOfficerName: entitySettings?.executiveName || "Management Executive (MGT)",
        agmStaffId: entitySettings?.agmStaffId ?? null,
        agmUserId: entitySettings?.agmUserId ?? null,
        agmOfficerName: entitySettings?.agmName || "Assistant General Manager (AGM)",
        reviewingStaffId: entitySettings?.gmStaffId ?? null,
        reviewingUserId: entitySettings?.gmUserId ?? null,
        reviewingOfficerName: entitySettings?.gmName || "Subhash (General Manager)",
        msStaffId: entitySettings?.msStaffId ?? null,
        msUserId: entitySettings?.msUserId ?? null,
        msOfficerName: entitySettings?.msName || "MS / COO",
        acceptingStaffId: entitySettings?.mdStaffId ?? null,
        acceptingUserId: entitySettings?.mdUserId ?? null,
        acceptingOfficerName: entitySettings?.mdName || "Managing Director",
        status: body.releaseImmediately ? "SELF_APPRAISAL_PENDING" : "DRAFT",
        totalWorkingDays: bio.totalWorkingDays,
        daysPresent: bio.daysPresent,
        unapprovedAbsences: bio.unapprovedAbsences,
        lateMarksCount: bio.lateMarksCount,
        approvedLeaveDays: String(bio.approvedLeaveDays),
        cbtAvgScore: bio.cbtAvgScore !== null ? String(bio.cbtAvgScore) : null,
        biometricSyncedAt: new Date(),
      })
      .returning();

    const allCriteria = await db
      .select()
      .from(acrCriteria)
      .where(eq(acrCriteria.active, true))
      .orderBy(asc(acrCriteria.displayOrder), asc(acrCriteria.id));

    const catCriteria = resolveCriteriaForStaff(allCriteria, {
      staffSource: body.staffSource,
      departmentId,
      staffCategory,
      fallbackCategory:
        body.staffSource === "acon" ? "TEACHING_FACULTY" : "ADMIN_FRONT_OFFICE",
    });

    if (catCriteria.length > 0) {
      await db.insert(acrReportScores).values(
        catCriteria.map((cItem) => ({
          reportId: created.id,
          criterionId: cItem.id,
          criterionCode: cItem.code,
          criterionSection: cItem.section,
          criterionTitle: cItem.title,
          criterionDescription: cItem.description,
          weightage: cItem.weightage,
        }))
      );
    }

    await db.insert(acrAuditLogs).values({
      reportId: created.id,
      actorUserId: actor.user?.id ?? null,
      actorStaffId: actor.hospitalStaff?.staffId ?? null,
      actorName: actor.displayName,
      actorRole: "HR_ADMIN",
      action: "INITIATED_ACR_CYCLE",
      note: `Created individual ACR ${acrNumber} (${staffCategory}).`,
    });

    const full = await fetchFullReportById(created.id, actor);
    return c.json(full, 201);
  })

  // -------------------------------------------------------------------------
  // 6. Stage Actions (Release, Self-Appraisal, Dept Review, GM Review, MD Sign-Off)
  // -------------------------------------------------------------------------
  .post("/acr/reports/:id/release", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr) {
      return c.json({ error: "Only HR or Admin can release ACR drafts." }, 403);
    }
    const { id } = idParam.parse(c.req.param());
    const [report] = await db
      .select()
      .from(acrReports)
      .where(eq(acrReports.id, id))
      .limit(1);
    if (!report) return c.json({ error: "ACR dossier not found" }, 404);
    if (report.status !== "DRAFT") {
      return c.json({ error: "Only DRAFT dossiers can be released." }, 400);
    }

    await db
      .update(acrReports)
      .set({ status: "SELF_APPRAISAL_PENDING" })
      .where(eq(acrReports.id, id));

    await db.insert(acrAuditLogs).values({
      reportId: id,
      actorUserId: actor.user?.id ?? null,
      actorStaffId: actor.hospitalStaff?.staffId ?? null,
      actorName: actor.displayName,
      actorRole: "HR_ADMIN",
      action: "RELEASED_TO_EMPLOYEE",
      note: `Released ${report.acrNumber} to ${report.employeeName} for Self-Appraisal.`,
    });

    const targetUid = await resolveUserIdForStaff(report.staffSource, report.staffId);
    if (targetUid) {
      await sendNotification({
        userId: targetUid,
        title: `ACR Self-Appraisal Open (${report.acrNumber})`,
        message: `Your Annual Confidential Report is ready for Part I Self-Appraisal.`,
        type: "info",
        link: "/acr",
      });
    }

    return c.json(await fetchFullReportById(id, actor));
  })

  .put("/acr/reports/:id/kpis", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr) {
      return c.json(
        { error: "Only HR or Admin can customize KPIs. Staff cannot modify their own KPIs." },
        403
      );
    }
    const { id } = idParam.parse(c.req.param());
    const body = await jsonBody(
      c,
      z.object({
        kpis: z
          .array(
            z.object({
              criterionCode: z.string().min(1).max(60).optional(),
              criterionSection: z.string().min(2, "KPI section is required").max(120),
              criterionTitle: z.string().min(2, "KPI title is required").max(300),
              criterionDescription: z.string().max(1000).default(""),
              weightage: z.number().int().min(1).max(100),
            })
          )
          .min(1, "At least one KPI item is required."),
      })
    );

    const totalWeight = body.kpis.reduce((acc, k) => acc + k.weightage, 0);
    if (totalWeight !== 100) {
      return c.json(
        { error: `Total KPI weightage must equal 100% (currently ${totalWeight}%).` },
        400
      );
    }

    const [report] = await db
      .select()
      .from(acrReports)
      .where(eq(acrReports.id, id))
      .limit(1);
    if (!report) return c.json({ error: "ACR dossier not found" }, 404);
    if (report.isLocked || report.status === "COMPLETED") {
      return c.json({ error: "Cannot modify KPIs on a finalized & locked ACR dossier." }, 400);
    }

    const existingScores = await db
      .select()
      .from(acrReportScores)
      .where(eq(acrReportScores.reportId, id));
    const existingByCode = new Map(existingScores.map((s) => [s.criterionCode, s]));

    await db.delete(acrReportScores).where(eq(acrReportScores.reportId, id));

    const newRows = body.kpis.map((item, idx) => {
      const code =
        item.criterionCode?.trim() ||
        `custom_${id}_${idx + 1}_${Date.now().toString(36)}`;
      const prev = existingByCode.get(code);
      return {
        reportId: id,
        criterionId: prev?.criterionId ?? null,
        criterionCode: code,
        criterionSection: item.criterionSection.trim(),
        criterionTitle: item.criterionTitle.trim(),
        criterionDescription: item.criterionDescription.trim(),
        weightage: item.weightage,
        selfScore: prev?.selfScore ?? null,
        reportingScore: prev?.reportingScore ?? null,
        nursingSuperScore: prev?.nursingSuperScore ?? null,
        evaluatorComment: prev?.evaluatorComment ?? "",
      };
    });

    await db.insert(acrReportScores).values(newRows);

    const hasAnyReportingScore = newRows.some((r) => r.reportingScore !== null);
    if (hasAnyReportingScore) {
      const weighted = computeWeightedScore(
        newRows.map((r) => ({
          weightage: r.weightage,
          selfScore: r.selfScore,
          reportingScore: r.reportingScore,
        })),
        "reporting"
      );
      await db
        .update(acrReports)
        .set({ reportingWeightedScore: String(weighted) })
        .where(eq(acrReports.id, id));
    }

    await db.insert(acrAuditLogs).values({
      reportId: id,
      actorUserId: actor.user?.id ?? null,
      actorStaffId: actor.hospitalStaff?.staffId ?? actor.aconStaffRow?.staffId ?? null,
      actorName: actor.displayName,
      actorRole: "HR_ADMIN",
      action: "UPDATED_KPI_LIST",
      note: `HR/Admin updated ${newRows.length} KPI item(s) totaling 100% weightage.`,
    });

    return c.json(await fetchFullReportById(id, actor));
  })

  .put("/acr/reports/:id/self-appraisal", async (c) => {
    const actor = await getAcrActor(c);
    const { id } = idParam.parse(c.req.param());
    const body = await jsonBody(
      c,
      z.object({
        keyAchievements: z.string().default(""),
        nabhTrainingAttended: z.string().default(""),
        challengesFaced: z.string().default(""),
        scores: z
          .array(
            z.object({
              criterionCode: z.string(),
              selfScore: z.number().min(0).max(10).nullable(),
            })
          )
          .default([]),
        submit: z.boolean().default(false),
      })
    );

    const [report] = await db
      .select()
      .from(acrReports)
      .where(eq(acrReports.id, id))
      .limit(1);
    if (!report) return c.json({ error: "ACR dossier not found" }, 404);
    if (report.isLocked || report.status === "COMPLETED") {
      return c.json({ error: "This ACR dossier is finalized and locked." }, 400);
    }

    const isOwner = isOwnAcrReport(actor, report);
    if (!isOwner && !actor.isHr) {
      return c.json({ error: "Only the appraisee or HR/Admin can update Part I Self-Appraisal." }, 403);
    }
    if (report.status !== "SELF_APPRAISAL_PENDING" && !actor.isHr) {
      return c.json({ error: "Self-appraisal can only be edited while pending employee submission." }, 400);
    }

    if (body.submit && !body.keyAchievements.trim()) {
      return c.json({ error: "Please enter Key Achievements & Departmental Contributions before submitting." }, 400);
    }

    for (const s of body.scores) {
      await db
        .update(acrReportScores)
        .set({
          selfScore: s.selfScore !== null ? String(clampScore(s.selfScore)) : null,
        })
        .where(
          and(
            eq(acrReportScores.reportId, id),
            eq(acrReportScores.criterionCode, s.criterionCode)
          )
        );
    }

    const updatedScores = await db
      .select()
      .from(acrReportScores)
      .where(eq(acrReportScores.reportId, id));
    const selfWeighted = computeWeightedScore(updatedScores, "self");

    const nextStatus = body.submit ? "DEPT_REVIEW_PENDING" : report.status;
    await db
      .update(acrReports)
      .set({
        keyAchievements: body.keyAchievements,
        nabhTrainingAttended: body.nabhTrainingAttended,
        challengesFaced: body.challengesFaced,
        selfWeightedScore: String(selfWeighted),
        ...(body.submit
          ? {
              status: nextStatus,
              selfSubmittedAt: new Date(),
            }
          : {}),
      })
      .where(eq(acrReports.id, id));

    if (body.submit) {
      await db.insert(acrAuditLogs).values({
        reportId: id,
        actorUserId: actor.user?.id ?? null,
        actorStaffId: actor.hospitalStaff?.staffId ?? actor.aconStaffRow?.staffId ?? null,
        actorName: actor.displayName,
        actorRole: isOwner ? "EMPLOYEE" : "HR_ADMIN",
        action: "SUBMITTED_SELF_APPRAISAL",
        note: `Self-appraisal submitted (Self Weighted Score: ${selfWeighted}%); routed to ${report.reportingOfficerName} for evaluation.`,
      });

      const reportingUid =
        report.reportingUserId ||
        (await resolveUserIdForStaff(report.staffSource, report.reportingStaffId));
      if (reportingUid) {
        await sendNotification({
          userId: reportingUid,
          title: `ACR Pending Dept. Review (${report.acrNumber})`,
          message: `${report.employeeName} submitted their self-appraisal for your Level 1 review.`,
          type: "info",
          link: "/acr",
        });
      }
    }

    return c.json(await fetchFullReportById(id, actor));
  })

  .put("/acr/reports/:id/dept-review", async (c) => {
    const actor = await getAcrActor(c);
    const { id } = idParam.parse(c.req.param());
    const body = await jsonBody(
      c,
      z.object({
        reportingRemarks: z.string().default(""),
        integrity: z.enum(ACR_INTEGRITY_OPTIONS).default("Beyond Doubt"),
        scores: z
          .array(
            z.object({
              criterionCode: z.string(),
              reportingScore: z.number().min(0).max(10).nullable(),
              evaluatorComment: z.string().default(""),
            })
          )
          .default([]),
        submit: z.boolean().default(false),
      })
    );

    const [report] = await db
      .select()
      .from(acrReports)
      .where(eq(acrReports.id, id))
      .limit(1);
    if (!report) return c.json({ error: "ACR dossier not found" }, 404);
    if (report.isLocked || report.status === "COMPLETED") {
      return c.json({ error: "This ACR dossier is finalized and locked." }, 400);
    }
    if (isOwnAcrReport(actor, report)) {
      return c.json(
        { error: "Staff members cannot evaluate or approve their own ACR dossier." },
        403
      );
    }

    if (!isAssignedReportingOfficer(actor, report)) {
      return c.json({ error: "Only the designated Dept. In-Charge or HR/Admin can submit Level 1 evaluation." }, 403);
    }
    if (report.status !== "DEPT_REVIEW_PENDING" && !actor.isHr) {
      return c.json({ error: "Dept. In-Charge review can only be submitted at the Dept. Review stage." }, 400);
    }

    for (const s of body.scores) {
      await db
        .update(acrReportScores)
        .set({
          reportingScore:
            s.reportingScore !== null ? String(clampScore(s.reportingScore)) : null,
          evaluatorComment: s.evaluatorComment,
        })
        .where(
          and(
            eq(acrReportScores.reportId, id),
            eq(acrReportScores.criterionCode, s.criterionCode)
          )
        );
    }

    const updatedScores = await db
      .select()
      .from(acrReportScores)
      .where(eq(acrReportScores.reportId, id));
    const reportingWeighted = computeWeightedScore(updatedScores, "reporting");
    const isClinical = report.workflowTrack === "CLINICAL";
    const nextStage: AcrWorkflowStatus = isClinical
      ? "NURSING_SUPER_REVIEW_PENDING"
      : "HR_AGM_GM_REVIEW_PENDING";
    const nextTargetName = isClinical
      ? report.nursingSuperOfficerName || "Nursing Supervisors"
      : "HR / AGM / GM (Parallel Review)";

    await db
      .update(acrReports)
      .set({
        reportingRemarks: body.reportingRemarks,
        integrity: body.integrity,
        reportingWeightedScore: String(reportingWeighted),
        ...(body.submit
          ? {
              status: nextStage,
              reportingSubmittedAt: new Date(),
            }
          : {}),
      })
      .where(eq(acrReports.id, id));

    if (body.submit) {
      await db.insert(acrAuditLogs).values({
        reportId: id,
        actorUserId: actor.user?.id ?? null,
        actorStaffId: actor.hospitalStaff?.staffId ?? actor.aconStaffRow?.staffId ?? null,
        actorName: actor.displayName,
        actorRole: "DEPT_INCHARGE",
        action: "DEPT_REVIEW_COMPLETED",
        note: `Evaluated by ${actor.displayName} (${reportingWeighted}%). Forwarded to ${nextTargetName}.`,
      });

      const notifyUserIds = isClinical
        ? [report.nursingSuperUserId]
        : [report.agmUserId, report.reviewingUserId];
      for (const uid of notifyUserIds) {
        if (!uid) continue;
        await sendNotification({
          userId: uid,
          title: `ACR Pending ${isClinical ? "Nursing Supervisor" : "HR / AGM / GM Parallel"} Review (${report.acrNumber})`,
          message: `${report.employeeName} (${report.departmentName}) evaluated at ${reportingWeighted}% by Dept. In-Charge.`,
          type: "info",
          link: "/acr",
        });
      }
    }

    return c.json(await fetchFullReportById(id, actor));
  })

  // Clinical Stage 3: Nursing Supervisors Review -> HR
  .put("/acr/reports/:id/nursing-super-review", async (c) => {
    const actor = await getAcrActor(c);
    const { id } = idParam.parse(c.req.param());
    const body = await jsonBody(
      c,
      z.object({
        nursingSuperRemarks: z.string().default(""),
        nursingSuperDecision: z
          .enum([
            "NA",
            "Verified Competent",
            "Needs Supervised Practice",
            "Remedial Training Required",
          ])
          .default("NA"),
        nursingSuperScore: z.number().min(0).max(100).nullable().optional(),
        scores: z
          .array(
            z.object({
              criterionCode: z.string().min(1),
              nursingSuperScore: z.number().min(0).max(10).nullable(),
            })
          )
          .optional(),
        submit: z.boolean().default(false),
      })
    );

    const [report] = await db
      .select()
      .from(acrReports)
      .where(eq(acrReports.id, id))
      .limit(1);
    if (!report) return c.json({ error: "ACR dossier not found" }, 404);
    if (report.isLocked || report.status === "COMPLETED") {
      return c.json({ error: "This ACR dossier is finalized and locked." }, 400);
    }
    if (isOwnAcrReport(actor, report)) {
      return c.json(
        { error: "Staff members cannot evaluate or approve their own ACR dossier." },
        403
      );
    }

    if (!actor.isNursingSuper && !actor.isAdmin) {
      return c.json(
        { error: "Only Nursing Supervisors or Admin can submit Nursing Supervisor verification." },
        403
      );
    }
    if (report.status !== "NURSING_SUPER_REVIEW_PENDING" && !actor.isAdmin) {
      return c.json(
        { error: "Nursing Supervisor review is only editable at NURSING_SUPER_REVIEW_PENDING." },
        400
      );
    }

    if (body.scores && body.scores.length > 0) {
      for (const s of body.scores) {
        await db
          .update(acrReportScores)
          .set({
            nursingSuperScore:
              s.nursingSuperScore !== null ? String(clampScore(s.nursingSuperScore)) : null,
          })
          .where(
            and(
              eq(acrReportScores.reportId, id),
              eq(acrReportScores.criterionCode, s.criterionCode)
            )
          );
      }
    }

    const updatedNsScores =
      body.scores && body.scores.length > 0
        ? await db
            .select()
            .from(acrReportScores)
            .where(eq(acrReportScores.reportId, id))
        : [];
    const hasAnyNsKpiScore = updatedNsScores.some((s) => s.nursingSuperScore !== null);
    const nsWeightedFromKpis = hasAnyNsKpiScore
      ? computeWeightedScore(updatedNsScores, "nursingSuper")
      : null;
    const resolvedNsScore =
      body.nursingSuperScore !== null && body.nursingSuperScore !== undefined
        ? String(Number(body.nursingSuperScore.toFixed(1)))
        : nsWeightedFromKpis !== null
          ? String(nsWeightedFromKpis)
          : report.nursingSuperScore;

    await db
      .update(acrReports)
      .set({
        nursingSuperRemarks: body.nursingSuperRemarks,
        nursingSuperDecision: body.nursingSuperDecision,
        nursingSuperScore: resolvedNsScore,
        ...(body.submit
          ? {
              status: "HR_AGM_GM_REVIEW_PENDING",
              nursingSuperReviewedAt: new Date(),
              nursingSuperReviewedByUserId: actor.user?.id ?? null,
              nursingSuperOfficerName: actor.displayName,
            }
          : {}),
      })
      .where(eq(acrReports.id, id));

    if (body.submit) {
      await db.insert(acrAuditLogs).values({
        reportId: id,
        actorUserId: actor.user?.id ?? null,
        actorStaffId: actor.hospitalStaff?.staffId ?? actor.aconStaffRow?.staffId ?? null,
        actorName: actor.displayName,
        actorRole: "NURSING_SUPER",
        action: "NURSING_SUPER_REVIEW_COMPLETED",
        note: `Nursing Supervisor (${actor.displayName}) decision: ${body.nursingSuperDecision}. Forwarded to HR / AGM / GM (Parallel Review).`,
      });

      for (const uid of [report.agmUserId, report.reviewingUserId]) {
        if (!uid) continue;
        await sendNotification({
          userId: uid,
          title: `ACR Pending Parallel Review (${report.acrNumber})`,
          message: `${report.employeeName} cleared Nursing Supervisor verification and is awaiting HR / AGM / GM parallel review.`,
          type: "info",
          link: "/acr",
        });
      }
    }

    return c.json(await fetchFullReportById(id, actor));
  })

  // Parallel Stage: HR, AGM & GM can execute in any order; advances to MS / COO once all 3 complete
  .put("/acr/reports/:id/hr-review", async (c) => {
    const actor = await getAcrActor(c);
    const { id } = idParam.parse(c.req.param());
    const body = await jsonBody(
      c,
      z.object({
        hrRemarks: z.string().default(""),
        hrBiometricVerified: z.boolean().default(true),
        hrKpis: z
          .array(
            z.object({
              code: z.string().min(1),
              section: z.string().min(1).default("HR Compliance"),
              title: z.string().min(1),
              description: z.string().default(""),
              weightage: z.number().int().min(1).max(100),
              score: z.number().min(0).max(10).nullable().optional(),
              comment: z.string().default(""),
            })
          )
          .optional(),
        submit: z.boolean().default(false),
      })
    );

    if (body.hrKpis && body.hrKpis.length > 0) {
      const totalWeight = body.hrKpis.reduce((acc, k) => acc + k.weightage, 0);
      if (totalWeight !== 100) {
        return c.json(
          { error: `Total HR KPI weightage must equal 100% (currently ${totalWeight}%).` },
          400
        );
      }
    }

    const [report] = await db
      .select()
      .from(acrReports)
      .where(eq(acrReports.id, id))
      .limit(1);
    if (!report) return c.json({ error: "ACR dossier not found" }, 404);
    if (report.isLocked || report.status === "COMPLETED") {
      return c.json({ error: "This ACR dossier is finalized and locked." }, 400);
    }
    if (isOwnAcrReport(actor, report)) {
      return c.json(
        { error: "Staff members cannot evaluate or approve their own ACR dossier." },
        403
      );
    }

    if (!actor.isHr) {
      return c.json({ error: "Only HR or Admin can submit HR review." }, 403);
    }
    if (report.status !== "HR_AGM_GM_REVIEW_PENDING" && !actor.isAdmin) {
      return c.json(
        { error: "HR review can only be submitted at HR_AGM_GM_REVIEW_PENDING." },
        400
      );
    }

    const baseHrKpis: AcrHrKpiItem[] =
      body.hrKpis && body.hrKpis.length > 0
        ? body.hrKpis.map((item) => ({
            code: item.code.trim(),
            section: item.section.trim(),
            title: item.title.trim(),
            description: item.description.trim(),
            weightage: item.weightage,
            score:
              item.score !== null && item.score !== undefined
                ? clampScore(item.score)
                : null,
            comment: item.comment.trim(),
          }))
        : Array.isArray(report.hrKpiScores) && report.hrKpiScores.length > 0
          ? report.hrKpiScores
          : DEFAULT_HR_ACR_KPIS.map((d) => ({ ...d }));

    const hrWeighted = computeHrKpiWeightedScore(baseHrKpis);
    const allParallelDone = Boolean(
      body.submit && report.agmReviewedAt && report.gmReviewedAt
    );

    await db
      .update(acrReports)
      .set({
        hrRemarks: body.hrRemarks,
        hrBiometricVerified: body.hrBiometricVerified,
        hrKpiScores: baseHrKpis,
        hrWeightedScore: hrWeighted !== null ? String(hrWeighted) : null,
        ...(body.submit
          ? {
              hrReviewedAt: new Date(),
              hrReviewedByUserId: actor.user?.id ?? null,
              ...(allParallelDone ? { status: "MS_REVIEW_PENDING" } : {}),
            }
          : {}),
      })
      .where(eq(acrReports.id, id));

    if (body.submit) {
      await db.insert(acrAuditLogs).values({
        reportId: id,
        actorUserId: actor.user?.id ?? null,
        actorStaffId: actor.hospitalStaff?.staffId ?? null,
        actorName: actor.displayName,
        actorRole: "HR_ADMIN",
        action: "HR_REVIEW_COMPLETED",
        note: `HR KPI review completed by ${actor.displayName} (HR KPI Score: ${
          hrWeighted !== null ? `${hrWeighted}%` : "Not Scored"
        }, Biometric Verified: ${body.hrBiometricVerified ? "Yes" : "No"}). ${
          allParallelDone
            ? `All parallel HR/AGM/GM reviews complete; forwarded to ${report.msOfficerName || "MS / COO"}.`
            : "Awaiting remaining parallel AGM/GM sign-offs."
        }`,
      });

      if (allParallelDone && report.msUserId) {
        await sendNotification({
          userId: report.msUserId,
          title: `ACR Pending MS / COO Review (${report.acrNumber})`,
          message: `${report.employeeName} completed parallel HR, AGM & GM reviews and is awaiting MS / COO sign-off.`,
          type: "info",
          link: "/acr",
        });
      }
    }

    return c.json(await fetchFullReportById(id, actor));
  })

  .put("/acr/reports/:id/agm-review", async (c) => {
    const actor = await getAcrActor(c);
    const { id } = idParam.parse(c.req.param());
    const body = await jsonBody(
      c,
      z.object({
        agmRemarks: z.string().default(""),
        agmRecommendedGrade: z.enum(["NA", ...ACR_GRADES]).default("NA"),
        submit: z.boolean().default(false),
      })
    );

    const [report] = await db
      .select()
      .from(acrReports)
      .where(eq(acrReports.id, id))
      .limit(1);
    if (!report) return c.json({ error: "ACR dossier not found" }, 404);
    if (report.isLocked || report.status === "COMPLETED") {
      return c.json({ error: "This ACR dossier is finalized and locked." }, 400);
    }
    if (isOwnAcrReport(actor, report)) {
      return c.json(
        { error: "Staff members cannot evaluate or approve their own ACR dossier." },
        403
      );
    }

    if (!actor.isAgm) {
      return c.json({ error: "Only AGM or Admin can submit AGM review." }, 403);
    }
    if (report.status !== "HR_AGM_GM_REVIEW_PENDING" && !actor.isAdmin) {
      return c.json(
        { error: "AGM review can only be submitted at HR_AGM_GM_REVIEW_PENDING." },
        400
      );
    }

    const allParallelDone = Boolean(
      body.submit && report.hrReviewedAt && report.gmReviewedAt
    );

    await db
      .update(acrReports)
      .set({
        agmRemarks: body.agmRemarks,
        agmRecommendedGrade: body.agmRecommendedGrade,
        ...(body.submit
          ? {
              agmReviewedAt: new Date(),
              agmReviewedByUserId: actor.user?.id ?? null,
              ...(allParallelDone ? { status: "MS_REVIEW_PENDING" } : {}),
            }
          : {}),
      })
      .where(eq(acrReports.id, id));

    if (body.submit) {
      await db.insert(acrAuditLogs).values({
        reportId: id,
        actorUserId: actor.user?.id ?? null,
        actorStaffId: actor.hospitalStaff?.staffId ?? null,
        actorName: actor.displayName,
        actorRole: "AGM",
        action: "AGM_REVIEW_COMPLETED",
        note: `Reviewed by AGM ${actor.displayName} (Grade: ${body.agmRecommendedGrade}). ${
          allParallelDone
            ? `All parallel HR/AGM/GM reviews complete; forwarded to ${report.msOfficerName || "MS / COO"}.`
            : "Awaiting remaining parallel HR/GM sign-offs."
        }`,
      });

      if (allParallelDone && report.msUserId) {
        await sendNotification({
          userId: report.msUserId,
          title: `ACR Pending MS / COO Review (${report.acrNumber})`,
          message: `${report.employeeName} completed parallel HR, AGM & GM reviews and is awaiting MS / COO sign-off.`,
          type: "info",
          link: "/acr",
        });
      }
    }

    return c.json(await fetchFullReportById(id, actor));
  })

  .put("/acr/reports/:id/gm-review", async (c) => {
    const actor = await getAcrActor(c);
    const { id } = idParam.parse(c.req.param());
    const body = await jsonBody(
      c,
      z.object({
        gmRemarks: z.string().default(""),
        gmAdjustedScore: z.number().min(0).max(100).nullable().optional(),
        gmRecommendedGrade: z.enum(["NA", ...ACR_GRADES]).default("NA"),
        recommendIncrement: z.boolean().default(true),
        recommendPromotion: z.boolean().default(false),
        submit: z.boolean().default(false),
      })
    );

    const [report] = await db
      .select()
      .from(acrReports)
      .where(eq(acrReports.id, id))
      .limit(1);
    if (!report) return c.json({ error: "ACR dossier not found" }, 404);
    if (report.isLocked || report.status === "COMPLETED") {
      return c.json({ error: "This ACR dossier is finalized and locked." }, 400);
    }
    if (isOwnAcrReport(actor, report)) {
      return c.json(
        { error: "Staff members cannot evaluate or approve their own ACR dossier." },
        403
      );
    }

    if (!actor.isGm) {
      return c.json({ error: "Only the General Manager or Admin can complete GM calibration." }, 403);
    }
    if (report.status !== "HR_AGM_GM_REVIEW_PENDING" && !actor.isAdmin) {
      return c.json({ error: "GM review can only be submitted at HR_AGM_GM_REVIEW_PENDING." }, 400);
    }

    const calibratedScore =
      body.gmAdjustedScore !== null && body.gmAdjustedScore !== undefined
        ? Number(body.gmAdjustedScore.toFixed(1))
        : null;
    const allParallelDone = Boolean(
      body.submit && report.hrReviewedAt && report.agmReviewedAt
    );
    const nextOfficerName = report.msOfficerName || "MS / COO";

    await db
      .update(acrReports)
      .set({
        gmRemarks: body.gmRemarks,
        gmAdjustedScore: calibratedScore !== null ? String(calibratedScore) : null,
        gmRecommendedGrade: body.gmRecommendedGrade,
        recommendIncrement: body.recommendIncrement,
        recommendPromotion: body.recommendPromotion,
        ...(body.submit
          ? {
              gmReviewedAt: new Date(),
              gmReviewedByUserId: actor.user?.id ?? null,
              ...(allParallelDone ? { status: "MS_REVIEW_PENDING" } : {}),
            }
          : {}),
      })
      .where(eq(acrReports.id, id));

    if (body.submit) {
      await db.insert(acrAuditLogs).values({
        reportId: id,
        actorUserId: actor.user?.id ?? null,
        actorStaffId: actor.hospitalStaff?.staffId ?? null,
        actorName: actor.displayName,
        actorRole: "GM",
        action: "GM_REVIEW_COMPLETED",
        note: `Calibrated by ${actor.displayName} (${calibratedScore !== null ? `${calibratedScore}%` : "No score override"}, Grade: ${body.gmRecommendedGrade}). ${
          allParallelDone
            ? `All parallel HR/AGM/GM reviews complete; forwarded to ${nextOfficerName}.`
            : "Awaiting remaining parallel HR/AGM sign-offs."
        }`,
      });

      if (allParallelDone && report.msUserId) {
        await sendNotification({
          userId: report.msUserId,
          title: `ACR Pending MS / COO Review (${report.acrNumber})`,
          message: `${report.employeeName} completed parallel HR, AGM & GM reviews for MS / COO sign-off.`,
          type: "info",
          link: "/acr",
        });
      }
    }

    return c.json(await fetchFullReportById(id, actor));
  })

  // Clinical Stage 7: Medical Superintendent (MS) Review -> MD
  .put("/acr/reports/:id/ms-review", async (c) => {
    const actor = await getAcrActor(c);
    const { id } = idParam.parse(c.req.param());
    const body = await jsonBody(
      c,
      z.object({
        msRemarks: z.string().default(""),
        msAdjustedScore: z.number().min(0).max(100).nullable().optional(),
        msClinicalEndorsement: z
          .enum(["NA", "Endorsed", "Conditional — Training", "Withheld"])
          .default("NA"),
        msRecommendedGrade: z.enum(["NA", ...ACR_GRADES]).default("NA"),
        submit: z.boolean().default(false),
      })
    );

    const [report] = await db
      .select()
      .from(acrReports)
      .where(eq(acrReports.id, id))
      .limit(1);
    if (!report) return c.json({ error: "ACR dossier not found" }, 404);
    if (report.isLocked || report.status === "COMPLETED") {
      return c.json({ error: "This ACR dossier is finalized and locked." }, 400);
    }
    if (isOwnAcrReport(actor, report)) {
      return c.json(
        { error: "Staff members cannot evaluate or approve their own ACR dossier." },
        403
      );
    }

    if (!actor.isMs) {
      return c.json(
        { error: "Only the Medical Superintendent or Admin can submit MS clinical endorsement." },
        403
      );
    }
    if (report.status !== "MS_REVIEW_PENDING" && !actor.isAdmin) {
      return c.json(
        { error: "MS review can only be submitted at MS_REVIEW_PENDING." },
        400
      );
    }

    const msCalibratedScore =
      body.msAdjustedScore !== null && body.msAdjustedScore !== undefined
        ? Number(body.msAdjustedScore.toFixed(1))
        : null;

    await db
      .update(acrReports)
      .set({
        msRemarks: body.msRemarks,
        msAdjustedScore: msCalibratedScore !== null ? String(msCalibratedScore) : null,
        msClinicalEndorsement: body.msClinicalEndorsement,
        msRecommendedGrade: body.msRecommendedGrade,
        ...(body.submit
          ? {
              status: "MD_APPROVAL_PENDING",
              msReviewedAt: new Date(),
              msReviewedByUserId: actor.user?.id ?? null,
            }
          : {}),
      })
      .where(eq(acrReports.id, id));

    if (body.submit) {
      await db.insert(acrAuditLogs).values({
        reportId: id,
        actorUserId: actor.user?.id ?? null,
        actorStaffId: actor.hospitalStaff?.staffId ?? null,
        actorName: actor.displayName,
        actorRole: "MS",
        action: "MS_REVIEW_COMPLETED",
        note: `Medical Superintendent (${actor.displayName}) ${body.msClinicalEndorsement} (Grade: ${body.msRecommendedGrade}). Forwarded to ${report.acceptingOfficerName}.`,
      });

      if (report.acceptingUserId) {
        await sendNotification({
          userId: report.acceptingUserId,
          title: `ACR Pending MD Countersignature (${report.acrNumber})`,
          message: `${report.employeeName} endorsed by MS (${body.msClinicalEndorsement}, ${body.msRecommendedGrade}) for final MD sign-off.`,
          type: "info",
          link: "/acr",
        });
      }
    }

    return c.json(await fetchFullReportById(id, actor));
  })

  .put("/acr/reports/:id/md-approval", async (c) => {
    const actor = await getAcrActor(c);
    const { id } = idParam.parse(c.req.param());
    const body = await jsonBody(
      c,
      z.object({
        mdFinalRemarks: z.string().default(""),
        mdFinalGrade: z.enum(["NA", ...ACR_GRADES]).default("NA"),
        submit: z.boolean().default(false),
      })
    );

    const [report] = await db
      .select()
      .from(acrReports)
      .where(eq(acrReports.id, id))
      .limit(1);
    if (!report) return c.json({ error: "ACR dossier not found" }, 404);
    if (report.isLocked || report.status === "COMPLETED") {
      return c.json({ error: "This ACR dossier is already finalized and locked." }, 400);
    }
    if (isOwnAcrReport(actor, report)) {
      return c.json(
        { error: "Staff members cannot evaluate or approve their own ACR dossier." },
        403
      );
    }

    if (!actor.isMd) {
      return c.json({ error: "Only the Managing Director or Admin can countersign & lock an ACR." }, 403);
    }
    if (report.status !== "MD_APPROVAL_PENDING" && !actor.isAdmin) {
      return c.json({ error: "MD approval can only be completed when status is MD_APPROVAL_PENDING." }, 400);
    }

    await db
      .update(acrReports)
      .set({
        mdFinalRemarks: body.mdFinalRemarks,
        mdFinalGrade: body.mdFinalGrade,
        ...(body.submit
          ? {
              status: "COMPLETED",
              mdApprovedAt: new Date(),
              mdApprovedByUserId: actor.user?.id ?? null,
              isLocked: true,
              payrollSynced: Boolean(report.recommendIncrement),
            }
          : {}),
      })
      .where(eq(acrReports.id, id));

    if (body.submit) {
      await db.insert(acrAuditLogs).values({
        reportId: id,
        actorUserId: actor.user?.id ?? null,
        actorStaffId: actor.hospitalStaff?.staffId ?? null,
        actorName: actor.displayName,
        actorRole: "MD",
        action: "MD_COUNTERSIGNED_AND_LOCKED",
        note: `Countersigned by ${actor.displayName} (Final Grade: ${body.mdFinalGrade}). ACR locked & archived.`,
      });

      const employeeUid = await resolveUserIdForStaff(report.staffSource, report.staffId);
      if (employeeUid) {
        await sendNotification({
          userId: employeeUid,
          title: `ACR Finalized (${report.acrNumber})`,
          message: `Your Annual Confidential Report has been countersigned and finalized (Grade: ${body.mdFinalGrade}).`,
          type: "success",
          link: "/acr",
        });
      }
    }

    return c.json(await fetchFullReportById(id, actor));
  })

  // Return dossier one step back for revision
  .post("/acr/reports/:id/return", async (c) => {
    const actor = await getAcrActor(c);
    const { id } = idParam.parse(c.req.param());
    const body = await jsonBody(
      c,
      z.object({
        reason: z.string().min(3, "Please provide a reason for returning the ACR."),
      })
    );

    const [report] = await db
      .select()
      .from(acrReports)
      .where(eq(acrReports.id, id))
      .limit(1);
    if (!report) return c.json({ error: "ACR dossier not found" }, 404);
    if (report.isLocked || report.status === "COMPLETED") {
      return c.json({ error: "Cannot return a completed & locked ACR dossier." }, 400);
    }
    if (isOwnAcrReport(actor, report)) {
      return c.json(
        { error: "Staff members cannot return or alter their own ACR workflow stage." },
        403
      );
    }

    let previousStatus: AcrWorkflowStatus | null = null;
    let allowed = false;
    let actorRoleLabel = "HR_ADMIN";
    const isClinical = report.workflowTrack === "CLINICAL";

    if (report.status === "DEPT_REVIEW_PENDING") {
      previousStatus = "SELF_APPRAISAL_PENDING";
      allowed = isAssignedReportingOfficer(actor, report);
      actorRoleLabel = "DEPT_INCHARGE";
    } else if (report.status === "NURSING_SUPER_REVIEW_PENDING") {
      previousStatus = "DEPT_REVIEW_PENDING";
      allowed = actor.isNursingSuper || actor.isHr;
      actorRoleLabel = "NURSING_SUPER";
    } else if (report.status === "HR_AGM_GM_REVIEW_PENDING") {
      previousStatus = isClinical ? "NURSING_SUPER_REVIEW_PENDING" : "DEPT_REVIEW_PENDING";
      allowed = actor.isHr || actor.isAgm || actor.isGm || actor.isAdmin;
      actorRoleLabel = actor.isGm ? "GM" : actor.isAgm ? "AGM" : "HR_ADMIN";
    } else if (report.status === "MS_REVIEW_PENDING") {
      previousStatus = "HR_AGM_GM_REVIEW_PENDING";
      allowed = actor.isMs || actor.isAdmin;
      actorRoleLabel = "MS";
    } else if (report.status === "MD_APPROVAL_PENDING") {
      previousStatus = "MS_REVIEW_PENDING";
      allowed = actor.isMd || actor.isAdmin;
      actorRoleLabel = "MD";
    }

    if (!previousStatus) {
      return c.json({ error: "Cannot return dossier from its current stage." }, 400);
    }
    if (!allowed) {
      return c.json({ error: "Forbidden" }, 403);
    }

    await db
      .update(acrReports)
      .set({
        status: previousStatus,
        ...(report.status === "HR_AGM_GM_REVIEW_PENDING"
          ? { hrReviewedAt: null, agmReviewedAt: null, gmReviewedAt: null }
          : {}),
      })
      .where(eq(acrReports.id, id));

    await db.insert(acrAuditLogs).values({
      reportId: id,
      actorUserId: actor.user?.id ?? null,
      actorStaffId: actor.hospitalStaff?.staffId ?? null,
      actorName: actor.displayName,
      actorRole: actorRoleLabel,
      action: "RETURNED_FOR_CORRECTION",
      note: `Returned from ${report.status} to ${previousStatus}: ${body.reason.trim()}`,
    });

    return c.json(await fetchFullReportById(id, actor));
  })

  // Allow HR / Admin to skip the current active stage forward by one step
  .post("/acr/reports/:id/skip-stage", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr) {
      return c.json({ error: "Only HR or Admin can skip an ACR workflow stage." }, 403);
    }
    const { id } = idParam.parse(c.req.param());
    const body = await jsonBody(
      c,
      z.object({
        reason: z
          .string()
          .min(3, "Please provide a reason for skipping this stage."),
      })
    );

    const [report] = await db
      .select()
      .from(acrReports)
      .where(eq(acrReports.id, id))
      .limit(1);
    if (!report) return c.json({ error: "ACR dossier not found" }, 404);
    if (isOwnAcrReport(actor, report)) {
      return c.json(
        { error: "Staff members cannot skip workflow stages on their own ACR dossier." },
        403
      );
    }
    if (report.isLocked || report.status === "COMPLETED") {
      return c.json({ error: "This ACR dossier is already finalized and locked." }, 400);
    }
    if (report.status === "DRAFT") {
      return c.json(
        { error: "Use Release to move a DRAFT dossier to Self-Appraisal." },
        400
      );
    }

    const nextStage = getNextAcrStage(
      report.status as AcrWorkflowStatus,
      (report.workflowTrack as AcrWorkflowTrack) || "GENERAL"
    );
    if (!nextStage) {
      return c.json({ error: "Cannot skip from the current workflow stage." }, 400);
    }

    const isCompleting = nextStage === "COMPLETED";
    await db
      .update(acrReports)
      .set({
        status: nextStage,
        ...(isCompleting
          ? {
              isLocked: true,
              mdApprovedAt: new Date(),
              mdApprovedByUserId: actor.user?.id ?? null,
              payrollSynced: Boolean(report.recommendIncrement),
            }
          : {}),
      })
      .where(eq(acrReports.id, id));

    await db.insert(acrAuditLogs).values({
      reportId: id,
      actorUserId: actor.user?.id ?? null,
      actorStaffId: actor.hospitalStaff?.staffId ?? null,
      actorName: actor.displayName,
      actorRole: "HR_ADMIN",
      action: "SKIPPED_WORKFLOW_STAGE",
      note: `Skipped stage ${report.status} → ${nextStage}: ${body.reason.trim()}`,
    });

    // Notify next actor if applicable
    let notifyUserId: string | null = null;
    if (nextStage === "DEPT_REVIEW_PENDING") {
      notifyUserId =
        report.reportingUserId ||
        (await resolveUserIdForStaff(report.staffSource, report.reportingStaffId));
    } else if (nextStage === "NURSING_SUPER_REVIEW_PENDING") {
      notifyUserId = report.nursingSuperUserId;
    } else if (nextStage === "HR_AGM_GM_REVIEW_PENDING") {
      notifyUserId = report.reviewingUserId || report.agmUserId;
    } else if (nextStage === "MS_REVIEW_PENDING") {
      notifyUserId = report.msUserId;
    } else if (nextStage === "MD_APPROVAL_PENDING") {
      notifyUserId = report.acceptingUserId;
    }

    if (notifyUserId) {
      await sendNotification({
        userId: notifyUserId,
        title: `ACR Routed to You (${report.acrNumber})`,
        message: `${report.employeeName}'s ACR moved to ${nextStage.replaceAll("_", " ")} (prior stage skipped by HR).`,
        type: "info",
        link: "/acr",
      });
    }

    return c.json(await fetchFullReportById(id, actor));
  })

  // Send Nudge / Reminder Notification
  .post("/acr/reports/:id/nudge", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr && !actor.isAgm && !actor.isGm && !actor.isMs && !actor.isMd) {
      return c.json({ error: "Only HR, AGM, GM, MS, or MD can send ACR workflow reminders." }, 403);
    }
    const { id } = idParam.parse(c.req.param());
    const [report] = await db
      .select()
      .from(acrReports)
      .where(eq(acrReports.id, id))
      .limit(1);
    if (!report) return c.json({ error: "ACR dossier not found" }, 404);
    if (report.status === "COMPLETED") {
      return c.json({ error: "ACR is already completed." }, 400);
    }

    let targetName = report.employeeName;
    let targetUserId: string | null = null;
    if (report.status === "SELF_APPRAISAL_PENDING" || report.status === "DRAFT") {
      targetName = report.employeeName;
      targetUserId = await resolveUserIdForStaff(report.staffSource, report.staffId);
    } else if (report.status === "DEPT_REVIEW_PENDING") {
      targetName = report.reportingOfficerName;
      targetUserId =
        report.reportingUserId ||
        (await resolveUserIdForStaff(report.staffSource, report.reportingStaffId));
    } else if (report.status === "NURSING_SUPER_REVIEW_PENDING") {
      targetName = report.nursingSuperOfficerName || "Nursing Supervisor";
      targetUserId = report.nursingSuperUserId;
    } else if (report.status === "HR_AGM_GM_REVIEW_PENDING") {
      const pendingParts: string[] = [];
      if (!report.hrReviewedAt) pendingParts.push("HR");
      if (!report.agmReviewedAt) pendingParts.push(report.agmOfficerName || "AGM");
      if (!report.gmReviewedAt) pendingParts.push(report.reviewingOfficerName || "GM");
      targetName = pendingParts.join(", ") || "HR / AGM / GM";
      targetUserId = !report.gmReviewedAt
        ? report.reviewingUserId
        : !report.agmReviewedAt
          ? report.agmUserId
          : null;
    } else if (report.status === "MS_REVIEW_PENDING") {
      targetName = report.msOfficerName;
      targetUserId = report.msUserId;
    } else if (report.status === "MD_APPROVAL_PENDING") {
      targetName = report.acceptingOfficerName;
      targetUserId = report.acceptingUserId;
    }

    if (targetUserId) {
      await sendNotification({
        userId: targetUserId,
        title: `ACR Action Reminder (${report.acrNumber})`,
        message: `Reminder from ${actor.displayName}: ${report.employeeName}'s ACR is awaiting your action at stage ${report.status.replaceAll("_", " ")}.`,
        type: "warning",
        link: "/acr",
      });
    }

    await db.insert(acrAuditLogs).values({
      reportId: id,
      actorUserId: actor.user?.id ?? null,
      actorStaffId: actor.hospitalStaff?.staffId ?? null,
      actorName: actor.displayName,
      actorRole: actor.isHr ? "HR_ADMIN" : actor.isGm ? "GM" : "MD",
      action: "SENT_WORKFLOW_REMINDER",
      note: `ERP notification reminder sent to ${targetName}.${targetUserId ? "" : " (No linked login user; logged for HR follow-up)"}`,
    });

    return c.json({
      notified: Boolean(targetUserId),
      targetName,
      report: await fetchFullReportById(id, actor),
    });
  })

  // Sync single report biometric & CBT
  .post("/acr/reports/:id/sync-biometric", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr && !actor.isGm) {
      return c.json({ error: "Only HR, Admin, or GM can sync biometric stats." }, 403);
    }
    const { id } = idParam.parse(c.req.param());
    const [report] = await db
      .select()
      .from(acrReports)
      .where(eq(acrReports.id, id))
      .limit(1);
    if (!report) return c.json({ error: "ACR dossier not found" }, 404);

    const [cycle] = await db
      .select()
      .from(acrCycles)
      .where(eq(acrCycles.id, report.cycleId))
      .limit(1);
    if (!cycle) return c.json({ error: "Cycle not found" }, 404);

    const bio = await computeBiometricAndCbtForStaff({
      staffSource: report.staffSource,
      staffId: report.staffId,
      startDate: String(cycle.startDate).slice(0, 10),
      endDate: String(cycle.endDate).slice(0, 10),
    });

    await db
      .update(acrReports)
      .set({
        totalWorkingDays: bio.totalWorkingDays,
        daysPresent: bio.daysPresent,
        unapprovedAbsences: bio.unapprovedAbsences,
        lateMarksCount: bio.lateMarksCount,
        approvedLeaveDays: String(bio.approvedLeaveDays),
        cbtAvgScore: bio.cbtAvgScore !== null ? String(bio.cbtAvgScore) : null,
        biometricSyncedAt: new Date(),
      })
      .where(eq(acrReports.id, id));

    await db.insert(acrAuditLogs).values({
      reportId: id,
      actorUserId: actor.user?.id ?? null,
      actorStaffId: actor.hospitalStaff?.staffId ?? null,
      actorName: actor.displayName,
      actorRole: actor.isHr ? "HR_ADMIN" : "GM",
      action: "SYNCED_BIOMETRIC_DATA",
      note: `Synced biometric discipline: ${bio.daysPresent}/${bio.totalWorkingDays} days present, ${bio.unapprovedAbsences} unapproved absences, ${bio.lateMarksCount} late marks.`,
    });

    return c.json(await fetchFullReportById(id, actor));
  })

  // Update Reporting Officer or Staff Category (HR/Admin)
  .patch("/acr/reports/:id/officers", async (c) => {
    const actor = await getAcrActor(c);
    if (!actor.isHr) {
      return c.json({ error: "Only HR or Admin can reassign officers or KPI category." }, 403);
    }
    const { id } = idParam.parse(c.req.param());
    const body = await jsonBody(
      c,
      z.object({
        reportingStaffId: z.number().int().nullable().optional(),
        reportingOfficerName: z.string().min(2).optional(),
        reportingTitle: z.string().optional(),
        staffCategory: z.enum(ACR_CATEGORIES).optional(),
        workflowTrack: z.enum(ACR_WORKFLOW_TRACKS).optional(),
      })
    );

    const [report] = await db
      .select()
      .from(acrReports)
      .where(eq(acrReports.id, id))
      .limit(1);
    if (!report) return c.json({ error: "ACR dossier not found" }, 404);
    if (isOwnAcrReport(actor, report)) {
      return c.json(
        { error: "Staff members cannot reassign officers on their own ACR dossier." },
        403
      );
    }
    if (report.isLocked) {
      return c.json({ error: "Cannot modify a locked ACR dossier." }, 400);
    }

    const reportingUserId =
      body.reportingStaffId !== undefined
        ? await resolveUserIdForStaff(report.staffSource, body.reportingStaffId)
        : report.reportingUserId;

    await db
      .update(acrReports)
      .set({
        ...(body.reportingStaffId !== undefined
          ? { reportingStaffId: body.reportingStaffId, reportingUserId }
          : {}),
        ...(body.reportingOfficerName !== undefined
          ? { reportingOfficerName: body.reportingOfficerName.trim() }
          : {}),
        ...(body.reportingTitle !== undefined
          ? { reportingTitle: body.reportingTitle.trim() }
          : {}),
        ...(body.staffCategory !== undefined && body.staffCategory !== report.staffCategory
          ? { staffCategory: body.staffCategory }
          : {}),
        ...(body.workflowTrack !== undefined
          ? { workflowTrack: body.workflowTrack }
          : {}),
      })
      .where(eq(acrReports.id, id));

    // If staff category changed and no reporting scores submitted yet, replace criteria rows
    if (body.staffCategory && body.staffCategory !== report.staffCategory) {
      const catCriteria = await db
        .select()
        .from(acrCriteria)
        .where(and(eq(acrCriteria.active, true), eq(acrCriteria.staffCategory, body.staffCategory)))
        .orderBy(asc(acrCriteria.displayOrder), asc(acrCriteria.id));

      await db.delete(acrReportScores).where(eq(acrReportScores.reportId, id));
      if (catCriteria.length > 0) {
        await db.insert(acrReportScores).values(
          catCriteria.map((cItem) => ({
            reportId: id,
            criterionId: cItem.id,
            criterionCode: cItem.code,
            criterionSection: cItem.section,
            criterionTitle: cItem.title,
            criterionDescription: cItem.description,
            weightage: cItem.weightage,
          }))
        );
      }
    }

    await db.insert(acrAuditLogs).values({
      reportId: id,
      actorUserId: actor.user?.id ?? null,
      actorStaffId: actor.hospitalStaff?.staffId ?? null,
      actorName: actor.displayName,
      actorRole: "HR_ADMIN",
      action: "UPDATED_OFFICER_MAPPING",
      note: `Updated reporting chain / category (${body.reportingOfficerName || report.reportingOfficerName}, ${body.staffCategory || report.staffCategory}).`,
    });

    return c.json(await fetchFullReportById(id, actor));
  })

  .get("/acr/reports/:id/audit-logs", async (c) => {
    const actor = await getAcrActor(c);
    const { id } = idParam.parse(c.req.param());
    const [report] = await db
      .select()
      .from(acrReports)
      .where(eq(acrReports.id, id))
      .limit(1);
    if (!report) return c.json({ error: "ACR dossier not found" }, 404);

    const canAccess =
      actor.isHr ||
      actor.isAdmin ||
      actor.isAgm ||
      actor.isGm ||
      actor.isMs ||
      actor.isMd ||
      (actor.isNursingSuper && report.workflowTrack === "CLINICAL") ||
      (actor.isExecutive && report.workflowTrack === "GENERAL") ||
      isOwnAcrReport(actor, report) ||
      isAssignedReportingOfficer(actor, report);
    if (!canAccess) {
      return c.json({ error: "Forbidden" }, 403);
    }

    const logs = await db
      .select()
      .from(acrAuditLogs)
      .where(eq(acrAuditLogs.reportId, id))
      .orderBy(asc(acrAuditLogs.id));
    return c.json(logs);
  });
