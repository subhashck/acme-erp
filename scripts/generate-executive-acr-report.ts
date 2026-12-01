import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import * as fs from "fs";
import * as path from "path";

// ---------------------------------------------------------------------------
// Document Setup & Geometry
// ---------------------------------------------------------------------------
const doc = new jsPDF({
  orientation: "portrait",
  unit: "mm",
  format: "a4",
});

const pageWidth = 210;
const pageHeight = 297;
const margin = 14;
const contentWidth = pageWidth - margin * 2; // 182mm

// Corporate Color Palette
const COLORS = {
  primary: [20, 45, 85],         // Deep Navy (#142D55)
  primaryLight: [238, 242, 255], // Soft Navy Tint
  secondary: [13, 148, 136],     // Medical Teal (#0D9488)
  secondaryLight: [240, 253, 250],
  textDark: [30, 41, 59],        // Slate 800
  textMuted: [100, 116, 139],    // Slate 500
  border: [203, 213, 225],       // Slate 300
  bgLight: [248, 250, 252],      // Slate 50
  cardBg: [255, 255, 255],
  success: [16, 185, 129],       // Emerald
  successBg: [236, 253, 245],
  warning: [217, 119, 6],        // Amber
  warningBg: [254, 243, 199],
  danger: [225, 29, 72],         // Rose / Crimson
  dangerBg: [255, 241, 242],
  purple: [109, 40, 217],        // Deep Violet
  purpleBg: [245, 243, 255],
};

// ---------------------------------------------------------------------------
// Header & Footer Helpers
// ---------------------------------------------------------------------------
function renderHeader(title: string, subtitle: string, pageNum: number) {
  // Top brand band
  doc.setFillColor(COLORS.primary[0], COLORS.primary[1], COLORS.primary[2]);
  doc.rect(0, 0, pageWidth, 11, "F");

  // Secondary teal accent stripe
  doc.setFillColor(COLORS.secondary[0], COLORS.secondary[1], COLORS.secondary[2]);
  doc.rect(0, 11, pageWidth, 1.5, "F");

  // Hospital Banner Text
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("ACME HOSPITAL & HEALTHCARE RESEARCH INSTITUTE  •  EXECUTIVE GOVERNANCE", margin, 7);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.text("NABH 5TH EDITION ACCREDITED  •  DOCUMENT ID: ACR-EXEC-2026-V1", pageWidth - margin, 7, { align: "right" });

  if (pageNum > 1) {
    // Page subheader
    doc.setTextColor(COLORS.primary[0], COLORS.primary[1], COLORS.primary[2]);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.text(title, margin, 18.5);

    doc.setTextColor(COLORS.textMuted[0], COLORS.textMuted[1], COLORS.textMuted[2]);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.text(subtitle, margin, 22.5);

    doc.setDrawColor(COLORS.border[0], COLORS.border[1], COLORS.border[2]);
    doc.setLineWidth(0.3);
    doc.line(margin, 24.5, pageWidth - margin, 24.5);
  }
}

function renderFooter(pageNum: number, totalPages: number = 10) {
  const y = pageHeight - 8;
  doc.setDrawColor(COLORS.border[0], COLORS.border[1], COLORS.border[2]);
  doc.setLineWidth(0.3);
  doc.line(margin, y - 2.5, pageWidth - margin, y - 2.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.8);
  doc.setTextColor(COLORS.textMuted[0], COLORS.textMuted[1], COLORS.textMuted[2]);
  doc.text("STRICTLY CONFIDENTIAL  •  FOR BOARD OF DIRECTORS & EXECUTIVE MANAGEMENT REVIEW ONLY", margin, y);

  doc.setFont("helvetica", "bold");
  doc.text(`Page ${pageNum} of ${totalPages}`, pageWidth - margin, y, { align: "right" });
}

