export const ACR_ENTITIES = [
  "ACME Fertility & HealthCare Centre",
  "Acme College of Nursing",
] as const;

export type AcrEntity = (typeof ACR_ENTITIES)[number];

export const ACR_WORKFLOW_TRACKS = ["CLINICAL", "GENERAL"] as const;

export type AcrWorkflowTrack = (typeof ACR_WORKFLOW_TRACKS)[number];

export const ACR_WORKFLOW_STAGES = [
  "DRAFT",
  "SELF_APPRAISAL_PENDING",
  "DEPT_REVIEW_PENDING",
  "NURSING_SUPER_REVIEW_PENDING",
  "HR_AGM_GM_REVIEW_PENDING",
  "MS_REVIEW_PENDING",
  "MD_APPROVAL_PENDING",
  "COMPLETED",
] as const;

export type AcrWorkflowStatus = (typeof ACR_WORKFLOW_STAGES)[number];

export const ACR_GRADES = [
  "OUTSTANDING",
  "VERY_GOOD",
  "GOOD",
  "SATISFACTORY",
  "NEEDS_IMPROVEMENT",
] as const;

export type AcrGrade = (typeof ACR_GRADES)[number];

export const ACR_CATEGORIES = [
  "NURSING",
  "PURCHASE_STORE",
  "SUPPORT_FLEET_MAINTENANCE",
  "PARAMEDICAL_LAB",
  "TEACHING_FACULTY",
  "MEDICAL_OFFICERS",
  "ADMIN_FRONT_OFFICE",
] as const;

export type AcrStaffCategory = (typeof ACR_CATEGORIES)[number];

export const ACR_INTEGRITY_OPTIONS = [
  "Beyond Doubt",
  "Satisfactory",
  "Under Observation",
] as const;

export type AcrIntegrity = (typeof ACR_INTEGRITY_OPTIONS)[number];

export type AcrActorRole =
  | "HR_ADMIN"
  | "EMPLOYEE"
  | "DEPT_INCHARGE"
  | "NURSING_SUPER"
  | "AGM"
  | "GM"
  | "MS"
  | "MD";

/**
 * Identify whether a staff member is clinical strictly from the department master
 * (`departments.isClinical === true`).
 */
export function inferWorkflowTrack(params: {
  isClinicalDept?: boolean | null;
}): AcrWorkflowTrack {
  return params.isClinicalDept === true ? "CLINICAL" : "GENERAL";
}

export interface AcrHrKpiItem {
  code: string;
  section: string;
  title: string;
  description: string;
  weightage: number;
  score: number | null;
  comment: string;
}

export const DEFAULT_HR_ACR_KPIS: AcrHrKpiItem[] = [
  {
    code: "hr1",
    section: "Attendance & Punctuality",
    title: "Biometric Attendance & Shift Punctuality",
    description: "Regularity in biometric check-ins/check-outs and minimal late marks.",
    weightage: 40,
    score: null,
    comment: "",
  },
  {
    code: "hr2",
    section: "Leave & Roster Discipline",
    title: "Leave Planning & Zero Unapproved Absences",
    description: "Prior leave approvals and adherence to departmental duty rosters.",
    weightage: 30,
    score: null,
    comment: "",
  },
  {
    code: "hr3",
    section: "Policy & Statutory Compliance",
    title: "HR Policy, NABH Training & Disciplinary Record",
    description: "Mandatory training completion, statutory records, and workplace conduct.",
    weightage: 30,
    score: null,
    comment: "",
  },
];

export function computeHrKpiWeightedScore(items: AcrHrKpiItem[]): number | null {
  const hasAnyScore = items.some(
    (item) => item.score !== null && item.score !== undefined && Number.isFinite(Number(item.score))
  );
  if (!hasAnyScore) return null;

  let total = 0;
  let totalWeight = 0;
  for (const item of items) {
    const w = Number(item.weightage) || 0;
    if (w <= 0) continue;
    const val =
      item.score !== null && item.score !== undefined && Number.isFinite(Number(item.score))
        ? Math.max(0, Math.min(10, Number(item.score)))
        : 0;
    total += (val / 10) * w;
    totalWeight += w;
  }
  if (totalWeight <= 0) return null;
  return Number(((total / totalWeight) * 100).toFixed(1));
}

