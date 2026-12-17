import JSZip from "jszip";
import XLSX from "xlsx-js-style";
import {
  CATEGORY_LABELS,
  DEFAULT_ACR_SCORE_BLEND_WEIGHTS,
  GRADE_STYLES,
  WORKFLOW_STAGES,
  computeCompositeAcrScoreClient,
  computeWeightedScoreClient,
  type AcrReport,
  type AcrScoreBlendWeights,
} from "../components/acr/AcrTypes";

// ---------------------------------------------------------------------------
// Shared Styles & Helpers
// ---------------------------------------------------------------------------
const FONT_FAMILY = "Calibri";

const STYLES = {
  banner: {
    font: { name: FONT_FAMILY, sz: 15, bold: true, color: { rgb: "FFFFFF" } },
    fill: { fgColor: { rgb: "0F172A" } },
    alignment: { horizontal: "left", vertical: "center" },
  },
  subBanner: {
    font: { name: FONT_FAMILY, sz: 10, italic: true, color: { rgb: "CBD5E1" } },
    fill: { fgColor: { rgb: "1E293B" } },
    alignment: { horizontal: "left", vertical: "center" },
  },
  sectionHeader: {
    font: { name: FONT_FAMILY, sz: 11, bold: true, color: { rgb: "FFFFFF" } },
    fill: { fgColor: { rgb: "0D9488" } },
    alignment: { horizontal: "left", vertical: "center" },
  },
  kpiLabel: {
    font: { name: FONT_FAMILY, sz: 9, bold: true, color: { rgb: "475569" } },
    fill: { fgColor: { rgb: "F1F5F9" } },
    alignment: { horizontal: "center", vertical: "center" },
    border: {
      top: { style: "thin", color: { rgb: "CBD5E1" } },
      left: { style: "thin", color: { rgb: "CBD5E1" } },
      right: { style: "thin", color: { rgb: "CBD5E1" } },
    },
  },
  kpiValue: {
    font: { name: FONT_FAMILY, sz: 16, bold: true, color: { rgb: "0F766E" } },
    fill: { fgColor: { rgb: "FFFFFF" } },
    alignment: { horizontal: "center", vertical: "center" },
    border: {
      bottom: { style: "medium", color: { rgb: "0D9488" } },
      left: { style: "thin", color: { rgb: "CBD5E1" } },
      right: { style: "thin", color: { rgb: "CBD5E1" } },
    },
  },
  tableHeader: {
    font: { name: FONT_FAMILY, sz: 10, bold: true, color: { rgb: "FFFFFF" } },
    fill: { fgColor: { rgb: "1E293B" } },
    alignment: { horizontal: "center", vertical: "center", wrapText: true },
    border: {
      top: { style: "thin", color: { rgb: "334155" } },
      bottom: { style: "thin", color: { rgb: "334155" } },
      left: { style: "thin", color: { rgb: "334155" } },
      right: { style: "thin", color: { rgb: "334155" } },
    },
  },
  cellText: {
    font: { name: FONT_FAMILY, sz: 10, color: { rgb: "0F172A" } },
    alignment: { horizontal: "left", vertical: "center" },
    border: {
      top: { style: "thin", color: { rgb: "E2E8F0" } },
      bottom: { style: "thin", color: { rgb: "E2E8F0" } },
      left: { style: "thin", color: { rgb: "E2E8F0" } },
      right: { style: "thin", color: { rgb: "E2E8F0" } },
    },
  },
  cellNum: {
    font: { name: FONT_FAMILY, sz: 10, color: { rgb: "0F172A" } },
    alignment: { horizontal: "right", vertical: "center" },
    numFmt: "0.0",
    border: {
      top: { style: "thin", color: { rgb: "E2E8F0" } },
      bottom: { style: "thin", color: { rgb: "E2E8F0" } },
      left: { style: "thin", color: { rgb: "E2E8F0" } },
      right: { style: "thin", color: { rgb: "E2E8F0" } },
    },
  },
  cellInt: {
    font: { name: FONT_FAMILY, sz: 10, color: { rgb: "0F172A" } },
    alignment: { horizontal: "right", vertical: "center" },
    numFmt: "#,##0",
    border: {
      top: { style: "thin", color: { rgb: "E2E8F0" } },
      bottom: { style: "thin", color: { rgb: "E2E8F0" } },
      left: { style: "thin", color: { rgb: "E2E8F0" } },
      right: { style: "thin", color: { rgb: "E2E8F0" } },
    },
  },
  cellCenter: {
    font: { name: FONT_FAMILY, sz: 10, color: { rgb: "0F172A" } },
    alignment: { horizontal: "center", vertical: "center" },
    border: {
      top: { style: "thin", color: { rgb: "E2E8F0" } },
      bottom: { style: "thin", color: { rgb: "E2E8F0" } },
      left: { style: "thin", color: { rgb: "E2E8F0" } },
      right: { style: "thin", color: { rgb: "E2E8F0" } },
    },
  },
};