function renderSectionBanner(title: string, badgeText: string, yPos: number): number {
  doc.setFillColor(COLORS.primary[0], COLORS.primary[1], COLORS.primary[2]);
  doc.roundedRect(margin, yPos, contentWidth, 7, 1, 1, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text(title.toUpperCase(), margin + 3.5, yPos + 4.8);

  if (badgeText) {
    const badgeWidth = doc.getTextWidth(badgeText) + 6;
    const badgeX = pageWidth - margin - badgeWidth - 2;
    doc.setFillColor(COLORS.secondary[0], COLORS.secondary[1], COLORS.secondary[2]);
    doc.roundedRect(badgeX, yPos + 1.2, badgeWidth, 4.6, 0.8, 0.8, "F");
    doc.setFontSize(6.5);
    doc.text(badgeText, badgeX + badgeWidth / 2, yPos + 4.4, { align: "center" });
  }

  return yPos + 9.5;
}

// ===========================================================================
// PAGE 1: FORMAL EXECUTIVE COVER PAGE
// ===========================================================================
renderHeader("", "", 1);

// Outer decorative border
doc.setDrawColor(COLORS.primary[0], COLORS.primary[1], COLORS.primary[2]);
doc.setLineWidth(0.8);
doc.rect(margin, 20, contentWidth, pageHeight - 34);

doc.setDrawColor(COLORS.secondary[0], COLORS.secondary[1], COLORS.secondary[2]);
doc.setLineWidth(0.3);
doc.rect(margin + 1.5, 21.5, contentWidth - 3, pageHeight - 37);

let p1Y = 32;

// Hospital Emblem / Institutional Title
doc.setTextColor(COLORS.primary[0], COLORS.primary[1], COLORS.primary[2]);
doc.setFont("helvetica", "bold");
doc.setFontSize(13);
doc.text("ACME HOSPITAL & HEALTHCARE RESEARCH CENTRE", pageWidth / 2, p1Y, { align: "center" });

p1Y += 5;
doc.setTextColor(COLORS.secondary[0], COLORS.secondary[1], COLORS.secondary[2]);
doc.setFont("helvetica", "bold");
doc.setFontSize(9);
doc.text("DIVISION OF CLINICAL GOVERNANCE & HUMAN CAPITAL MANAGEMENT", pageWidth / 2, p1Y, { align: "center" });

p1Y += 4;
doc.setDrawColor(COLORS.secondary[0], COLORS.secondary[1], COLORS.secondary[2]);
doc.setLineWidth(0.5);
doc.line(margin + 30, p1Y, pageWidth - margin - 30, p1Y);

p1Y += 14;

// Main Document Title Box
doc.setFillColor(COLORS.primaryLight[0], COLORS.primaryLight[1], COLORS.primaryLight[2]);
doc.setDrawColor(COLORS.primary[0], COLORS.primary[1], COLORS.primary[2]);
doc.setLineWidth(0.5);
doc.roundedRect(margin + 10, p1Y, contentWidth - 20, 40, 2, 2, "FD");

doc.setTextColor(COLORS.primary[0], COLORS.primary[1], COLORS.primary[2]);
doc.setFont("helvetica", "bold");
doc.setFontSize(16);
doc.text("EXECUTIVE POLICY & SYSTEM BLUEPRINT", pageWidth / 2, p1Y + 11, { align: "center" });

doc.setTextColor(COLORS.secondary[0], COLORS.secondary[1], COLORS.secondary[2]);
doc.setFont("helvetica", "bold");
doc.setFontSize(12);
doc.text("INTEGRATED ANNUAL CONFIDENTIAL REPORT (ACR / APAR)", pageWidth / 2, p1Y + 20, { align: "center" });

doc.setTextColor(COLORS.textDark[0], COLORS.textDark[1], COLORS.textDark[2]);
doc.setFont("helvetica", "normal");
doc.setFontSize(8.5);
doc.text("A Data-Driven, Multi-Tier Performance Appraisal & Clinical Competency Framework", pageWidth / 2, p1Y + 28, { align: "center" });
doc.setFont("helvetica", "bold");
doc.setTextColor(COLORS.danger[0], COLORS.danger[1], COLORS.danger[2]);
doc.text("STRICTLY APPLICABLE TO HOSPITAL PERSONNEL (EXCLUDING ACON)", pageWidth / 2, p1Y + 34, { align: "center" });

p1Y += 48;

// Metadata Table
autoTable(doc, {
  startY: p1Y,
  margin: { left: margin + 12, right: margin + 12 },
  theme: "plain",
  body: [
    ["DOCUMENT CODE:", "ACME-HR-ACR-2026-EXEC", "EFFECTIVE FINANCIAL YEAR:", "FY 2026 – 2027 (Annual Cycle)"],
    ["VERSION RELEASE:", "Version 1.0 (Final Executive Blueprint)", "REGULATORY BASIS:", "NABH 5th Ed (HRM.2/3), NMC STGs"],
    ["SECURITY CLASSIFICATION:", "STRICTLY CONFIDENTIAL", "TARGET CADRES:", "Doctors, Nurses, Paramedics, Admin"],
    ["INTEGRATION ENVIRONMENT:", "ACME ERP Assessments Module", "PAYROLL LINKAGE:", "Annual Increments & Promotion Rules"],
  ],
  styles: { fontSize: 7.2, cellPadding: 2, textColor: COLORS.textDark },
  columnStyles: {
    0: { fontStyle: "bold", textColor: COLORS.primary, width: 45 },
    1: { width: 45 },
    2: { fontStyle: "bold", textColor: COLORS.primary, width: 45 },
    3: { width: 45 },
  },
});

// @ts-ignore
p1Y = (doc as any).lastAutoTable.finalY + 10;

// Executive Summary Teaser Card
doc.setFillColor(COLORS.bgLight[0], COLORS.bgLight[1], COLORS.bgLight[2]);
doc.setDrawColor(COLORS.border[0], COLORS.border[1], COLORS.border[2]);
doc.setLineWidth(0.4);
doc.roundedRect(margin + 10, p1Y, contentWidth - 20, 36, 1.5, 1.5, "FD");

doc.setTextColor(COLORS.primary[0], COLORS.primary[1], COLORS.primary[2]);
doc.setFont("helvetica", "bold");
doc.setFontSize(8.5);
doc.text("EXECUTIVE POLICY STATEMENT", margin + 14, p1Y + 6.5);

doc.setTextColor(COLORS.textDark[0], COLORS.textDark[1], COLORS.textDark[2]);
doc.setFont("helvetica", "normal");
doc.setFontSize(7.5);
const execTeaser =
  "This executive proposal establishes a modernized, defensible, and NABH-compliant performance management architecture for ACME Hospital. By seamlessly embedding the Annual Confidential Report (ACR/APAR) within the ACME ERP Assessments module, the institution synthesizes objective empirical metrics (biometric muster attendance and rolling monthly CBT clinical examination scores) with structured managerial appraisals. This framework establishes complete statutory transparency, mitigates legal appraisal risks, eliminates favoritism, and provides an audited foundation for salary increments and clinical promotions.";
doc.text(doc.splitTextToSize(execTeaser, contentWidth - 28), margin + 14, p1Y + 12);

p1Y += 46;

// Sign-off / Endorsement Blocks
doc.setFont("helvetica", "bold");
doc.setFontSize(7.5);
doc.setTextColor(COLORS.primary[0], COLORS.primary[1], COLORS.primary[2]);
doc.text("EXECUTIVE ENDORSEMENTS & DOCUMENT GOVERNANCE", margin + 12, p1Y);

p1Y += 5;
const signWidth = (contentWidth - 24 - 12) / 4;
const signTitles = [
  { role: "HEAD OF HUMAN RESOURCES", name: "Author / Operational Lead" },
  { role: "MEDICAL SUPERINTENDENT", name: "Clinical Governance Head" },
  { role: "CHIEF FINANCIAL OFFICER", name: "Fiscal & Payroll Controller" },
  { role: "MANAGING DIRECTOR", name: "Board Executive Approver" },
];

signTitles.forEach((s, idx) => {
  const sx = margin + 12 + idx * (signWidth + 4);
  doc.setDrawColor(COLORS.border[0], COLORS.border[1], COLORS.border[2]);
  doc.setLineWidth(0.3);
  doc.rect(sx, p1Y, signWidth, 22);

  doc.setDrawColor(COLORS.textMuted[0], COLORS.textMuted[1], COLORS.textMuted[2]);
  doc.line(sx + 3, p1Y + 14, sx + signWidth - 3, p1Y + 14);

  doc.setTextColor(COLORS.primary[0], COLORS.primary[1], COLORS.primary[2]);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.2);
  doc.text(s.role, sx + signWidth / 2, p1Y + 17, { align: "center" });

  doc.setTextColor(COLORS.textMuted[0], COLORS.textMuted[1], COLORS.textMuted[2]);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(5.8);
  doc.text(s.name, sx + signWidth / 2, p1Y + 20, { align: "center" });
});

renderFooter(1, 10);

// ===========================================================================
// PAGE 2: STRATEGIC CONTEXT, REGULATORY MANDATE & ROI
// ===========================================================================
doc.addPage();
renderHeader("STRATEGIC CONTEXT & INSTITUTIONAL VALUE", "Modernizing Hospital Performance Management", 2);

let p2Y = 28;

// Section 1: Executive Background
p2Y = renderSectionBanner("1. Strategic Rationale & Healthcare Modernization", "INSTITUTIONAL IMPERATIVE", p2Y);

const p2Text1 =
  "In modern tertiary hospital administration, conventional unstructured performance reviews suffer from chronic cognitive biases: recency bias, halo/horns effects, and subjective departmental favoritism. For healthcare institutions accredited by the National Accreditation Board for Hospitals & Healthcare Providers (NABH), annual performance evaluation is not merely an HR routine; it is a foundational patient safety and statutory governance requirement (HRM.2 & HRM.3).";
doc.setTextColor(COLORS.textDark[0], COLORS.textDark[1], COLORS.textDark[2]);
doc.setFont("helvetica", "normal");
doc.setFontSize(7.6);
doc.text(doc.splitTextToSize(p2Text1, contentWidth), margin, p2Y);
p2Y += 12;