export interface AcrScoreEntry {
  weightage: number;
  selfScore: number | string | null | undefined;
  reportingScore: number | string | null | undefined;
  nursingSuperScore?: number | string | null | undefined;
}

export function clampScore(val: unknown): number {
  const num = typeof val === "number" ? val : parseFloat(String(val ?? "0"));
  if (!Number.isFinite(num)) return 0;
  const clamped = Math.max(0, Math.min(10, num));
  return Number(clamped.toFixed(1));
}

/**
 * Compute weighted percentage (0-100, 1 decimal place) across all criteria.
 * Matches the Google Site specification:
 * sum((score / 10) * weightage) / sum(weightage) * 100
 */
export function computeWeightedScore(
  scores: AcrScoreEntry[],
  scoreType: "self" | "reporting" | "nursingSuper" = "reporting"
): number {
  let total = 0;
  let totalWeight = 0;

  for (const item of scores) {
    const weight = Number(item.weightage) || 0;
    if (weight <= 0) continue;

    const rawSelf =
      item.selfScore !== null && item.selfScore !== undefined && item.selfScore !== ""
        ? Number(item.selfScore)
        : 0;
    const rawReporting =
      item.reportingScore !== null &&
      item.reportingScore !== undefined &&
      item.reportingScore !== ""
        ? Number(item.reportingScore)
        : null;
    const rawNursingSuper =
      item.nursingSuperScore !== null &&
      item.nursingSuperScore !== undefined &&
      item.nursingSuperScore !== ""
        ? Number(item.nursingSuperScore)
        : 0;

    const val =
      scoreType === "self"
        ? Number.isFinite(rawSelf)
          ? rawSelf
          : 0
        : scoreType === "nursingSuper"
          ? Number.isFinite(rawNursingSuper)
            ? rawNursingSuper
            : 0
          : rawReporting !== null && Number.isFinite(rawReporting)
            ? rawReporting
            : Number.isFinite(rawSelf)
              ? rawSelf
              : 0;

    const clamped = Math.max(0, Math.min(10, val));
    total += (clamped / 10) * weight;
    totalWeight += weight;
  }

  if (totalWeight <= 0) return 0;
  return Number(((total / totalWeight) * 100).toFixed(1));
}

export interface AcrScoreBlendWeights {
  deptWeightPct: number;
  nursingSuperWeightPct: number;
  hrWeightPct: number;
}

export const DEFAULT_ACR_SCORE_BLEND_WEIGHTS: AcrScoreBlendWeights = {
  deptWeightPct: 40,
  nursingSuperWeightPct: 40,
  hrWeightPct: 20,
};

/**
 * Computes the organization-level weighted composite score across
 * Dept. In-Charge, Nursing Supervisor (for clinical staff), and HR KPIs.
 * Normalizes weights across whichever stages have been scored so far.
 */