export interface AcrDashboardAggregates {
  totalStaff: number;
  completedCount: number;
  completionRate: number;
  avgDeptScore: number;
  avgGmScore: number;
  avgAttendancePct: number;
  incrementCount: number;
  promotionCount: number;
  departmentStats: Array<{
    department: string;
    total: number;
    completed: number;
    avgDeptScore: number;
    avgGmScore: number;
    increments: number;
    promotions: number;
  }>;
  stageStats: Array<{
    stageId: string;
    label: string;
    count: number;
  }>;
  gradeStats: Array<{
    gradeKey: string;
    label: string;
    count: number;
  }>;
}

export function computeAcrAggregates(
  reports: AcrReport[],
  weightsByEntity?: Record<string, AcrScoreBlendWeights>
): AcrDashboardAggregates {
  const totalStaff = reports.length;
  const completedCount = reports.filter((r) => r.status === "COMPLETED").length;
  const completionRate =
    totalStaff > 0 ? Number(((completedCount / totalStaff) * 100).toFixed(1)) : 0;

  let deptScoreSum = 0;
  let gmScoreSum = 0;
  let attSum = 0;
  let attCount = 0;
  let incrementCount = 0;
  let promotionCount = 0;

  const deptMap = new Map<
    string,
    {
      total: number;
      completed: number;
      deptSum: number;
      gmSum: number;
      increments: number;
      promotions: number;
    }
  >();

  const stageCounts = new Map<string, number>();
  for (const s of WORKFLOW_STAGES) stageCounts.set(s.id, 0);

  const gradeCounts = new Map<string, number>();
  for (const key of Object.keys(GRADE_STYLES)) gradeCounts.set(key, 0);
  gradeCounts.set("NA", 0);

  for (const r of reports) {
    const weights = weightsByEntity?.[r.entity] ?? DEFAULT_ACR_SCORE_BLEND_WEIGHTS;
    const deptScore = computeWeightedScoreClient(r.scores, "reporting");
    const compositeScore = computeCompositeAcrScoreClient(r, weights);
    const gmScore =
      r.msAdjustedScore !== null && r.msAdjustedScore !== undefined
        ? Number(r.msAdjustedScore)
        : r.gmAdjustedScore !== null && r.gmAdjustedScore !== undefined
          ? Number(r.gmAdjustedScore)
          : compositeScore;

    deptScoreSum += deptScore;
    gmScoreSum += gmScore;

    if (r.totalWorkingDays > 0) {
      attSum += (r.daysPresent / r.totalWorkingDays) * 100;
      attCount += 1;
    }
    if (r.recommendIncrement) incrementCount += 1;
    if (r.recommendPromotion) promotionCount += 1;

    stageCounts.set(r.status, (stageCounts.get(r.status) || 0) + 1);

    const effGrade =
      r.mdFinalGrade && r.mdFinalGrade !== "NA"
        ? r.mdFinalGrade
        : r.msRecommendedGrade && r.msRecommendedGrade !== "NA"
          ? r.msRecommendedGrade
          : r.gmRecommendedGrade && r.gmRecommendedGrade !== "NA"
            ? r.gmRecommendedGrade
            : r.agmRecommendedGrade && r.agmRecommendedGrade !== "NA"
              ? r.agmRecommendedGrade
              : "NA";
    gradeCounts.set(effGrade, (gradeCounts.get(effGrade) || 0) + 1);

    const deptName = r.departmentName || "Unassigned";
    const d = deptMap.get(deptName) ?? {
      total: 0,
      completed: 0,
      deptSum: 0,
      gmSum: 0,
      increments: 0,
      promotions: 0,
    };
    d.total += 1;
    if (r.status === "COMPLETED") d.completed += 1;
    d.deptSum += deptScore;
    d.gmSum += gmScore;
    if (r.recommendIncrement) d.increments += 1;
    if (r.recommendPromotion) d.promotions += 1;
    deptMap.set(deptName, d);
  }

  const departmentStats = Array.from(deptMap.entries())
    .map(([department, d]) => ({
      department,
      total: d.total,
      completed: d.completed,
      avgDeptScore: d.total > 0 ? Number((d.deptSum / d.total).toFixed(1)) : 0,
      avgGmScore: d.total > 0 ? Number((d.gmSum / d.total).toFixed(1)) : 0,
      increments: d.increments,
      promotions: d.promotions,
    }))
    .sort((a, b) => b.avgGmScore - a.avgGmScore);

  const stageStats = WORKFLOW_STAGES.map((s) => ({
    stageId: s.id,
    label: s.short,
    count: stageCounts.get(s.id) || 0,
  }));

  const gradeStats = [
    ...Object.entries(GRADE_STYLES).map(([gradeKey, meta]) => ({
      gradeKey,
      label: meta.label,
      count: gradeCounts.get(gradeKey) || 0,
    })),
    {
      gradeKey: "NA",
      label: "Pending / NA",
      count: gradeCounts.get("NA") || 0,
    },
  ];

  return {
    totalStaff,
    completedCount,
    completionRate,
    avgDeptScore: totalStaff > 0 ? Number((deptScoreSum / totalStaff).toFixed(1)) : 0,
    avgGmScore: totalStaff > 0 ? Number((gmScoreSum / totalStaff).toFixed(1)) : 0,
    avgAttendancePct: attCount > 0 ? Number((attSum / attCount).toFixed(1)) : 0,
    incrementCount,
    promotionCount,
    departmentStats,
    stageStats,
    gradeStats,
  };
}

