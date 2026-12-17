export type AcrWorkflowTrack = "CLINICAL" | "GENERAL";

export type AcrWorkflowStatus =
  | "DRAFT"
  | "SELF_APPRAISAL_PENDING"
  | "DEPT_REVIEW_PENDING"
  | "NURSING_SUPER_REVIEW_PENDING"
  | "HR_AGM_GM_REVIEW_PENDING"
  | "MS_REVIEW_PENDING"
  | "MD_APPROVAL_PENDING"
  | "COMPLETED";

export type AcrActorRole =
  | "HR_ADMIN"
  | "EMPLOYEE"
  | "DEPT_INCHARGE"
  | "NURSING_SUPER"
  | "AGM"
  | "GM"
  | "MS"
  | "MD";

export type AcrGrade =
  | "OUTSTANDING"
  | "VERY_GOOD"
  | "GOOD"
  | "SATISFACTORY"
  | "NEEDS_IMPROVEMENT";

export type AcrStaffCategory =
  | "NURSING"
  | "PURCHASE_STORE"
  | "SUPPORT_FLEET_MAINTENANCE"
  | "PARAMEDICAL_LAB"
  | "TEACHING_FACULTY"
  | "MEDICAL_OFFICERS"
  | "ADMIN_FRONT_OFFICE";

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

export function computeHrKpiWeightedScoreClient(items: AcrHrKpiItem[]): number | null {
  const hasAny = items.some(
    (i) => i.score !== null && i.score !== undefined && Number.isFinite(Number(i.score))
  );
  if (!hasAny) return null;
  let total = 0;
  let totalWeight = 0;
  for (const i of items) {
    const w = Number(i.weightage) || 0;
    if (w <= 0) continue;
    const val =
      i.score !== null && i.score !== undefined && Number.isFinite(Number(i.score))
        ? Math.max(0, Math.min(10, Number(i.score)))
        : 0;
    total += (val / 10) * w;
    totalWeight += w;
  }
  if (totalWeight <= 0) return null;
  return Number(((total / totalWeight) * 100).toFixed(1));
}

export interface AcrScoreRow {
  id: number;
  reportId: number;
  criterionId: number | null;
  criterionCode: string;
  criterionSection: string;
  criterionTitle: string;
  criterionDescription: string;
  weightage: number;
  selfScore: string | number | null;
  reportingScore: string | number | null;
  nursingSuperScore?: string | number | null;
  evaluatorComment: string;
}

export interface AcrAuditLogRow {
  id: number;
  reportId: number;
  actorName: string;
  actorRole: string;
  action: string;
  note: string;
  createdAt: string;
}

export interface AcrReport {
  id: number;
  acrNumber: string;
  cycleId: number;
  entity: string;
  staffSource: "hospital" | "acon";
  staffId: number;
  employeeCode: string;
  employeeName: string;
  designation: string;
  departmentId: number | null;
  departmentName: string;
  staffCategory: AcrStaffCategory;
  workflowTrack: AcrWorkflowTrack;
  reportingStaffId: number | null;
  reportingUserId: string | null;
  reportingOfficerName: string;
  reportingTitle: string;
  nursingSuperStaffId: number | null;
  nursingSuperUserId: string | null;
  nursingSuperOfficerName: string;
  executiveStaffId: number | null;
  executiveUserId: string | null;
  executiveOfficerName: string;
  agmStaffId: number | null;
  agmUserId: string | null;
  agmOfficerName: string;
  reviewingStaffId: number | null;
  reviewingUserId: string | null;
  reviewingOfficerName: string;
  msStaffId: number | null;
  msUserId: string | null;
  msOfficerName: string;
  acceptingStaffId: number | null;
  acceptingUserId: string | null;
  acceptingOfficerName: string;
  status: AcrWorkflowStatus;
  totalWorkingDays: number;
  daysPresent: number;
  unapprovedAbsences: number;
  lateMarksCount: number;
  approvedLeaveDays: string | number;
  cbtAvgScore: string | number | null;
  biometricSyncedAt: string | null;
  keyAchievements: string;
  nabhTrainingAttended: string;
  challengesFaced: string;
  selfSubmittedAt: string | null;
  selfWeightedScore: string | number;
  reportingWeightedScore: string | number;
  reportingRemarks: string;
  integrity: string | null;
  reportingSubmittedAt: string | null;
  nursingSuperRemarks: string;
  nursingSuperDecision: string;
  nursingSuperScore: string | number | null;
  nursingSuperReviewedAt: string | null;
  hrRemarks: string;
  hrBiometricVerified: boolean;
  hrKpiScores?: AcrHrKpiItem[];
  hrWeightedScore?: string | number | null;
  hrReviewedAt: string | null;
  executiveRemarks: string;
  executiveRecommendedGrade: AcrGrade | "NA";
  executiveReviewedAt: string | null;
  agmRemarks: string;
  agmRecommendedGrade: AcrGrade | "NA";
  agmReviewedAt: string | null;
  gmRemarks: string;
  gmAdjustedScore: string | number | null;
  gmRecommendedGrade: AcrGrade | "NA";
  recommendIncrement: boolean;
  recommendPromotion: boolean;
  gmReviewedAt: string | null;
  msRemarks: string;
  msAdjustedScore: string | number | null;
  msClinicalEndorsement: string;
  msRecommendedGrade: AcrGrade | "NA";
  msReviewedAt: string | null;
  mdFinalRemarks: string;
  mdFinalGrade: AcrGrade | "NA";
  mdApprovedAt: string | null;
  isLocked: boolean;
  payrollSynced: boolean;
  scores: AcrScoreRow[];
  auditLogs: AcrAuditLogRow[];
}