export function computeCompositeAcrScore(
  params: {
    workflowTrack: string;
    reportingWeightedScore: number | string | null | undefined;
    nursingSuperScore: number | string | null | undefined;
    hrWeightedScore: number | string | null | undefined;
  },
  weights: AcrScoreBlendWeights = DEFAULT_ACR_SCORE_BLEND_WEIGHTS
): number {
  const parts: Array<{ score: number; weight: number }> = [];

  const rep =
    params.reportingWeightedScore !== null &&
    params.reportingWeightedScore !== undefined &&
    params.reportingWeightedScore !== ""
      ? Number(params.reportingWeightedScore)
      : null;
  if (rep !== null && Number.isFinite(rep) && weights.deptWeightPct > 0) {
    parts.push({ score: rep, weight: weights.deptWeightPct });
  }

  if (params.workflowTrack === "CLINICAL") {
    const ns =
      params.nursingSuperScore !== null &&
      params.nursingSuperScore !== undefined &&
      params.nursingSuperScore !== ""
        ? Number(params.nursingSuperScore)
        : null;
    if (ns !== null && Number.isFinite(ns) && weights.nursingSuperWeightPct > 0) {
      parts.push({ score: ns, weight: weights.nursingSuperWeightPct });
    }
  }

  const hr =
    params.hrWeightedScore !== null &&
    params.hrWeightedScore !== undefined &&
    params.hrWeightedScore !== ""
      ? Number(params.hrWeightedScore)
      : null;
  if (hr !== null && Number.isFinite(hr) && weights.hrWeightPct > 0) {
    parts.push({ score: hr, weight: weights.hrWeightPct });
  }

  const totalW = parts.reduce((acc, p) => acc + p.weight, 0);
  if (totalW <= 0) return 0;
  const weightedSum = parts.reduce((acc, p) => acc + p.score * p.weight, 0);
  return Number((weightedSum / totalW).toFixed(1));
}

export function getGradeFromScore(score: number): AcrGrade {
  if (score >= 90) return "OUTSTANDING";
  if (score >= 75) return "VERY_GOOD";
  if (score >= 60) return "GOOD";
  if (score >= 50) return "SATISFACTORY";
  return "NEEDS_IMPROVEMENT";
}

export function inferStaffCategory(params: {
  entity: string;
  departmentName?: string | null;
  designation?: string | null;
  role?: string | null;
  facultyType?: string | null;
}): AcrStaffCategory {
  const entity = (params.entity || "").toLowerCase();
  const dept = (params.departmentName || "").toLowerCase();
  const desig = (params.designation || "").toLowerCase();
  const role = (params.role || "").toLowerCase();
  const facultyType = (params.facultyType || "").toLowerCase();
  const combined = `${dept} ${desig} ${role}`;

  if (entity.includes("college") || entity.includes("acon")) {
    if (
      facultyType === "teaching" ||
      /professor|tutor|lecturer|principal|clinical instructor|academic|faculty/i.test(
        combined
      )
    ) {
      return "TEACHING_FACULTY";
    }
    if (/mts|driver|security|housekeeping|maintenance|peon|gardener|fleet/i.test(combined)) {
      return "SUPPORT_FLEET_MAINTENANCE";
    }
    return "ADMIN_FRONT_OFFICE";
  }

  if (
    /nurse|nursing|ward|icu|nicu|hdu|ot\b|operation theatre|matron|sister|anm|gnm/i.test(
      combined
    )
  ) {
    // Distinguish OT technician from OT nurse
    if (/technician|tech\b/i.test(combined) && !/nurse/i.test(combined)) {
      return "PARAMEDICAL_LAB";
    }
    return "NURSING";
  }

  if (/purchase|store|inventory|procurement/i.test(combined)) {
    return "PURCHASE_STORE";
  }

  if (
    /lab|pathology|andrology|embryology|pharmacy|pharmacist|dispensary|radiology|x-ray|ultrasound|technician|paramedical|phlebotomist|optometrist|physiotherap/i.test(
      combined
    )
  ) {
    return "PARAMEDICAL_LAB";
  }

  if (
    /mts|fleet|driver|maintenance|housekeeping|cleaning|sweeper|security|guard|electrician|plumber|facility|attendant|ward boy|ayah/i.test(
      combined
    )
  ) {
    return "SUPPORT_FLEET_MAINTENANCE";
  }

  if (
    /doctor|rmo|medical officer|consultant|physician|surgeon|gynaec|obg|registrar|resident|anesthet|anaesthet/i.test(
      combined
    )
  ) {
    return "MEDICAL_OFFICERS";
  }

  if (
    /front\s*office|front-desk|front\s*desk|billing|cashier|accounts|hr\b|human resource|tpa|reception|coordinator|admin|manager|clerk/i.test(
      combined
    )
  ) {
    return "ADMIN_FRONT_OFFICE";
  }

  return "ADMIN_FRONT_OFFICE";
}