// Comparison Table: Legacy Reviews vs ACME ERP ACR
autoTable(doc, {
  startY: p2Y,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Evaluation Dimension", "Legacy Paper / Unstructured Review", "Modern ACME ERP Integrated ACR"]],
  body: [
    ["Empirical Objectivity", "Zero quantitative data; reliance on manager memory.", "25% composite score auto-calculated from CBT exams & muster."],
    ["Clinical Competency", "Vague impressions without rubric definitions.", "Explicit 10-point rubrics on infection control, 6 rights, and triage."],
    ["Confidential Integrity", "Integrity remarks often blurred with general feedback.", "Isolated, legally privileged integrity certification (Beyond Doubt / Doubtful)."],
    ["Legal & Due Process", "Adverse remarks hidden or abruptly delivered during firing.", "Strict 15-day disclosure window under Supreme Court APAR principles."],
    ["Payroll Synchronicity", "Manual, error-prone spreadsheets prone to lobbying.", "Direct API trigger into payroll for annual increment recommendations."],
  ],
  styles: { fontSize: 7, cellPadding: 1.8, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.primary, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
  columnStyles: { 0: { fontStyle: "bold", width: 40 }, 1: { width: 70 }, 2: { width: 72 } },
});

// @ts-ignore
p2Y = (doc as any).lastAutoTable.finalY + 6;

// Section 2: Four Core Strategic Pillars (Infographic Cards)
p2Y = renderSectionBanner("2. The Four Pillars of the ACME Hospital ACR Architecture", "SYSTEM PILLARS", p2Y);

const pillarW = (contentWidth - 6) / 2;
const pillarH = 26;

const p2Pillars = [
  {
    title: "Pillar A: Objective Empirical Linkage",
    subtitle: "25% Evidence-Based Weightage",
    desc: "ACME ERP aggregates monthly rolling CBT examination scores (1.5 pts) and biometric muster attendance (1.0 pt), penalizing unauthorized absences. Eliminates personal prejudice from the baseline.",
    color: COLORS.primary,
    bg: COLORS.primaryLight,
  },
  {
    title: "Pillar B: Cadre-Specific Clinical Rubrics",
    subtitle: "Contextual Professional Standards",
    desc: "Replaces generic corporate forms with 4 dedicated hospital rubrics (Doctors, Nurses, Paramedical/Lab, Support). Each cadre is appraised against observable healthcare delivery standards.",
    color: COLORS.secondary,
    bg: COLORS.secondaryLight,
  },
  {
    title: "Pillar C: Two-Tier Confidential Governance",
    subtitle: "Checks & Balances Protocol",
    desc: "Sequential appraisal by the immediate Department Incharge (Reporting Officer) and the Medical Superintendent / HR Head (Reviewing Officer). Moderates departmental score inflation.",
    color: COLORS.purple,
    bg: COLORS.purpleBg,
  },
  {
    title: "Pillar D: Closed-Loop HR & Payroll Integration",
    subtitle: "Actionable Operational Outcomes",
    desc: "Final grades seamlessly control salary increments, promotion eligibility rosters, and automatically extract individual skill deficits into the Annual Hospital Training Needs Calendar (TNA).",
    color: COLORS.success,
    bg: COLORS.successBg,
  },
];

p2Pillars.forEach((p, idx) => {
  const col = idx % 2;
  const row = Math.floor(idx / 2);
  const cx = margin + col * (pillarW + 6);
  const cy = p2Y + row * (pillarH + 3.5);

  doc.setFillColor(p.bg[0], p.bg[1], p.bg[2]);
  doc.setDrawColor(p.color[0], p.color[1], p.color[2]);
  doc.setLineWidth(0.4);
  doc.roundedRect(cx, cy, pillarW, pillarH, 1.2, 1.2, "FD");

  doc.setFillColor(p.color[0], p.color[1], p.color[2]);
  doc.rect(cx, cy, 2.5, pillarH, "F");

  doc.setTextColor(p.color[0], p.color[1], p.color[2]);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text(p.title, cx + 5, cy + 5);

  doc.setTextColor(COLORS.textMuted[0], COLORS.textMuted[1], COLORS.textMuted[2]);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.8);
  doc.text(p.subtitle, cx + 5, cy + 9.5);

  doc.setTextColor(COLORS.textDark[0], COLORS.textDark[1], COLORS.textDark[2]);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.8);
  doc.text(doc.splitTextToSize(p.desc, pillarW - 8), cx + 5, cy + 14);
});

p2Y += 2 * (pillarH + 3.5) + 4;

// Section 3: Return on Investment (ROI) & Governance Table
p2Y = renderSectionBanner("3. Return on Investment (ROI) for Hospital Leadership", "EXECUTIVE VALUE", p2Y);

autoTable(doc, {
  startY: p2Y,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Executive Stakeholder", "Key Pain Point Resolved", "Measurable Operational & Financial ROI"]],
  body: [
    ["Medical Director / MS", "Inability to identify deteriorating clinical skills.", "Early detection of clinical knowledge gaps; 100% audit-ready NABH compliance."],
    ["Chief Financial Officer (CFO)", "Arbitrary increment demands and runaway payroll.", "Merit-driven payroll inflation; increments strictly tied to verified clinical value."],
    ["Head of Human Resources", "Time-consuming annual paper chases & friction.", "85% reduction in appraisal turnaround time; 100% digital audit trails."],
    ["Clinical HODs / Incharges", "Uncomfortable confrontation over subjective ratings.", "Clear objective evidence shields managers from accusations of personal bias."],
  ],
  styles: { fontSize: 6.8, cellPadding: 1.6, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.primary, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
  columnStyles: { 0: { fontStyle: "bold", width: 45 }, 1: { width: 65 }, 2: { width: 72 } },
});

renderFooter(2, 10);

// ===========================================================================
// PAGE 3: HOSPITAL CADRES & GOVERNANCE HIERARCHY
// ===========================================================================
doc.addPage();
renderHeader("HOSPITAL CADRE SCOPE & GOVERNANCE HIERARCHY", "Cadre Definitions, Reporting Lines & Operational Scope", 3);

let p3Y = 28;

p3Y = renderSectionBanner("1. Scope Definition: Hospital Personnel Only", "EXCLUSION MANDATE", p3Y);

// Callout Box emphasizing exclusion of ACON
doc.setFillColor(COLORS.dangerBg[0], COLORS.dangerBg[1], COLORS.dangerBg[2]);
doc.setDrawColor(COLORS.danger[0], COLORS.danger[1], COLORS.danger[2]);
doc.setLineWidth(0.4);
doc.roundedRect(margin, p3Y, contentWidth, 14, 1.2, 1.2, "FD");

doc.setTextColor(COLORS.danger[0], COLORS.danger[1], COLORS.danger[2]);
doc.setFont("helvetica", "bold");
doc.setFontSize(7.8);
doc.text("EXECUTIVE SCOPE BOUNDARY: NURSING COLLEGE (ACON) EXCLUDED", margin + 4, p3Y + 5);

doc.setTextColor(COLORS.textDark[0], COLORS.textDark[1], COLORS.textDark[2]);
doc.setFont("helvetica", "normal");
doc.setFontSize(7);
const scopeNote =
  "As explicitly approved, this ACR/APAR system excludes the College of Nursing (ACON). Academic teaching faculty, INC curriculum tracking, and student semester duties are omitted. This policy applies strictly to active hospital clinical, diagnostic, and administrative staff.";
doc.text(doc.splitTextToSize(scopeNote, contentWidth - 8), margin + 4, p3Y + 9.5);

p3Y += 18;

// Section 2: Hospital Cadres & Reviewing Officer Hierarchy
p3Y = renderSectionBanner("2. Hospital Cadre Directory & Review Hierarchy", "ORGANIZATIONAL MAPPING", p3Y);

autoTable(doc, {
  startY: p3Y,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Cadre Classification", "Job Roles Covered", "Reporting Officer (Level 1)", "Reviewing Officer (Level 2)"]],
  body: [
    [
      "Cadre 1: Clinical Nursing\n(Inpatient, Emergency, OT)",
      "Staff Nurses, Senior Staff Nurses, In-Charges, OT Nurses, ICU Nurses, Emergency Triage Nurses",
      "Ward Sister / Shift In-Charge /\nOT Nursing Supervisor",
      "Nursing Superintendent (NS) /\nMedical Superintendent (MS)",
    ],
    [
      "Cadre 2: Medical Officers &\nClinical Residents",
      "Resident Medical Officers (RMOs), Duty Medical Officers, Clinical Registrars, Junior Consultants",
      "Department Clinical HOD /\nSenior Specialty Consultant",
      "Medical Superintendent (MS) /\nMedical Director",
    ],
    [
      "Cadre 3: Paramedical, Pharmacy\n& Allied Diagnostics",
      "Medical Lab Technicians, Chief/Dispensing Pharmacists, Radiology Techs, OT Technicians, CSSD Leads",
      "Chief Pharmacist / Lab In-Charge /\nRadiology HOD / OT Lead",
      "Operations Head /\nMedical Superintendent",
    ],
    [
      "Cadre 4: Hospital Administration\n& Frontline Support",
      "OPD/IPD Billing Clerks, Cashiers, Patient Care Coordinators, Front Desk, Housekeeping Leads",
      "Section Head / Accounts Manager /\nFront Office Lead",
      "Head of Human Resources /\nManaging Director",
    ],
  ],
  styles: { fontSize: 6.8, cellPadding: 2, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.primary, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
  columnStyles: { 0: { fontStyle: "bold", width: 44 }, 1: { width: 56 }, 2: { width: 42 }, 3: { width: 40 } },
});

// @ts-ignore
p3Y = (doc as any).lastAutoTable.finalY + 6;

// Section 3: Statutory Rules of Supervision & Conflict Resolution
p3Y = renderSectionBanner("3. Governance Rules on Supervision & Reporting Officers", "ADMINISTRATIVE RULES", p3Y);

autoTable(doc, {
  startY: p3Y,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Statutory Rule", "Operational Definition", "System Guard in ACME ERP"]],
  body: [
    [
      "The 90-Day Minimum Rule",
      "A Reporting Officer must have continuously supervised the staff member for at least 90 calendar days during the appraisal year.",
      "ERP validates supervisor assignment dates. If < 90 days, the dossier auto-escalates to the previous supervisor or HOD.",
    ],
    [
      "Mid-Year Transfer Rule",
      "If a staff nurse or RMO worked across two departments (e.g., 6 months ICU, 6 months OT), dual assessments are recorded.",
      "The system generates two split-part dossiers weighted proportionately to months served in each department.",
    ],
    [
      "Conflict of Interest Rule",
      "A supervisor cannot appraise immediate blood relatives or spouses, nor self-appraise their own supervisor dossier.",
      "Automated familial relationship conflict check bypasses the officer and re-routes directly to the Medical Superintendent.",
    ],
    [
      "Non-Submission Forfeiture",
      "If a staff member fails to submit Part II (Self-Appraisal) within the 15-day window, their right to self-input is forfeited.",
      "ERP automatically transitions the record to 'Force Forwarded to Reporting' with a note: 'Self-Appraisal Forfeited'.",
    ],
  ],
  styles: { fontSize: 6.8, cellPadding: 1.8, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.secondary, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
  columnStyles: { 0: { fontStyle: "bold", width: 40 }, 1: { width: 70 }, 2: { width: 72 } },
});

renderFooter(3, 10);

// ===========================================================================
// PAGE 4: THE 5-STAGE APPRAISAL LIFECYCLE & PROCESS MAP
// ===========================================================================
doc.addPage();
renderHeader("THE 5-STAGE APPRAISAL LIFECYCLE & PROCESS MAP", "Swimlane Workflow, SLA Timelines & Process Mechanics", 4);

let p4Y = 28;

p4Y = renderSectionBanner("1. End-to-End Visual Workflow Swimlane", "SWIMLANE ARCHITECTURE", p4Y);

// 5-Step Process Visual Flow
const flowW = (contentWidth - 8) / 5;
const flowH = 34;

const flowSteps = [
  { step: "PHASE 01", title: "AUTO-POPULATE", actor: "ACME ERP Engine", desc: "Auto-aggregates annual CBT average, muster attendance %, leaves & LOP days.", color: COLORS.secondary, bg: COLORS.secondaryLight },
  { step: "PHASE 02", title: "SELF-APPRAISAL", actor: "Staff Member", desc: "Records duties summary, key clinical achievements, shortfalls & training needs.", color: COLORS.primary, bg: COLORS.primaryLight },
  { step: "PHASE 03", title: "REPORTING EVAL", actor: "Dept Incharge / HOD", desc: "Scores 5-point cadre rubric, records confidential integrity & increment fitness.", color: COLORS.warning, bg: COLORS.warningBg },
  { step: "PHASE 04", title: "REVIEWING EVAL", actor: "MS / HR Head", desc: "Executive moderation, bell-curve reconciliation, counter-signature & seal.", color: COLORS.purple, bg: COLORS.purpleBg },
  { step: "PHASE 05", title: "DISCLOSURE & SEAL", actor: "Employee & HR", desc: "15-day window to accept or appeal adverse marks; sealed archival PDF generated.", color: COLORS.success, bg: COLORS.successBg },
];

flowSteps.forEach((s, idx) => {
  const fx = margin + idx * (flowW + 2);
  const fy = p4Y;

  doc.setFillColor(s.bg[0], s.bg[1], s.bg[2]);
  doc.setDrawColor(s.color[0], s.color[1], s.color[2]);
  doc.setLineWidth(0.4);
  doc.roundedRect(fx, fy, flowW, flowH, 1.2, 1.2, "FD");

  doc.setFillColor(s.color[0], s.color[1], s.color[2]);
  doc.roundedRect(fx + 2, fy + 2, flowW - 4, 4.5, 0.6, 0.6, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.2);
  doc.text(s.step, fx + flowW / 2, fy + 5.2, { align: "center" });

  doc.setTextColor(s.color[0], s.color[1], s.color[2]);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.8);
  doc.text(s.title, fx + flowW / 2, fy + 10.5, { align: "center" });

  doc.setTextColor(COLORS.textMuted[0], COLORS.textMuted[1], COLORS.textMuted[2]);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.8);
  doc.text(`[${s.actor}]`, fx + flowW / 2, fy + 14, { align: "center" });

  doc.setTextColor(COLORS.textDark[0], COLORS.textDark[1], COLORS.textDark[2]);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.2);
  doc.text(doc.splitTextToSize(s.desc, flowW - 4), fx + 2, fy + 18);

  if (idx < 4) {
    doc.setTextColor(COLORS.secondary[0], COLORS.secondary[1], COLORS.secondary[2]);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("›", fx + flowW + 0.3, fy + flowH / 2 + 1);
  }
});