export interface AcrCriterion {
  id: number;
  code: string;
  staffCategory: AcrStaffCategory;
  departmentId: number | null;
  departmentName: string | null;
  staffSource: "hospital" | "acon" | null;
  section: string;
  title: string;
  description: string;
  weightage: number;
  displayOrder: number;
  active: boolean;
}

export interface AcrExemptionRow {
  id: number;
  staffSource: "hospital" | "acon";
  staffId: number;
  employeeCode: string;
  employeeName: string;
  designation: string;
  departmentName: string;
  entity: string;
  reason: string;
  active: boolean;
  exemptedByName: string;
  createdAt: string;
}

export interface AcrCycle {
  id: number;
  code: string;
  title: string;
  entity: string;
  startDate: string;
  endDate: string;
  selfAppraisalDeadline: string | null;
  deptReviewDeadline: string | null;
  gmReviewDeadline: string | null;
  mdApprovalDeadline: string | null;
  status: "draft" | "active" | "closed";
  description: string | null;
}

export interface AcrMeResponse {
  userId: string | null;
  displayName: string;
  staffId: number | null;
  staffSource: "hospital" | "acon" | null;
  isAdmin: boolean;
  isHr: boolean;
  isNursingSuper: boolean;
  isExecutive: boolean;
  isAgm: boolean;
  isGm: boolean;
  isMs: boolean;
  isMd: boolean;
  isDeptIncharge: boolean;
  availableRoles: AcrActorRole[];
  pendingCounts: {
    selfAppraisal: number;
    deptReview: number;
    nursingSuperReview: number;
    hrReview: number;
    executiveReview: number;
    agmReview: number;
    gmReview: number;
    msReview: number;
    mdApproval: number;
  };
}

export const WORKFLOW_STAGES: Array<{
  id: AcrWorkflowStatus;
  label: string;
  short: string;
  subtitle: string;
  role: AcrActorRole | "LOCKED";
  trackTag?: "ALL" | "CLIN" | "NON-CLIN";
}> = [
  { id: "DRAFT", label: "Draft", short: "Draft", subtitle: "HR Setup", role: "HR_ADMIN", trackTag: "ALL" },
  {
    id: "SELF_APPRAISAL_PENDING",
    label: "Self-Appraisal",
    short: "Staff",
    subtitle: "Staff Input",
    role: "EMPLOYEE",
    trackTag: "ALL",
  },
  {
    id: "DEPT_REVIEW_PENDING",
    label: "Dept. In-Charge",
    short: "Dept. In-Charge",
    subtitle: "Level 1 Review",
    role: "DEPT_INCHARGE",
    trackTag: "ALL",
  },
  {
    id: "NURSING_SUPER_REVIEW_PENDING",
    label: "Nursing Supervisors",
    short: "Nursing Super",
    subtitle: "Clinical Audit",
    role: "NURSING_SUPER",
    trackTag: "CLIN",
  },
  {
    id: "HR_AGM_GM_REVIEW_PENDING",
    label: "HR / AGM / GM (Parallel)",
    short: "HR • AGM • GM",
    subtitle: "Parallel Review",
    role: "GM",
    trackTag: "ALL",
  },
  {
    id: "MS_REVIEW_PENDING",
    label: "MS / COO Review",
    short: "MS / COO",
    subtitle: "MS / COO",
    role: "MS",
    trackTag: "ALL",
  },
  {
    id: "MD_APPROVAL_PENDING",
    label: "MD Sign-Off",
    short: "MD",
    subtitle: "Managing Dir.",
    role: "MD",
    trackTag: "ALL",
  },
  {
    id: "COMPLETED",
    label: "Completed & Locked",
    short: "Locked",
    subtitle: "Payroll Synced",
    role: "LOCKED",
    trackTag: "ALL",
  },
];