export interface BiometricComputationInput {
  attendanceRows: Array<{
    date: string;
    status: string;
    checkIn?: string | null;
    notes?: string | null;
  }>;
  rosterRows?: Array<{
    date: string;
    startTime?: string | null;
    isOffDay?: boolean;
  }>;
  approvedLeaveRows: Array<{
    startDate: string;
    endDate: string;
    isHalfDay?: boolean;
  }>;
  periodStart: string;
  periodEnd: string;
}

export interface BiometricStats {
  totalWorkingDays: number;
  daysPresent: number;
  unapprovedAbsences: number;
  lateMarksCount: number;
  approvedLeaveDays: number;
}

function parseMinutes(hhmm: string | null | undefined): number | null {
  if (!hhmm) return null;
  const match = String(hhmm).trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

function isDateWithinLeave(
  dateStr: string,
  leaves: Array<{ startDate: string; endDate: string }>
): boolean {
  return leaves.some((l) => dateStr >= l.startDate && dateStr <= l.endDate);
}

/**
 * Pure computation of biometric attendance, late marks, approved leave days,
 * and unapproved absences within [periodStart, min(periodEnd, today)].
 */
export function computeBiometricDisciplineStats(
  input: BiometricComputationInput
): BiometricStats {
  const attendanceByDate = new Map<string, (typeof input.attendanceRows)[number]>();
  for (const row of input.attendanceRows) {
    if (row.date >= input.periodStart && row.date <= input.periodEnd) {
      attendanceByDate.set(row.date, row);
    }
  }

  const rosterByDate = new Map<
    string,
    { date: string; startTime?: string | null; isOffDay?: boolean }
  >();
  for (const row of input.rosterRows ?? []) {
    if (row.date >= input.periodStart && row.date <= input.periodEnd) {
      rosterByDate.set(row.date, row);
    }
  }

  let daysPresent = 0;
  let unapprovedAbsences = 0;
  let lateMarksCount = 0;
  let workingDaysFromAttendance = 0;

  for (const [dateStr, att] of attendanceByDate.entries()) {
    const statusLower = (att.status || "").trim().toLowerCase();
    const roster = rosterByDate.get(dateStr);

    if (statusLower === "off duty" || roster?.isOffDay) {
      continue;
    }

    workingDaysFromAttendance += 1;

    if (
      statusLower === "present" ||
      statusLower === "late" ||
      statusLower === "on field duty"
    ) {
      daysPresent += 1;
    } else if (statusLower === "half day") {
      daysPresent += 1;
    } else if (statusLower === "absent") {
      if (!isDateWithinLeave(dateStr, input.approvedLeaveRows)) {
        unapprovedAbsences += 1;
      }
    }

    // Detect late mark from status, notes, or checkIn vs rostered startTime (+15m grace)
    const isExplicitLate =
      statusLower === "late" || /late/i.test(att.notes || "");
    let isShiftLate = false;
    if (!isExplicitLate && roster?.startTime && att.checkIn) {
      const shiftStart = parseMinutes(roster.startTime);
      const checkInMins = parseMinutes(att.checkIn);
      if (shiftStart !== null && checkInMins !== null && checkInMins > shiftStart + 15) {
        isShiftLate = true;
      }
    }
    if (isExplicitLate || isShiftLate) {
      lateMarksCount += 1;
    }
  }

  // Also count rostered working days that had no attendance record and no approved leave
  let rosteredWorkingDays = 0;
  for (const [dateStr, roster] of rosterByDate.entries()) {
    if (roster.isOffDay) continue;
    rosteredWorkingDays += 1;
    if (!attendanceByDate.has(dateStr)) {
      if (!isDateWithinLeave(dateStr, input.approvedLeaveRows)) {
        unapprovedAbsences += 1;
      }
    }
  }

  // Approved leave days calculation
  let approvedLeaveDays = 0;
  for (const leave of input.approvedLeaveRows) {
    const start = leave.startDate < input.periodStart ? input.periodStart : leave.startDate;
    const end = leave.endDate > input.periodEnd ? input.periodEnd : leave.endDate;
    if (end < start) continue;
    if (leave.isHalfDay) {
      approvedLeaveDays += 0.5;
    } else {
      const s = new Date(`${start}T00:00:00Z`).getTime();
      const e = new Date(`${end}T00:00:00Z`).getTime();
      const diffDays = Math.floor((e - s) / 86400000) + 1;
      approvedLeaveDays += Math.max(0, diffDays);
    }
  }

  const totalWorkingDays = Math.max(
    rosteredWorkingDays,
    workingDaysFromAttendance
  );

  return {
    totalWorkingDays,
    daysPresent,
    unapprovedAbsences,
    lateMarksCount,
    approvedLeaveDays: Number(approvedLeaveDays.toFixed(1)),
  };
}

export function canTransitionAcrStage(
  fromStatus: AcrWorkflowStatus,
  toStatus: AcrWorkflowStatus,
  workflowTrack: AcrWorkflowTrack = "GENERAL"
): boolean {
  if (workflowTrack === "CLINICAL") {
    const clinicalTransitions: Record<AcrWorkflowStatus, AcrWorkflowStatus[]> = {
      DRAFT: ["SELF_APPRAISAL_PENDING"],
      SELF_APPRAISAL_PENDING: ["DEPT_REVIEW_PENDING"],
      DEPT_REVIEW_PENDING: ["NURSING_SUPER_REVIEW_PENDING", "SELF_APPRAISAL_PENDING"],
      NURSING_SUPER_REVIEW_PENDING: ["HR_AGM_GM_REVIEW_PENDING", "DEPT_REVIEW_PENDING"],
      HR_AGM_GM_REVIEW_PENDING: ["MS_REVIEW_PENDING", "NURSING_SUPER_REVIEW_PENDING"],
      MS_REVIEW_PENDING: ["MD_APPROVAL_PENDING", "HR_AGM_GM_REVIEW_PENDING"],
      MD_APPROVAL_PENDING: ["COMPLETED", "MS_REVIEW_PENDING"],
      COMPLETED: [],
    };
    return (clinicalTransitions[fromStatus] || []).includes(toStatus);
  }

  const generalTransitions: Record<AcrWorkflowStatus, AcrWorkflowStatus[]> = {
    DRAFT: ["SELF_APPRAISAL_PENDING"],
    SELF_APPRAISAL_PENDING: ["DEPT_REVIEW_PENDING"],
    DEPT_REVIEW_PENDING: ["HR_AGM_GM_REVIEW_PENDING", "SELF_APPRAISAL_PENDING"],
    NURSING_SUPER_REVIEW_PENDING: [],
    HR_AGM_GM_REVIEW_PENDING: ["MS_REVIEW_PENDING", "DEPT_REVIEW_PENDING"],
    MS_REVIEW_PENDING: ["MD_APPROVAL_PENDING", "HR_AGM_GM_REVIEW_PENDING"],
    MD_APPROVAL_PENDING: ["COMPLETED", "MS_REVIEW_PENDING"],
    COMPLETED: [],
  };
  return (generalTransitions[fromStatus] || []).includes(toStatus);
}

/**
 * Returns the next forward stage when HR skips the current pending stage.
 * Returns null if the dossier is in DRAFT or already COMPLETED.
 */
export function getNextAcrStage(
  currentStatus: AcrWorkflowStatus,
  workflowTrack: AcrWorkflowTrack = "GENERAL"
): AcrWorkflowStatus | null {
  if (workflowTrack === "CLINICAL") {
    const nextMap: Partial<Record<AcrWorkflowStatus, AcrWorkflowStatus>> = {
      SELF_APPRAISAL_PENDING: "DEPT_REVIEW_PENDING",
      DEPT_REVIEW_PENDING: "NURSING_SUPER_REVIEW_PENDING",
      NURSING_SUPER_REVIEW_PENDING: "HR_AGM_GM_REVIEW_PENDING",
      HR_AGM_GM_REVIEW_PENDING: "MS_REVIEW_PENDING",
      MS_REVIEW_PENDING: "MD_APPROVAL_PENDING",
      MD_APPROVAL_PENDING: "COMPLETED",
    };
    return nextMap[currentStatus] ?? null;
  }

  const nextMap: Partial<Record<AcrWorkflowStatus, AcrWorkflowStatus>> = {
    SELF_APPRAISAL_PENDING: "DEPT_REVIEW_PENDING",
    DEPT_REVIEW_PENDING: "HR_AGM_GM_REVIEW_PENDING",
    HR_AGM_GM_REVIEW_PENDING: "MS_REVIEW_PENDING",
    MS_REVIEW_PENDING: "MD_APPROVAL_PENDING",
    MD_APPROVAL_PENDING: "COMPLETED",
  };
  return nextMap[currentStatus] ?? null;
}

/**
 * Redacts confidential integrity rating (and evaluator/executive remarks prior
 * to completion) when the viewer is only the appraisee viewing their own ACR.
 */
export function sanitizeAcrReportForViewer<
  T extends {
    status: string;
    integrity?: string | null;
    reportingRemarks?: string | null;
    reportingWeightedScore?: string | number | null;
    nursingSuperDecision?: string | null;
    nursingSuperScore?: string | number | null;
    nursingSuperRemarks?: string | null;
    hrRemarks?: string | null;
    hrKpiScores?: unknown;
    hrWeightedScore?: string | number | null;
    executiveRemarks?: string | null;
    agmRecommendedGrade?: string | null;
    agmRemarks?: string | null;
    gmAdjustedScore?: string | number | null;
    gmRecommendedGrade?: string | null;
    gmRemarks?: string | null;
    msAdjustedScore?: string | number | null;
    msClinicalEndorsement?: string | null;
    msRecommendedGrade?: string | null;
    msRemarks?: string | null;
    mdFinalGrade?: string | null;
    mdFinalRemarks?: string | null;
  },
>(report: T, options: { isOnlyAppraisee: boolean }): T {
  if (!options.isOnlyAppraisee) return report;

  const copy = { ...report };
  // Integrity is always confidential from the appraisee
  copy.integrity = null;

  // Before MD locks & completes the ACR, hide all higher-tier scores, grades, and remarks
  if (copy.status !== "COMPLETED") {
    copy.reportingRemarks = "";
    if ("reportingWeightedScore" in copy) copy.reportingWeightedScore = null;
    if ("nursingSuperDecision" in copy) copy.nursingSuperDecision = "NA";
    if ("nursingSuperScore" in copy) copy.nursingSuperScore = null;
    if ("nursingSuperRemarks" in copy) copy.nursingSuperRemarks = "";
    if ("hrRemarks" in copy) copy.hrRemarks = "";
    if ("hrWeightedScore" in copy) copy.hrWeightedScore = null;
    if (Array.isArray(copy.hrKpiScores)) {
      copy.hrKpiScores = copy.hrKpiScores.map((item: any) => ({
        ...item,
        score: null,
        comment: "",
      }));
    }
    if ("executiveRemarks" in copy) copy.executiveRemarks = "";
    if ("agmRecommendedGrade" in copy) copy.agmRecommendedGrade = "NA";
    if ("agmRemarks" in copy) copy.agmRemarks = "";
    if ("gmAdjustedScore" in copy) copy.gmAdjustedScore = null;
    if ("gmRecommendedGrade" in copy) copy.gmRecommendedGrade = "NA";
    copy.gmRemarks = "";
    if ("msAdjustedScore" in copy) copy.msAdjustedScore = null;
    if ("msClinicalEndorsement" in copy) copy.msClinicalEndorsement = "NA";
    if ("msRecommendedGrade" in copy) copy.msRecommendedGrade = "NA";
    if ("msRemarks" in copy) copy.msRemarks = "";
    if ("mdFinalGrade" in copy) copy.mdFinalGrade = "NA";
    copy.mdFinalRemarks = "";
  }
  return copy;
}