p4Y += flowH + 6;

// Section 2: Detailed Workflow Specifications Table
p4Y = renderSectionBanner("2. Detailed Workflow Milestones, SLAs & Escalation Engine", "STATUTORY SCHEDULE", p4Y);

autoTable(doc, {
  startY: p4Y,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Appraisal Phase", "Primary Actor", "SLA Window", "Mandatory Action Items", "Automated System Guard / Escalation"]],
  body: [
    [
      "Phase 1: Pre-Cycle Setup & Auto-Pull",
      "HR Operations & ERP Engine",
      "01 Apr – 07 Apr\n(7 Days)",
      "• Verify reporting-reviewing hierarchy\n• Auto-calculate CBT avg & muster %\n• Generate draft ACR dossiers",
      "System flags staff with missing supervisors or < 90 days tenure for HR resolution.",
    ],
    [
      "Phase 2: Self-Appraisal Submission",
      "Hospital Staff Member",
      "08 Apr – 22 Apr\n(15 Days)",
      "• Enter summary of core duties\n• List major achievements / audits\n• Note constraints & training needs",
      "Daily email/SMS reminders on Day 10, 12, 14. Hard auto-lock on Day 15; forfeits self-input.",
    ],
    [
      "Phase 3: Reporting Officer Appraisal",
      "Dept Incharge / Clinical HOD",
      "23 Apr – 07 May\n(15 Days)",
      "• Score 5-point cadre clinical rubric\n• Complete confidential integrity box\n• Record increment recommendation",
      "Reminders at Day 7 & Day 12. If unsubmitted by Day 15, auto-escalates to Medical Superintendent.",
    ],
    [
      "Phase 4: Reviewing Officer Sign-off",
      "MS / HR Head /\nManaging Director",
      "08 May – 20 May\n(12 Days)",
      "• Review consistency of remarks\n• Moderate outlier / inflated scores\n• Sign off final score and grade",
      "Bell-curve validation dashboard highlights departments exceeding 15% 'Outstanding' cap.",
    ],
    [
      "Phase 5: Disclosure & Representation",
      "Staff Member & Appellate Comm.",
      "21 May – 05 Jun\n(15 Days)",
      "• Disclose final score to employee\n• Employee accepts or files appeal\n• Adjudication of grievances",
      "If no appeal filed within 15 days, dossier auto-seals permanently with digital hash.",
    ],
  ],
  styles: { fontSize: 6.5, cellPadding: 1.8, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.primary, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
  columnStyles: { 0: { fontStyle: "bold", width: 34 }, 1: { width: 30 }, 2: { width: 22 }, 3: { width: 50 }, 4: { width: 46 } },
});

renderFooter(4, 10);

// ===========================================================================
// PAGE 5: CADRE RUBRICS — NURSING & MEDICAL OFFICERS
// ===========================================================================
doc.addPage();
renderHeader("CADRE EVALUATION RUBRICS: NURSING & MEDICAL OFFICERS", "Behavioral Anchors, Indicators & Maximum Marks", 5);

let p5Y = 28;

p5Y = renderSectionBanner("1. Cadre 1: Clinical Nursing Personnel Rubric", "10.0 POINT SCALE", p5Y);

autoTable(doc, {
  startY: p5Y,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Dimension Code", "Clinical Competency Dimension", "Measurable Performance Indicators & Behavioral Standards", "Max"]],
  body: [
    [
      "NUR-DIM-01",
      "Aseptic Technique & Hospital\nInfection Control (HIC)",
      "100% adherence to WHO 5 Moments of Hand Hygiene; strict aseptic non-touch technique (ANTT); zero breach in catheter/central line care bundles; compliant sharp segregation.",
      "10.0",
    ],
    [
      "NUR-DIM-02",
      "Medication Safety &\nHigh-Alert Drug Guard (MOM)",
      "Flawless verification of 6 Rights of Medication; mandatory dual-sign-off on high-alert drugs (Insulin, Heparin, Concentrated KCl); zero unreported drug administration errors.",
      "10.0",
    ],
    [
      "NUR-DIM-03",
      "Bedside Empathy, Dignity &\nPatient Communication",
      "Consistently compassionate patient bedside manner; preserves patient privacy and dignity during bed baths/procedures; addresses family anxiety with patience and clarity.",
      "10.0",
    ],
    [
      "NUR-DIM-04",
      "Critical Care Alertness &\nEmergency Response (BLS/COP)",
      "Early recognition of deteriorating patient vitals using NEWS (National Early Warning Score); rapid Code Blue activation; active, calm participation in CPR chest compressions.",
      "10.0",
    ],
    [
      "NUR-DIM-05",
      "Nursing Documentation &\nSBAR Shift Handover",
      "Timely, accurate charting of intake/output, medication administration records (eMAR); structured SBAR (Situation-Background-Assessment-Recommendation) shift handover.",
      "10.0",
    ],
  ],
  styles: { fontSize: 6.8, cellPadding: 1.8, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.primary, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
  columnStyles: { 0: { fontStyle: "bold", width: 25 }, 1: { fontStyle: "bold", width: 44 }, 2: { width: 98 }, 3: { width: 15, halign: "center" } },
});

// @ts-ignore
p5Y = (doc as any).lastAutoTable.finalY + 6;

p5Y = renderSectionBanner("2. Cadre 2: Medical Officers & Clinical Residents Rubric", "10.0 POINT SCALE", p5Y);

autoTable(doc, {
  startY: p5Y,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Dimension Code", "Clinical Competency Dimension", "Measurable Performance Indicators & Behavioral Standards", "Max"]],
  body: [
    [
      "MED-DIM-01",
      "Diagnostic Acumen & Emergency\nTriage Stabilization",
      "Rapid triage and accurate differential diagnosis in Emergency/IPD; prompt bedside resuscitation; early and appropriate specialist consultant escalation.",
      "10.0",
    ],
    [
      "MED-DIM-02",
      "Standard Treatment Protocols &\nAntibiotic Stewardship",
      "Strict compliance with hospital STGs (Standard Treatment Guidelines); judicious prescription of reserve antibiotics; compliance with surgical antibiotic prophylaxis timing.",
      "10.0",
    ],
    [
      "MED-DIM-03",
      "Patient Attendant Counseling &\nBio-Ethical Compassion",
      "Empathetic, clear communication of prognosis; thorough informed consent documentation; handling critical and palliative discussions without evasiveness.",
      "10.0",
    ],
    [
      "MED-DIM-04",
      "Medical Documentation &\nDischarge Summary TAT",
      "Legible, comprehensive daily SOAP progress notes; discharge summaries finalized within < 2 hours of consultant discharge order; accurate death summaries.",
      "10.0",
    ],
    [
      "MED-DIM-05",
      "Clinical Governance, Audits &\nPeer Collaboration",
      "Active attendance and presentation in Mortality/Morbidity (M&M) reviews; compliance with incident reporting (Sentinel/Near-miss); collaborative team rapport with nursing staff.",
      "10.0",
    ],
  ],
  styles: { fontSize: 6.8, cellPadding: 1.8, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.secondary, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
  columnStyles: { 0: { fontStyle: "bold", width: 25 }, 1: { fontStyle: "bold", width: 44 }, 2: { width: 98 }, 3: { width: 15, halign: "center" } },
});

renderFooter(5, 10);

// ===========================================================================
// PAGE 6: CADRE RUBRICS — PARAMEDICAL & HOSPITAL ADMIN
// ===========================================================================
doc.addPage();
renderHeader("CADRE EVALUATION RUBRICS: PARAMEDICAL & ADMIN", "Behavioral Anchors, Indicators & Maximum Marks", 6);

let p6Y = 28;

p6Y = renderSectionBanner("1. Cadre 3: Paramedical, Pharmacy & Allied Diagnostics Rubric", "10.0 POINT SCALE", p6Y);

autoTable(doc, {
  startY: p6Y,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Dimension Code", "Technical Competency Dimension", "Measurable Performance Indicators & Behavioral Standards", "Max"]],
  body: [
    [
      "PAR-DIM-01",
      "Test Turnaround Time (TAT) &\nCritical Panic Alerts",
      "Adherence to sample processing TAT benchmarks (< 60 mins routine, < 20 mins stat); immediate telephone intimation of panic values with read-back verification.",
      "10.0",
    ],
    [
      "PAR-DIM-02",
      "Machine Calibration, Quality\nControl (QC) & Maintenance",
      "Diligent running and plotting of daily Levey-Jennings (LJ) controls; calibration of analyzers/imaging equipment; proactive logging and reporting of equipment downtime.",
      "10.0",
    ],
    [
      "PAR-DIM-03",
      "Bio-Medical Waste Segregation &\nHospital Safety Protocols",
      "Flawless segregation of bio-waste into color-coded bins; strict adherence to radiation shielding (TLD badge protocols in Radiology); chemical spill protocol readiness.",
      "10.0",
    ],
    [
      "PAR-DIM-04",
      "Inventory Vigilance, FEFO/FIFO\n& Cold Chain Integrity",
      "Strict FEFO (First-Expiry-First-Out) dispensing in Pharmacy; twice-daily recording of 2°C–8°C refrigerator logs for vaccines/reagents; zero unreported expired stock.",
      "10.0",
    ],
    [
      "PAR-DIM-05",
      "Phlebotomy Care & Inter-\nDepartmental Coordination",
      "Painless, sterile blood collection with two-patient-identifier verification; courteous and rapid turnaround for urgent OT and ICU statutory sample requisitions.",
      "10.0",
    ],
  ],
  styles: { fontSize: 6.8, cellPadding: 1.8, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.primary, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
  columnStyles: { 0: { fontStyle: "bold", width: 25 }, 1: { fontStyle: "bold", width: 44 }, 2: { width: 98 }, 3: { width: 15, halign: "center" } },
});

// @ts-ignore
p6Y = (doc as any).lastAutoTable.finalY + 6;

p6Y = renderSectionBanner("2. Cadre 4: Frontline Hospital Administration & Billing Rubric", "10.0 POINT SCALE", p6Y);

autoTable(doc, {
  startY: p6Y,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Dimension Code", "Operational Competency Dimension", "Measurable Performance Indicators & Behavioral Standards", "Max"]],
  body: [
    [
      "ADM-DIM-01",
      "Billing Accuracy, Insurance Pre-\nAuth & Cash Reconciliation",
      "Zero billing errors in package tariffs; rapid TPA insurance pre-authorization turnaround; daily zero-variance cash reconciliation at shift handover.",
      "10.0",
    ],
    [
      "ADM-DIM-02",
      "Patient Grievance De-escalation\n& Front Desk Courtesies",
      "Professional, polite conflict resolution with agitated patient attendants; rapid dispute resolution TAT; maintaining a courteous, service-oriented posture at reception.",
      "10.0",
    ],
    [
      "ADM-DIM-03",
      "Shift Punctuality, 24/7 Roster\nDiscipline & Emergency Relief",
      "Strict punctuality across rotational 24/7 hospital shifts; prompt reporting for emergency duty relief during mass-casualty or high-occupancy surges.",
      "10.0",
    ],
    [
      "ADM-DIM-04",
      "Interdepartmental Workflow\n& Handover Coordination",
      "Seamless communication between Front Desk, TPA Desk, Inpatient Wards, Discharge Lounge, and Pharmacy; zero delayed patient handovers.",
      "10.0",
    ],
    [
      "ADM-DIM-05",
      "Patient Data Confidentiality &\nStatutory Record Integrity",
      "Strict safeguarding of patient medical data and billing records; zero unauthorized leakage of VIP/MLC clinical information; compliance with NABH record security.",
      "10.0",
    ],
  ],
  styles: { fontSize: 6.8, cellPadding: 1.8, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.secondary, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
  columnStyles: { 0: { fontStyle: "bold", width: 25 }, 1: { fontStyle: "bold", width: 44 }, 2: { width: 98 }, 3: { width: 15, halign: "center" } },
});

renderFooter(6, 10);

// ===========================================================================
// PAGE 7: SCORING ENGINE & BELL-CURVE GOVERNANCE
// ===========================================================================
doc.addPage();
renderHeader("SCORING ENGINE & BELL-CURVE GOVERNANCE", "Mathematical Synthesis, Grade Distribution & Quota Controls", 7);

let p7Y = 28;

p7Y = renderSectionBanner("1. The Composite 10.0-Point Scoring Algorithm", "MATHEMATICAL FORMULA", p7Y);

// Formula Box
doc.setFillColor(COLORS.primaryLight[0], COLORS.primaryLight[1], COLORS.primaryLight[2]);
doc.setDrawColor(COLORS.primary[0], COLORS.primary[1], COLORS.primary[2]);
doc.setLineWidth(0.5);
doc.roundedRect(margin, p7Y, contentWidth, 24, 1.5, 1.5, "FD");

doc.setTextColor(COLORS.primary[0], COLORS.primary[1], COLORS.primary[2]);
doc.setFont("helvetica", "bold");
doc.setFontSize(9.5);
doc.text("FINAL ACR COMPOSITE SCORE (10.0) = S_objective (2.5) + S_reporting (5.0) + S_reviewing (2.5)", margin + 6, p7Y + 7);

doc.setTextColor(COLORS.textDark[0], COLORS.textDark[1], COLORS.textDark[2]);
doc.setFont("helvetica", "normal");
doc.setFontSize(7.2);
const formBreakdown =
  "1. Objective Empirical Component (2.5 Pts) = CBT Rolling Examination Average (1.5 Pts) + Biometric Muster Attendance (1.0 Pt)\n" +
  "2. Reporting Officer Assessment (5.0 Pts) = [Sum of 5 Cadre Rubric Ratings / 50] × 5.0\n" +
  "3. Reviewing Officer Assessment (2.5 Pts) = [Reviewing Officer Moderation Rating / 10] × 2.5";
doc.text(formBreakdown, margin + 6, p7Y + 12);

p7Y += 28;

// Objective Data Formula Table
autoTable(doc, {
  startY: p7Y,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Empirical Sub-Component", "Weight", "Data Source in ACME ERP", "Mathematical Scoring Rule & Thresholds"]],
  body: [
    [
      "Rolling Monthly CBT Exam Average",
      "1.5 Pts",
      "Assessment Module\n(exam_attempts table)",
      "Score = (Annual Average CBT % / 100) × 1.5\n• >= 85% CBT Avg = Full 1.50 Pts\n• 70% – 84% = 1.20 Pts  |  < 60% = 0.50 Pts",
    ],
    [
      "Biometric Muster Attendance %",
      "1.0 Pt",
      "HR Attendance Module\n(attendance & leaves)",
      "• Attendance >= 95% = 1.0 Pt  |  90% - 94.9% = 0.8 Pt\n• 80% - 89.9% = 0.5 Pt  |  < 80% = 0.0 Pt\n• Penalty: Deduct 0.20 Pts per unauthorized LOP day",
    ],
  ],
  styles: { fontSize: 6.8, cellPadding: 1.8, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.secondary, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
  columnStyles: { 0: { fontStyle: "bold", width: 44 }, 1: { width: 18, halign: "center" }, 2: { width: 42 }, 3: { width: 78 } },
});

// @ts-ignore
p7Y = (doc as any).lastAutoTable.finalY + 6;

// Performance Benchmark Bands
p7Y = renderSectionBanner("2. Performance Benchmark Bands & Institutional Actions", "BENCHMARK MATRIX", p7Y);

autoTable(doc, {
  startY: p7Y,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Final Score Band", "Grade Descriptor", "Institutional Action & Impact on Payroll", "Statutory Due Process"]],
  body: [
    [
      "9.00 – 10.00",
      "OUTSTANDING",
      "Eligible for Accelerated Salary Increment (10–12%) and fast-track clinical promotion ranking.",
      "Mandatory written justification by HOD and MS; reviewed by MD.",
    ],
    [
      "7.00 – 8.99",
      "VERY GOOD",
      "Eligible for Standard Annual Salary Increment (7–8%) and routine promotion eligibility roster.",
      "Standard executive sign-off; standard disclosure to employee.",
    ],
    [
      "5.00 – 6.99",
      "GOOD",
      "Eligible for Standard Annual Salary Increment (5%); meets baseline healthcare standards.",
      "Disclosed to employee; non-adverse.",
    ],
    [
      "4.00 – 4.99",
      "FAIR / NEEDS REMEDIATION",
      "Annual increment withheld; enrolled in mandatory 3-month targeted clinical remediation program.",
      "Mandatory formal disclosure; employee given 15 days to represent.",
    ],
    [
      "< 4.00",
      "ADVERSE / UNSATISFACTORY",
      "Zero increment; probation extended; clinical privileges suspended or re-credentialing triggered.",
      "Mandatory formal adverse disclosure; summons to Medical Staff Committee.",
    ],
  ],
  styles: { fontSize: 6.8, cellPadding: 1.8, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.primary, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
  columnStyles: { 0: { fontStyle: "bold", width: 28 }, 1: { fontStyle: "bold", width: 34 }, 2: { width: 70 }, 3: { width: 50 } },
});

// @ts-ignore
p7Y = (doc as any).lastAutoTable.finalY + 6;

// Executive Bell-Curve Quota Controls
p7Y = renderSectionBanner("3. Executive Bell-Curve Quota Management", "PREVENTING GRADE INFLATION", p7Y);

autoTable(doc, {
  startY: p7Y,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Grade Descriptor", "Target Institutional Quota Cap", "Enforcement Engine Rule in ACME ERP"]],
  body: [
    ["OUTSTANDING (9.0–10.0)", "Maximum 15% of Department Personnel", "System soft-blocks submission if Outstanding exceeds 15% without MS override."],
    ["VERY GOOD (7.0–8.99)", "Recommended 50% to 60% of Personnel", "Standard normal distribution band for competent healthcare workforce."],
    ["GOOD (5.0–6.99)", "Recommended 20% to 25% of Personnel", "Staff requiring minor developmental coaching."],
    ["FAIR / ADVERSE (< 5.0)", "Expected 5% to 10% of Personnel", "Enforces rigorous clinical standards; triggers HR remediation pipeline."],
  ],
  styles: { fontSize: 6.8, cellPadding: 1.6, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.purple, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
  columnStyles: { 0: { fontStyle: "bold", width: 44 }, 1: { width: 56 }, 2: { width: 82 } },
});

renderFooter(7, 10);

// ===========================================================================
// PAGE 8: CONFIDENTIAL INTEGRITY & DUE PROCESS
// ===========================================================================
doc.addPage();
renderHeader("CONFIDENTIAL INTEGRITY & STATUTORY DUE PROCESS", "Integrity Protocols, Adverse Remarks & 15-Day Appellate Rights", 8);

let p8Y = 28;

p8Y = renderSectionBanner("1. The Confidential Integrity Box Protocol", "LEGAL PRIVILEGE", p8Y);

const p8Text1 =
  "In healthcare administration, professional integrity extends beyond financial honesty to include clinical record integrity, narcotic drug reconciliation, zero falsification of patient vitals, and ethical conduct toward vulnerable patients. The Integrity Assessment in the ACR dossier is strictly confidential and permanently shielded from general view.";
doc.setTextColor(COLORS.textDark[0], COLORS.textDark[1], COLORS.textDark[2]);
doc.setFont("helvetica", "normal");
doc.setFontSize(7.4);
doc.text(doc.splitTextToSize(p8Text1, contentWidth), margin, p8Y);
p8Y += 12;

autoTable(doc, {
  startY: p8Y,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Integrity Classification", "Operational Definition & Evidence Standard", "Administrative & Payroll Outcome"]],
  body: [
    [
      "BEYOND DOUBT\n(Certified Clean)",
      "Officer has maintained absolute moral and clinical integrity. Zero complaints or disciplinary infractions on record.",
      "Full integrity clearance. Standard promotion and increment eligibility proceed.",
    ],
    [
      "SINCE INTEGRITY IS DOUBTFUL,\nREPORT IS ATTACHED",
      "Substantiated suspicion or ongoing inquiry regarding: theft of hospital property, narcotic diversion, falsified medical records, or gross negligence.",
      "Salary increment immediately held. Report auto-forwarded directly to Managing Director and Internal Disciplinary Board.",
    ],
    [
      "NOT OBSERVED FOR\nSUFFICIENT DURATION",
      "Supervisor has overseen the candidate for less than 90 days. Officer cannot conscientiously comment on character.",
      "Integrity assessment falls back to the previous supervisor or the Medical Superintendent.",
    ],
  ],
  styles: { fontSize: 6.8, cellPadding: 2, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.primary, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
  columnStyles: { 0: { fontStyle: "bold", width: 45 }, 1: { width: 75 }, 2: { width: 62 } },
});

// @ts-ignore
p8Y = (doc as any).lastAutoTable.finalY + 6;

p8Y = renderSectionBanner("2. Statutory Due Process & The 15-Day Representation Window", "APAR LEGAL COMPLIANCE", p8Y);

const p8Text2 =
  "Under landmark constitutional jurisprudence established by the Supreme Court of India (Dev Dutt v. Union of India), withholding an employee's appraisal grade while using it to deny promotion or increment violates the principles of natural justice. Modern APAR governance mandates full disclosure of the numerical grade and non-confidential remarks, paired with a mandatory right to formal representation.";
doc.setTextColor(COLORS.textDark[0], COLORS.textDark[1], COLORS.textDark[2]);
doc.setFont("helvetica", "normal");
doc.setFontSize(7.4);
doc.text(doc.splitTextToSize(p8Text2, contentWidth), margin, p8Y);
p8Y += 12;

// Due process steps table
autoTable(doc, {
  startY: p8Y,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Appellate Stage", "Timeline SLA", "Action Items & Legal Requirements", "System Enforcement in ACME ERP"]],
  body: [
    [
      "1. Electronic Disclosure",
      "Day 0 (Post Review)",
      "Employee receives formal notification of final composite score, sub-scores, and qualitative feedback.",
      "Integrity remarks and privileged management deliberations remain strictly masked.",
    ],
    [
      "2. Representation Window",
      "15 Calendar Days",
      "Employee may submit a formal, evidence-backed appeal through the ERP portal against adverse remarks.",
      "Portal displays active countdown timer; form auto-locks at midnight on the 15th calendar day.",
    ],
    [
      "3. Appellate Committee Review",
      "Within 20 Days",
      "Appellate Committee (MD, MS, Head of HR) reviews the appeal, calls for logs, and interviews HOD.",
      "System records appellate hearing minutes, score modifications, or formal dismissal of appeal.",
    ],
    [
      "4. Final Archival Sealing",
      "Immediate Post-Appeal",
      "Final modified or upheld score is locked. No further administrative appeals permitted for that cycle.",
      "Generates permanent cryptographic hash and signed archival PDF dossier.",
    ],
  ],
  styles: { fontSize: 6.8, cellPadding: 1.8, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.danger, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
  columnStyles: { 0: { fontStyle: "bold", width: 35 }, 1: { width: 25 }, 2: { width: 66 }, 3: { width: 56 } },
});

renderFooter(8, 10);

// ===========================================================================
// PAGE 9: CLOSED-LOOP HR, PAYROLL & TRAINING INTEGRATION
// ===========================================================================
doc.addPage();
renderHeader("CLOSED-LOOP HR, PAYROLL & HOSPITAL TRAINING INTEGRATION", "Direct API Hooks into Payroll, Career Rosters & Training Calendars", 9);

let p9Y = 28;

p9Y = renderSectionBanner("1. Direct Integration with Monthly Payroll & Annual Increments", "PAYROLL PIPELINE", p9Y);

const p9Text1 =
  "In conventional hospital administration, HR must manually transcribe appraisal grades into spreadsheets for Accounts, introducing reconciliation errors and lobbying. ACME ERP implements an automated, audited API pipeline between the Assessments module and the Payroll engine (server/routes/payroll.ts).";
doc.setTextColor(COLORS.textDark[0], COLORS.textDark[1], COLORS.textDark[2]);
doc.setFont("helvetica", "normal");
doc.setFontSize(7.4);
doc.text(doc.splitTextToSize(p9Text1, contentWidth), margin, p9Y);
p9Y += 10;

autoTable(doc, {
  startY: p9Y,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Final ACR Score Band", "Integrity Status", "Annual Increment Impact", "Payroll Pipeline Action in ACME ERP"]],
  body: [
    ["Outstanding (9.00 – 10.00)", "Beyond Doubt", "Merit Increment (10% to 12% on Basic)", "System flags employee in payroll roster for Executive Bonus / Accelerated Grade."],
    ["Very Good (7.00 – 8.99)", "Beyond Doubt", "Standard Increment (7% to 8% on Basic)", "Auto-enables standard annual salary increment on the July payroll processing cycle."],
    ["Good (5.00 – 6.99)", "Beyond Doubt", "Standard Baseline Increment (5% on Basic)", "Auto-enables baseline increment; notifies employee of good performance."],
    ["Fair (4.00 – 4.99)", "Beyond Doubt", "Increment Withheld (0%)", "Increment blocked; system routes employee to mandatory 90-day clinical re-audit."],
    ["Any Score (< 5.00)", "Any", "Increment Withheld (0%)", "Payroll lock placed; flags employee for administrative inquiry / PIP."],
    ["Any Score", "Doubtful", "INCREMENT FROZEN (0%)", "HARD LOCK on payroll increment. Requires Managing Director written unlock code."],
  ],
  styles: { fontSize: 6.8, cellPadding: 1.8, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.primary, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
  columnStyles: { 0: { fontStyle: "bold", width: 40 }, 1: { fontStyle: "bold", width: 28 }, 2: { width: 50 }, 3: { width: 64 } },
});

// @ts-ignore
p9Y = (doc as any).lastAutoTable.finalY + 6;

p9Y = renderSectionBanner("2. Automated Training Needs Analysis (TNA) for NABH Calendar", "CLOSING SKILL DEFICITS", p9Y);

const p9Text2 =
  "A major compliance mandate under NABH HRM Chapter is maintaining an evidence-based Annual Training Calendar derived from identified employee skill gaps. The ACR system auto-extracts low scores (< 7.0 on specific rubric dimensions) and self-identified training requests into the hospital's central Training Management queue.";
doc.setTextColor(COLORS.textDark[0], COLORS.textDark[1], COLORS.textDark[2]);
doc.setFont("helvetica", "normal");
doc.setFontSize(7.4);
doc.text(doc.splitTextToSize(p9Text2, contentWidth), margin, p9Y);
p9Y += 10;

autoTable(doc, {
  startY: p9Y,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Rubric Dimension Flagged", "Cadre Affected", "Trigger Threshold", "Automated Action in Hospital Training Calendar"]],
  body: [
    ["Infection Control (HIC-01)", "Clinical Nursing", "Score < 6.0 / 10.0", "Mandatory enrollment in 4-hour hands-on ANTT & Central Line Care Workshop."],
    ["Medication Safety (MOM-02)", "Clinical Nursing", "Score < 7.0 / 10.0", "Mandatory refresher on High-Alert Drugs & Double-Sign-off Protocol."],
    ["Emergency Triage (MED-01)", "Medical Officers", "Score < 6.0 / 10.0", "Mandatory simulation lab re-certification in Advanced Cardiac Life Support (ACLS)."],
    ["Critical Values (PAR-01)", "Paramedical / Lab", "Score < 7.0 / 10.0", "Audit of panic-call logbooks and mandatory re-training on read-back documentation."],
    ["Billing Accuracy (ADM-01)", "Hospital Admin", "Score < 7.0 / 10.0", "Refresher on TPA tariff packages and cash reconciliation internal audit controls."],
  ],
  styles: { fontSize: 6.8, cellPadding: 1.8, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.secondary, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
  columnStyles: { 0: { fontStyle: "bold", width: 44 }, 1: { width: 34 }, 2: { width: 30 }, 3: { width: 74 } },
});

renderFooter(9, 10);

// ===========================================================================
// PAGE 10: TECHNICAL ARCHITECTURE & IMPLEMENTATION ROADMAP
// ===========================================================================
doc.addPage();
renderHeader("TECHNICAL ARCHITECTURE & IMPLEMENTATION ROADMAP", "Database Architecture, Security, 6-Phase Rollout & Executive Sign-off", 10);

let p10Y = 28;

p10Y = renderSectionBanner("1. Technical Database Schema & Field-Level Security", "SYSTEM ARCHITECTURE", p10Y);

autoTable(doc, {
  startY: p10Y,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Table Name", "PostgreSQL Storage Schema", "Key Relational Entities & Data Managed", "Confidentiality & Access Guard"]],
  body: [
    ["acr_cycles", "skill_assessment (or acr)", "Appraisal financial year, start/end dates, cut-offs, cycle status", "HR Admin / System Admin only"],
    ["acr_templates", "skill_assessment (or acr)", "Cadre rubric definitions, 5 dimensions, behavioral weights, indicators", "HR Admin / Medical Superintendent"],
    ["staff_acr_evaluations", "skill_assessment (or acr)", "Master dossier, auto-populated CBT/muster, self-appraisal, scores, grades", "Role-based field masking (Strict RBAC)"],
    ["acr_representations", "skill_assessment (or acr)", "Employee appeals, supporting documents, appellate committee minutes", "Appraising Officer, MD, MS, HR Head"],
  ],
  styles: { fontSize: 6.8, cellPadding: 1.6, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.primary, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
  columnStyles: { 0: { fontStyle: "bold", width: 40 }, 1: { width: 36 }, 2: { width: 66 }, 3: { width: 40 } },
});

// @ts-ignore
p10Y = (doc as any).lastAutoTable.finalY + 6;

p10Y = renderSectionBanner("2. 6-Phase Implementation Gantt Roadmap", "ROLLOUT TIMELINE", p10Y);

autoTable(doc, {
  startY: p10Y,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Phase", "Implementation Workstream", "Duration", "Key Deliverables & Milestones"]],
  body: [
    ["Phase 1", "Schema Migration & DDL Runner", "Weeks 1–2", "Create database tables in skill_assessment schema; seed 4 hospital cadre templates."],
    ["Phase 2", "Auto-Data Engine & Backend API", "Weeks 2–3", "Build acr-engine.ts to auto-aggregate CBT and muster attendance; build Hono API routes."],
    ["Phase 3", "Frontend UI in /assessments", "Weeks 3–5", "Develop Staff Self-Appraisal wizard, Reporting Officer inbox, Reviewing moderation panel."],
    ["Phase 4", "HOD Orientation & Pilot Testing", "Week 6", "Conduct 30-min briefings for HODs; pilot live appraisal with ICU and Emergency nursing staff."],
    ["Phase 5", "Hospital-Wide Annual Rollout", "Weeks 7–10", "Initiate full FY 2026-27 annual cycle across all clinical, diagnostic, and admin departments."],
    ["Phase 6", "Payroll Integration & Archival", "Weeks 11–12", "Execute API sync to payroll.ts for salary increments; generate signed, QR-stamped PDFs."],
  ],
  styles: { fontSize: 6.8, cellPadding: 1.6, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.secondary, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
  columnStyles: { 0: { fontStyle: "bold", width: 22 }, 1: { fontStyle: "bold", width: 46 }, 2: { width: 22 }, 3: { width: 92 } },
});

// @ts-ignore
p10Y = (doc as any).lastAutoTable.finalY + 6;

// Executive Sign-off Block
p10Y = renderSectionBanner("3. Executive Board Decision & Authorization", "FORMAL SIGN-OFF", p10Y);

doc.setFillColor(COLORS.bgLight[0], COLORS.bgLight[1], COLORS.bgLight[2]);
doc.setDrawColor(COLORS.border[0], COLORS.border[1], COLORS.border[2]);
doc.setLineWidth(0.4);
doc.roundedRect(margin, p10Y, contentWidth, 36, 1.5, 1.5, "FD");

doc.setTextColor(COLORS.textDark[0], COLORS.textDark[1], COLORS.textDark[2]);
doc.setFont("helvetica", "bold");
doc.setFontSize(7.5);
doc.text("EXECUTIVE RESOLUTION FOR IMPLEMENTATION APPROVAL:", margin + 4, p10Y + 5.5);

doc.setFont("helvetica", "normal");
doc.setFontSize(6.8);
const signOffText =
  "The Executive Leadership Committee hereby approves the adoption and integration of the Annual Confidential Report (ACR/APAR) system into the ACME ERP Assessments module for all Hospital Personnel (excluding ACON) effective FY 2026-2027. The Head of HR and Medical Superintendent are authorized to commence Phase 1 technical deployment immediately.";
doc.text(doc.splitTextToSize(signOffText, contentWidth - 8), margin + 4, p10Y + 10.5);

// Dual signature lines
const s1X = margin + 10;
const s2X = pageWidth - margin - 60;
const sY = p10Y + 28;

doc.setDrawColor(COLORS.textMuted[0], COLORS.textMuted[1], COLORS.textMuted[2]);
doc.setLineWidth(0.4);
doc.line(s1X, sY, s1X + 50, sY);
doc.line(s2X, sY, s2X + 50, sY);

doc.setTextColor(COLORS.primary[0], COLORS.primary[1], COLORS.primary[2]);
doc.setFont("helvetica", "bold");
doc.setFontSize(6.5);
doc.text("MEDICAL SUPERINTENDENT", s1X + 25, sY + 4, { align: "center" });
doc.text("Date: ____ / ____ / 2026", s1X + 25, sY + 7, { align: "center" });

doc.text("MANAGING DIRECTOR / BOARD", s2X + 25, sY + 4, { align: "center" });
doc.text("Date: ____ / ____ / 2026", s2X + 25, sY + 7, { align: "center" });

renderFooter(10, 10);

// ===========================================================================
// Save Document to Disk
// ===========================================================================
const outputDir = path.resolve(process.cwd(), "docs");
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

const outputPath = path.join(outputDir, "ACR_Executive_Appraisal_Report_10_Pages.pdf");
const pdfBytes = doc.output("arraybuffer");
fs.writeFileSync(outputPath, Buffer.from(pdfBytes));

console.log(`Successfully generated 10-Page Executive ACR Report at: ${outputPath} (${pdfBytes.byteLength} bytes, 10 pages)`);