export const ROLE_META: Record<
  AcrActorRole,
  { title: string; subtitle: string; badge: string }
> = {
  HR_ADMIN: {
    title: "HR Admin",
    subtitle: "HR & Compliance",
    badge: "HR Tracking & Audit",
  },
  EMPLOYEE: {
    title: "Employee",
    subtitle: "Self-Appraisal View",
    badge: "Appraisee",
  },
  DEPT_INCHARGE: {
    title: "Dept. In-Charge",
    subtitle: "Reporting Officer",
    badge: "Level 1 Evaluator",
  },
  NURSING_SUPER: {
    title: "Nursing Supervisors",
    subtitle: "Clinical Supervision",
    badge: "Clinical Verification",
  },
  AGM: {
    title: "AGM",
    subtitle: "Asst. General Manager",
    badge: "AGM Review",
  },
  GM: {
    title: "GM",
    subtitle: "General Manager",
    badge: "GM Calibration",
  },
  MS: {
    title: "MS / COO",
    subtitle: "Med. Supt. / COO",
    badge: "MS / COO Endorsement",
  },
  MD: {
    title: "MD",
    subtitle: "Managing Director",
    badge: "Final Countersignature",
  },
};

export const GRADE_STYLES: Record<
  AcrGrade,
  { label: string; shortLabel: string; className: string }
> = {
  OUTSTANDING: {
    label: "Outstanding (90–100%)",
    shortLabel: "Outstanding",
    className: "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800",
  },
  VERY_GOOD: {
    label: "Very Good (75–89%)",
    shortLabel: "Very Good",
    className: "bg-teal-100 text-teal-800 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800",
  },
  GOOD: {
    label: "Good (60–74%)",
    shortLabel: "Good",
    className: "bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800",
  },
  SATISFACTORY: {
    label: "Satisfactory (50–59%)",
    shortLabel: "Satisfactory",
    className: "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800",
  },
  NEEDS_IMPROVEMENT: {
    label: "Needs Improvement (<50%)",
    shortLabel: "Needs Improvement",
    className: "bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800",
  },
};

export const CATEGORY_LABELS: Record<AcrStaffCategory, string> = {
  NURSING: "Clinical Nursing",
  PURCHASE_STORE: "Purchase & Store",
  SUPPORT_FLEET_MAINTENANCE: "MTS, Fleet & Maintenance",
  PARAMEDICAL_LAB: "Paramedical, Lab & Pharmacy",
  TEACHING_FACULTY: "Teaching Faculty (ACON)",
  MEDICAL_OFFICERS: "Medical Officers & RMOs",
  ADMIN_FRONT_OFFICE: "Admin, Front-Desk & Accounts",
};