function setCell(
  ws: XLSX.WorkSheet,
  r: number,
  c: number,
  v: string | number,
  s?: Record<string, unknown>
) {
  const addr = XLSX.utils.encode_cell({ r, c });
  const t = typeof v === "number" ? "n" : "s";
  ws[addr] = s ? { v, t, s } : { v, t };
}

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// ---------------------------------------------------------------------------
// Worksheet Builders
// ---------------------------------------------------------------------------
interface ChartRanges {
  deptStartRow: number; // 1-indexed Excel row
  deptEndRow: number;
  gradeStartRow: number;
  gradeEndRow: number;
  stageStartRow: number;
  stageEndRow: number;
}

function buildExecutiveDashboardSheet(
  agg: AcrDashboardAggregates,
  cycleCode: string
): { ws: XLSX.WorkSheet; ranges: ChartRanges } {
  const ws: XLSX.WorkSheet = {};
  const merges: XLSX.Range[] = [];

  // Banner
  setCell(ws, 0, 0, `ACME ERP — ACR EXECUTIVE ANALYTICS DASHBOARD (${cycleCode})`, STYLES.banner);
  merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: 12 } });
  setCell(
    ws,
    1,
    0,
    `Generated on ${new Date().toLocaleString("en-IN")} • ACME Fertility & HealthCare Centre & ACME College of Nursing`,
    STYLES.subBanner
  );
  merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: 12 } });

  // KPI Cards Row (rows 3-4)
  const kpis: Array<{ label: string; value: string | number }> = [
    { label: "TOTAL ENROLLED", value: agg.totalStaff },
    { label: "COMPLETED & LOCKED", value: agg.completedCount },
    { label: "COMPLETION RATE", value: `${agg.completionRate}%` },
    { label: "AVG DEPT SCORE", value: `${agg.avgDeptScore}%` },
    { label: "AVG GM SCORE", value: `${agg.avgGmScore}%` },
    { label: "INCREMENT RECS", value: agg.incrementCount },
  ];
  kpis.forEach((k, i) => {
    const col = i * 2;
    setCell(ws, 3, col, k.label, STYLES.kpiLabel);
    setCell(ws, 3, col + 1, "", STYLES.kpiLabel);
    setCell(ws, 4, col, k.value, STYLES.kpiValue);
    setCell(ws, 4, col + 1, "", STYLES.kpiValue);
    merges.push({ s: { r: 3, c: col }, e: { r: 3, c: col + 1 } });
    merges.push({ s: { r: 4, c: col }, e: { r: 4, c: col + 1 } });
  });

  // Table 1: Department Performance Summary (Cols A-E, starting row 6)
  setCell(ws, 6, 0, "1. DEPARTMENT PERFORMANCE SUMMARY", STYLES.sectionHeader);
  merges.push({ s: { r: 6, c: 0 }, e: { r: 6, c: 4 } });

  const deptHeaders = ["Department", "Staff", "Completed", "Avg Dept %", "Avg GM %"];
  deptHeaders.forEach((h, c) => setCell(ws, 7, c, h, STYLES.tableHeader));

  const deptRows = agg.departmentStats.slice(0, 15);
  const deptStartRow = 9; // 1-indexed row 9 (0-indexed 8)
  deptRows.forEach((d, idx) => {
    const r = 8 + idx;
    const zebra = idx % 2 === 1 ? { fgColor: { rgb: "F8FAFC" } } : undefined;
    setCell(ws, r, 0, d.department, { ...STYLES.cellText, ...(zebra ? { fill: zebra } : {}) });
    setCell(ws, r, 1, d.total, { ...STYLES.cellInt, ...(zebra ? { fill: zebra } : {}) });
    setCell(ws, r, 2, d.completed, { ...STYLES.cellInt, ...(zebra ? { fill: zebra } : {}) });
    setCell(ws, r, 3, d.avgDeptScore, { ...STYLES.cellNum, ...(zebra ? { fill: zebra } : {}) });
    setCell(ws, r, 4, d.avgGmScore, { ...STYLES.cellNum, ...(zebra ? { fill: zebra } : {}) });
  });
  const deptEndRow = deptStartRow + Math.max(deptRows.length, 1) - 1;

  // Table 2: Grade Distribution (below Dept table)
  const gradeHeaderSectionRow = 8 + Math.max(deptRows.length, 1) + 2;
  setCell(ws, gradeHeaderSectionRow, 0, "2. FINAL / RECOMMENDED GRADE DISTRIBUTION", STYLES.sectionHeader);
  merges.push({ s: { r: gradeHeaderSectionRow, c: 0 }, e: { r: gradeHeaderSectionRow, c: 2 } });
  setCell(ws, gradeHeaderSectionRow + 1, 0, "Grade Band", STYLES.tableHeader);
  setCell(ws, gradeHeaderSectionRow + 1, 1, "Staff Count", STYLES.tableHeader);
  setCell(ws, gradeHeaderSectionRow + 1, 2, "Share (%)", STYLES.tableHeader);

  const gradeStartRow = gradeHeaderSectionRow + 3; // 1-indexed
  agg.gradeStats.forEach((g, idx) => {
    const r = gradeHeaderSectionRow + 2 + idx;
    const share = agg.totalStaff > 0 ? Number(((g.count / agg.totalStaff) * 100).toFixed(1)) : 0;
    setCell(ws, r, 0, g.label, STYLES.cellText);
    setCell(ws, r, 1, g.count, STYLES.cellInt);
    setCell(ws, r, 2, share, STYLES.cellNum);
  });
  const gradeEndRow = gradeStartRow + agg.gradeStats.length - 1;

  // Table 3: Workflow Stage Funnel (below Grade table)
  const stageHeaderSectionRow = gradeHeaderSectionRow + 2 + agg.gradeStats.length + 2;
  setCell(ws, stageHeaderSectionRow, 0, "3. WORKFLOW STAGE PIPELINE FUNNEL", STYLES.sectionHeader);
  merges.push({ s: { r: stageHeaderSectionRow, c: 0 }, e: { r: stageHeaderSectionRow, c: 1 } });
  setCell(ws, stageHeaderSectionRow + 1, 0, "Workflow Stage", STYLES.tableHeader);
  setCell(ws, stageHeaderSectionRow + 1, 1, "Dossiers", STYLES.tableHeader);

  const stageStartRow = stageHeaderSectionRow + 3; // 1-indexed
  agg.stageStats.forEach((s, idx) => {
    const r = stageHeaderSectionRow + 2 + idx;
    setCell(ws, r, 0, s.label, STYLES.cellText);
    setCell(ws, r, 1, s.count, STYLES.cellInt);
  });
  const stageEndRow = stageStartRow + agg.stageStats.length - 1;

  const maxRow = stageHeaderSectionRow + 2 + agg.stageStats.length;
  ws["!ref"] = XLSX.utils.encode_range({ r: 0, c: 0 }, { r: maxRow, c: 14 });
  ws["!merges"] = merges;
  ws["!cols"] = [
    { wch: 28 },
    { wch: 11 },
    { wch: 12 },
    { wch: 13 },
    { wch: 13 },
    { wch: 4 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
  ];
  ws["!rows"] = [{ hpt: 28 }, { hpt: 20 }, { hpt: 10 }, { hpt: 20 }, { hpt: 28 }];

  return {
    ws,
    ranges: {
      deptStartRow,
      deptEndRow,
      gradeStartRow,
      gradeEndRow,
      stageStartRow,
      stageEndRow,
    },
  };
}

function buildDossiersSheet(
  reports: AcrReport[],
  weightsByEntity?: Record<string, AcrScoreBlendWeights>
): XLSX.WorkSheet {
  const ws: XLSX.WorkSheet = {};
  const headers = [
    "ACR Number",
    "Entity",
    "Employee ID",
    "Employee Name",
    "Designation",
    "Department",
    "Track",
    "Category",
    "Reporting Officer",
    "Working Days",
    "Days Present",
    "Unapproved Absences",
    "Late Marks",
    "Self Score (%)",
    "Dept Score (%)",
    "Nursing Super (%)",
    "GM Calibrated (%)",
    "Final Grade",
    "Recommend Increment",
    "Recommend Promotion",
    "Status",
  ];

  headers.forEach((h, c) => setCell(ws, 0, c, h, STYLES.tableHeader));

  reports.forEach((r, idx) => {
    const row = idx + 1;
    const zebra = idx % 2 === 1 ? { fgColor: { rgb: "F8FAFC" } } : undefined;
    const txt = zebra ? { ...STYLES.cellText, fill: zebra } : STYLES.cellText;
    const num = zebra ? { ...STYLES.cellNum, fill: zebra } : STYLES.cellNum;
    const intg = zebra ? { ...STYLES.cellInt, fill: zebra } : STYLES.cellInt;
    const ctr = zebra ? { ...STYLES.cellCenter, fill: zebra } : STYLES.cellCenter;

    const deptScore = computeWeightedScoreClient(r.scores, "reporting");
    const nsScore = computeWeightedScoreClient(r.scores, "nursingSuper");
    const weights = weightsByEntity?.[r.entity] ?? DEFAULT_ACR_SCORE_BLEND_WEIGHTS;
    const compositeScore = computeCompositeAcrScoreClient(r, weights);
    const gmScore = r.msAdjustedScore ?? r.gmAdjustedScore ?? compositeScore;
    const finalGrade =
      r.mdFinalGrade && r.mdFinalGrade !== "NA"
        ? r.mdFinalGrade
        : r.msRecommendedGrade && r.msRecommendedGrade !== "NA"
          ? r.msRecommendedGrade
          : r.gmRecommendedGrade && r.gmRecommendedGrade !== "NA"
            ? r.gmRecommendedGrade
            : "NA";
    const stageLabel =
      WORKFLOW_STAGES.find((s) => s.id === r.status)?.label || r.status;

    setCell(ws, row, 0, r.acrNumber, txt);
    setCell(ws, row, 1, r.entity, txt);
    setCell(ws, row, 2, r.employeeCode, ctr);
    setCell(ws, row, 3, r.employeeName, txt);
    setCell(ws, row, 4, r.designation, txt);
    setCell(ws, row, 5, r.departmentName, txt);
    setCell(ws, row, 6, r.workflowTrack === "CLINICAL" ? "Clinical" : "Non-Clinical", ctr);
    setCell(ws, row, 7, CATEGORY_LABELS[r.staffCategory] || r.staffCategory, txt);
    setCell(ws, row, 8, r.reportingOfficerName, txt);
    setCell(ws, row, 9, r.totalWorkingDays, intg);
    setCell(ws, row, 10, r.daysPresent, intg);
    setCell(ws, row, 11, r.unapprovedAbsences, intg);
    setCell(ws, row, 12, r.lateMarksCount, intg);
    setCell(ws, row, 13, computeWeightedScoreClient(r.scores, "self"), num);
    setCell(ws, row, 14, deptScore, num);
    setCell(ws, row, 15, r.workflowTrack === "CLINICAL" ? nsScore : 0, num);
    setCell(ws, row, 16, Number(gmScore), num);
    setCell(ws, row, 17, GRADE_STYLES[finalGrade]?.label || finalGrade, ctr);
    setCell(ws, row, 18, r.recommendIncrement ? "Yes" : "No", ctr);
    setCell(ws, row, 19, r.recommendPromotion ? "Yes" : "No", ctr);
    setCell(ws, row, 20, stageLabel, ctr);
  });

  ws["!ref"] = XLSX.utils.encode_range(
    { r: 0, c: 0 },
    { r: Math.max(reports.length, 1), c: headers.length - 1 }
  );
  ws["!autofilter"] = {
    ref: XLSX.utils.encode_range(
      { r: 0, c: 0 },
      { r: Math.max(reports.length, 1), c: headers.length - 1 }
    ),
  };
  ws["!cols"] = [
    { wch: 16 },
    { wch: 28 },
    { wch: 13 },
    { wch: 24 },
    { wch: 22 },
    { wch: 22 },
    { wch: 13 },
    { wch: 24 },
    { wch: 22 },
    { wch: 12 },
    { wch: 12 },
    { wch: 15 },
    { wch: 11 },
    { wch: 13 },
    { wch: 13 },
    { wch: 15 },
    { wch: 15 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
    { wch: 24 },
  ];
  return ws;
}

function buildDepartmentAnalyticsSheet(agg: AcrDashboardAggregates): XLSX.WorkSheet {
  const ws: XLSX.WorkSheet = {};
  const headers = [
    "Department",
    "Total Staff",
    "Completed",
    "Completion (%)",
    "Avg Dept Score (%)",
    "Avg GM Calibrated (%)",
    "Increment Recs",
    "Promotion Recs",
  ];
  headers.forEach((h, c) => setCell(ws, 0, c, h, STYLES.tableHeader));

  agg.departmentStats.forEach((d, idx) => {
    const r = idx + 1;
    const compPct = d.total > 0 ? Number(((d.completed / d.total) * 100).toFixed(1)) : 0;
    setCell(ws, r, 0, d.department, STYLES.cellText);
    setCell(ws, r, 1, d.total, STYLES.cellInt);
    setCell(ws, r, 2, d.completed, STYLES.cellInt);
    setCell(ws, r, 3, compPct, STYLES.cellNum);
    setCell(ws, r, 4, d.avgDeptScore, STYLES.cellNum);
    setCell(ws, r, 5, d.avgGmScore, STYLES.cellNum);
    setCell(ws, r, 6, d.increments, STYLES.cellInt);
    setCell(ws, r, 7, d.promotions, STYLES.cellInt);
  });

  ws["!ref"] = XLSX.utils.encode_range(
    { r: 0, c: 0 },
    { r: Math.max(agg.departmentStats.length, 1), c: headers.length - 1 }
  );
  ws["!cols"] = [
    { wch: 28 },
    { wch: 12 },
    { wch: 12 },
    { wch: 15 },
    { wch: 18 },
    { wch: 20 },
    { wch: 15 },
    { wch: 15 },
  ];
  return ws;
}

// ---------------------------------------------------------------------------
// Native OOXML Chart Generators (embedded into Executive Dashboard via JSZip)
// ---------------------------------------------------------------------------
function buildBarChartXml(params: {
  title: string;
  catFormula: string;
  valFormula: string;
  categories: string[];
  values: number[];
  seriesName: string;
  colorHex: string;
}): string {
  const catPts = params.categories
    .map((c, i) => `<c:pt idx="${i}"><c:v>${escapeXml(c)}</c:v></c:pt>`)
    .join("");
  const valPts = params.values
    .map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`)
    .join("");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <c:chart>
    <c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="1200" b="1"/><a:t>${escapeXml(params.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>
    <c:plotArea>
      <c:layout/>
      <c:barChart>
        <c:barDir val="col"/>
        <c:grouping val="clustered"/>
        <c:ser>
          <c:idx val="0"/><c:order val="0"/>
          <c:tx><c:v>${escapeXml(params.seriesName)}</c:v></c:tx>
          <c:spPr><a:solidFill><a:srgbClr val="${params.colorHex}"/></a:solidFill></c:spPr>
          <c:cat><c:strRef><c:f>${escapeXml(params.catFormula)}</c:f><c:strCache><c:ptCount count="${params.categories.length}"/>${catPts}</c:strCache></c:strRef></c:cat>
          <c:val><c:numRef><c:f>${escapeXml(params.valFormula)}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount count="${params.values.length}"/>${valPts}</c:numCache></c:numRef></c:val>
        </c:ser>
        <c:axId val="1001"/><c:axId val="1002"/>
      </c:barChart>
      <c:catAx><c:axId val="1001"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:crossAx val="1002"/></c:catAx>
      <c:valAx><c:axId val="1002"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines/><c:crossAx val="1001"/></c:valAx>
    </c:plotArea>
    <c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>
    <c:plotVisOnly val="1"/>
  </c:chart>
</c:chartSpace>`;
}

function buildPieChartXml(params: {
  title: string;
  catFormula: string;
  valFormula: string;
  categories: string[];
  values: number[];
}): string {
  const catPts = params.categories
    .map((c, i) => `<c:pt idx="${i}"><c:v>${escapeXml(c)}</c:v></c:pt>`)
    .join("");
  const valPts = params.values
    .map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`)
    .join("");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <c:chart>
    <c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="1200" b="1"/><a:t>${escapeXml(params.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>
    <c:plotArea>
      <c:layout/>
      <c:pieChart>
        <c:varyColors val="1"/>
        <c:ser>
          <c:idx val="0"/><c:order val="0"/>
          <c:cat><c:strRef><c:f>${escapeXml(params.catFormula)}</c:f><c:strCache><c:ptCount count="${params.categories.length}"/>${catPts}</c:strCache></c:strRef></c:cat>
          <c:val><c:numRef><c:f>${escapeXml(params.valFormula)}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount count="${params.values.length}"/>${valPts}</c:numCache></c:numRef></c:val>
        </c:ser>
      </c:pieChart>
    </c:plotArea>
    <c:legend><c:legendPos val="r"/><c:overlay val="0"/></c:legend>
    <c:plotVisOnly val="1"/>
  </c:chart>
</c:chartSpace>`;
}

function buildDrawingXml(): string {
  const anchor = (
    rId: string,
    name: string,
    fromCol: number,
    fromRow: number,
    toCol: number,
    toRow: number
  ) => `<xdr:twoCellAnchor>
    <xdr:from><xdr:col>${fromCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${fromRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
    <xdr:to><xdr:col>${toCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${toRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>
    <xdr:graphicFrame macro="">
      <xdr:nvGraphicFramePr><xdr:cNvPr id="${rId.replace("rId", "")}" name="${name}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>
      <xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>
      <a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">
        <c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="${rId}"/>
      </a:graphicData></a:graphic>
    </xdr:graphicFrame>
    <xdr:clientData/>
  </xdr:twoCellAnchor>`;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  ${anchor("rId1", "Department Avg GM Score", 6, 6, 13, 19)}
  ${anchor("rId2", "Grade Distribution", 6, 21, 13, 33)}
  ${anchor("rId3", "Workflow Stage Funnel", 6, 35, 13, 47)}
</xdr:wsDr>`;
}

export function buildAcrWorkbook(
  reports: AcrReport[],
  cycleCode: string,
  weightsByEntity?: Record<string, AcrScoreBlendWeights>
) {
  const agg = computeAcrAggregates(reports, weightsByEntity);
  const wb = XLSX.utils.book_new();

  const { ws: dashboardWs, ranges } = buildExecutiveDashboardSheet(agg, cycleCode);
  XLSX.utils.book_append_sheet(wb, dashboardWs, "Executive Dashboard");
  XLSX.utils.book_append_sheet(wb, buildDossiersSheet(reports, weightsByEntity), "ACR Dossiers");
  XLSX.utils.book_append_sheet(wb, buildDepartmentAnalyticsSheet(agg), "Department Analytics");

  return { wb, agg, ranges };
}

export async function generateAcrExcelBuffer(
  reports: AcrReport[],
  cycleCode: string,
  weightsByEntity?: Record<string, AcrScoreBlendWeights>
): Promise<Uint8Array> {
  const { wb, agg, ranges } = buildAcrWorkbook(reports, cycleCode, weightsByEntity);
  const rawBuffer = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;

  const zip = await JSZip.loadAsync(rawBuffer);
  const deptSlice = agg.departmentStats.slice(0, 15);

  const chart1 = buildBarChartXml({
    title: "Department Performance — Avg GM Calibrated Score (%)",
    catFormula: `'Executive Dashboard'!$A$${ranges.deptStartRow}:$A$${ranges.deptEndRow}`,
    valFormula: `'Executive Dashboard'!$E$${ranges.deptStartRow}:$E$${ranges.deptEndRow}`,
    categories: deptSlice.map((d) => d.department),
    values: deptSlice.map((d) => d.avgGmScore),
    seriesName: "Avg GM Score (%)",
    colorHex: "0D9488",
  });

  const chart2 = buildPieChartXml({
    title: "ACR Grade Distribution",
    catFormula: `'Executive Dashboard'!$A$${ranges.gradeStartRow}:$A$${ranges.gradeEndRow}`,
    valFormula: `'Executive Dashboard'!$B$${ranges.gradeStartRow}:$B$${ranges.gradeEndRow}`,
    categories: agg.gradeStats.map((g) => g.label),
    values: agg.gradeStats.map((g) => g.count),
  });

  const chart3 = buildBarChartXml({
    title: "ACR Workflow Pipeline Funnel",
    catFormula: `'Executive Dashboard'!$A$${ranges.stageStartRow}:$A$${ranges.stageEndRow}`,
    valFormula: `'Executive Dashboard'!$B$${ranges.stageStartRow}:$B$${ranges.stageEndRow}`,
    categories: agg.stageStats.map((s) => s.label),
    values: agg.stageStats.map((s) => s.count),
    seriesName: "Dossiers",
    colorHex: "4F46E5",
  });

  zip.file("xl/charts/chart1.xml", chart1);
  zip.file("xl/charts/chart2.xml", chart2);
  zip.file("xl/charts/chart3.xml", chart3);
  zip.file("xl/drawings/drawing1.xml", buildDrawingXml());
  zip.file(
    "xl/drawings/_rels/drawing1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart3.xml"/>
</Relationships>`
  );

  // Link drawing1.xml from sheet1.xml
  const sheet1Xml = await zip.file("xl/worksheets/sheet1.xml")?.async("string");
  if (sheet1Xml) {
    const updatedSheet1 = sheet1Xml.includes("<drawing ")
      ? sheet1Xml
      : sheet1Xml.replace("</worksheet>", `<drawing r:id="rId1"/></worksheet>`);
    zip.file("xl/worksheets/sheet1.xml", updatedSheet1);
  }

  zip.file(
    "xl/worksheets/_rels/sheet1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>
</Relationships>`
  );

  const contentTypes = await zip.file("[Content_Types].xml")?.async("string");
  if (contentTypes) {
    const extraTypes = [
      `<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`,
      `<Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`,
      `<Override PartName="/xl/charts/chart2.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`,
      `<Override PartName="/xl/charts/chart3.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`,
    ].join("");
    zip.file(
      "[Content_Types].xml",
      contentTypes.replace("</Types>", `${extraTypes}</Types>`)
    );
  }

  return zip.generateAsync({ type: "uint8array" });
}

export async function exportAcrToExcel(
  reports: AcrReport[],
  cycleCode: string,
  weightsByEntity?: Record<string, AcrScoreBlendWeights>
): Promise<void> {
  const bytes = await generateAcrExcelBuffer(reports, cycleCode, weightsByEntity);
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ACR-Executive-Report-${cycleCode}-${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