export function computeWeightedScoreClient(
  scores: Array<{
    weightage: number;
    selfScore: string | number | null;
    reportingScore: string | number | null;
    nursingSuperScore?: string | number | null;
  }>,
  scoreType: "self" | "reporting" | "nursingSuper" = "reporting"
): number {
  let total = 0;
  let totalWeight = 0;
  for (const c of scores) {
    const w = Number(c.weightage) || 0;
    if (w <= 0) continue;
    const sVal =
      c.selfScore !== null && c.selfScore !== undefined && c.selfScore !== ""
        ? Number(c.selfScore)
        : 0;
    const rVal =
      c.reportingScore !== null &&
      c.reportingScore !== undefined &&
      c.reportingScore !== ""
        ? Number(c.reportingScore)
        : null;
    const nsVal =
      c.nursingSuperScore !== null &&
      c.nursingSuperScore !== undefined &&
      c.nursingSuperScore !== ""
        ? Number(c.nursingSuperScore)
        : 0;
    const val =
      scoreType === "self"
        ? sVal
        : scoreType === "nursingSuper"
          ? nsVal
          : rVal !== null
            ? rVal
            : sVal;
    const clamped = Math.max(0, Math.min(10, Number.isFinite(val) ? val : 0));
    total += (clamped / 10) * w;
    totalWeight += w;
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

export function computeCompositeAcrScoreClient(
  report: Pick<
    AcrReport,
    | "workflowTrack"
    | "scores"
    | "reportingWeightedScore"
    | "nursingSuperScore"
    | "hrKpiScores"
    | "hrWeightedScore"
  >,
  weights: AcrScoreBlendWeights = DEFAULT_ACR_SCORE_BLEND_WEIGHTS
): number {
  const parts: Array<{ score: number; weight: number }> = [];

  const hasDeptRowScore = report.scores.some(
    (s) => s.reportingScore !== null && s.reportingScore !== undefined && s.reportingScore !== ""
  );
  const deptVal = hasDeptRowScore
    ? computeWeightedScoreClient(report.scores, "reporting")
    : report.reportingWeightedScore !== null && report.reportingWeightedScore !== undefined
      ? Number(report.reportingWeightedScore)
      : null;
  if (deptVal !== null && Number.isFinite(deptVal) && weights.deptWeightPct > 0) {
    parts.push({ score: deptVal, weight: weights.deptWeightPct });
  }

  if (report.workflowTrack === "CLINICAL") {
    const hasNsRowScore = report.scores.some(
      (s) =>
        s.nursingSuperScore !== null &&
        s.nursingSuperScore !== undefined &&
        s.nursingSuperScore !== ""
    );
    const nsVal = hasNsRowScore
      ? computeWeightedScoreClient(report.scores, "nursingSuper")
      : report.nursingSuperScore !== null && report.nursingSuperScore !== undefined
        ? Number(report.nursingSuperScore)
        : null;
    if (nsVal !== null && Number.isFinite(nsVal) && weights.nursingSuperWeightPct > 0) {
      parts.push({ score: nsVal, weight: weights.nursingSuperWeightPct });
    }
  }

  const hrFromKpis = Array.isArray(report.hrKpiScores)
    ? computeHrKpiWeightedScoreClient(report.hrKpiScores)
    : null;
  const hrVal =
    hrFromKpis !== null
      ? hrFromKpis
      : report.hrWeightedScore !== null && report.hrWeightedScore !== undefined
        ? Number(report.hrWeightedScore)
        : null;
  if (hrVal !== null && Number.isFinite(hrVal) && weights.hrWeightPct > 0) {
    parts.push({ score: hrVal, weight: weights.hrWeightPct });
  }

  const totalW = parts.reduce((acc, p) => acc + p.weight, 0);
  if (totalW <= 0) return 0;
  const weightedSum = parts.reduce((acc, p) => acc + p.score * p.weight, 0);
  return Number((weightedSum / totalW).toFixed(1));
}

export function getGradeFromScoreClient(score: number): AcrGrade {
  if (score >= 90) return "OUTSTANDING";
  if (score >= 75) return "VERY_GOOD";
  if (score >= 60) return "GOOD";
  if (score >= 50) return "SATISFACTORY";
  return "NEEDS_IMPROVEMENT";
}

/**
 * Proportionally rebalances an array of integer KPI weightages so their sum
 * equals exactly 100 (preserving relative proportions and ensuring >= 1 per item).
 */
export function rebalanceWeightsTo100(weights: number[]): number[] {
  if (weights.length === 0) return [];
  if (weights.length === 1) return [100];
  const safe = weights.map((w) => Math.max(1, Math.round(Number(w) || 1)));
  const sum = safe.reduce((a, b) => a + b, 0);
  const scaled = safe.map((w) => Math.max(1, Math.floor((w / sum) * 100)));
  let diff = 100 - scaled.reduce((a, b) => a + b, 0);
  let i = 0;
  while (diff > 0) {
    scaled[i % scaled.length] += 1;
    diff -= 1;
    i += 1;
  }
  while (diff < 0) {
    const idx = i % scaled.length;
    if (scaled[idx] > 1) {
      scaled[idx] -= 1;
      diff += 1;
    }
    i += 1;
  }
  return scaled;
}

export function getNextStageClient(
  status: AcrWorkflowStatus,
  workflowTrack: AcrWorkflowTrack = "GENERAL"
): AcrWorkflowStatus | null {
  if (workflowTrack === "CLINICAL") {
    const map: Partial<Record<AcrWorkflowStatus, AcrWorkflowStatus>> = {
      SELF_APPRAISAL_PENDING: "DEPT_REVIEW_PENDING",
      DEPT_REVIEW_PENDING: "NURSING_SUPER_REVIEW_PENDING",
      NURSING_SUPER_REVIEW_PENDING: "HR_AGM_GM_REVIEW_PENDING",
      HR_AGM_GM_REVIEW_PENDING: "MS_REVIEW_PENDING",
      MS_REVIEW_PENDING: "MD_APPROVAL_PENDING",
      MD_APPROVAL_PENDING: "COMPLETED",
    };
    return map[status] ?? null;
  }
  const map: Partial<Record<AcrWorkflowStatus, AcrWorkflowStatus>> = {
    SELF_APPRAISAL_PENDING: "DEPT_REVIEW_PENDING",
    DEPT_REVIEW_PENDING: "HR_AGM_GM_REVIEW_PENDING",
    HR_AGM_GM_REVIEW_PENDING: "MS_REVIEW_PENDING",
    MS_REVIEW_PENDING: "MD_APPROVAL_PENDING",
    MD_APPROVAL_PENDING: "COMPLETED",
  };
  return map[status] ?? null;
}
