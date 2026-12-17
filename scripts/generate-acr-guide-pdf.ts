import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import * as fs from "fs";
import * as path from "path";

// ---------------------------------------------------------------------------
// Document Setup & Constants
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

// Color Palette
const COLORS = {
  primary: [26, 54, 93],       // Navy Blue (#1A365D)
  primaryLight: [235, 244, 255], // Ice Blue
  secondary: [13, 148, 136],   // Teal (#0D9488)
  secondaryLight: [240, 253, 250],
  textDark: [30, 41, 59],      // Slate 800
  textMuted: [100, 116, 139],  // Slate 500
  border: [203, 213, 225],     // Slate 300
  bgLight: [248, 250, 252],    // Slate 50
  cardBg: [255, 255, 255],
  success: [16, 185, 129],     // Emerald
  successBg: [236, 253, 245],
  warning: [217, 119, 6],      // Amber
  warningBg: [254, 243, 199],
  danger: [225, 29, 72],       // Rose
  dangerBg: [255, 241, 242],
  purple: [124, 58, 237],      // Violet
  purpleBg: [245, 243, 255],
};

// Helper: Header on Every Page
function renderHeader(title: string, subtitle: string, pageNum: number) {
  // Top brand band
  doc.setFillColor(COLORS.primary[0], COLORS.primary[1], COLORS.primary[2]);
  doc.rect(0, 0, pageWidth, 12, "F");

  // Accent line
  doc.setFillColor(COLORS.secondary[0], COLORS.secondary[1], COLORS.secondary[2]);
  doc.rect(0, 12, pageWidth, 1.5, "F");

  // Header Title
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text("ACME HOSPITAL & RESEARCH CENTRE  •  HR & CLINICAL GOVERNANCE", margin, 7.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.text("NABH ACCREDITED HEALTHCARE ORGANIZATION", pageWidth - margin, 7.5, { align: "right" });

  // Sub-header block
  if (pageNum > 1) {
    doc.setTextColor(COLORS.textDark[0], COLORS.textDark[1], COLORS.textDark[2]);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text(title, margin, 20);

    doc.setTextColor(COLORS.textMuted[0], COLORS.textMuted[1], COLORS.textMuted[2]);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.text(subtitle, margin, 24);

    doc.setDrawColor(COLORS.border[0], COLORS.border[1], COLORS.border[2]);
    doc.setLineWidth(0.3);
    doc.line(margin, 26, pageWidth - margin, 26);
  }
}

// Helper: Footer on Every Page
function renderFooter(pageNum: number, totalPages: number) {
  const y = pageHeight - 8;
  doc.setDrawColor(COLORS.border[0], COLORS.border[1], COLORS.border[2]);
  doc.setLineWidth(0.3);
  doc.line(margin, y - 3, pageWidth - margin, y - 3);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(COLORS.textMuted[0], COLORS.textMuted[1], COLORS.textMuted[2]);
  doc.text("Confidential — For Internal Hospital HR & Department Heads Only  |  ACR-APAR Operational Framework v1.0", margin, y);

  doc.setFont("helvetica", "bold");
  doc.text(`Page ${pageNum} of ${totalPages}`, pageWidth - margin, y, { align: "right" });
}

// Helper: Section Banner
function renderSectionBanner(title: string, badgeText: string, yPos: number): number {
  doc.setFillColor(COLORS.primary[0], COLORS.primary[1], COLORS.primary[2]);
  doc.roundedRect(margin, yPos, contentWidth, 7.5, 1.2, 1.2, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text(title.toUpperCase(), margin + 3.5, yPos + 5.2);

  if (badgeText) {
    const badgeWidth = doc.getTextWidth(badgeText) + 5;
    const badgeX = pageWidth - margin - badgeWidth - 2.5;
    doc.setFillColor(COLORS.secondary[0], COLORS.secondary[1], COLORS.secondary[2]);
    doc.roundedRect(badgeX, yPos + 1.2, badgeWidth, 5, 0.8, 0.8, "F");
    doc.setFontSize(6.5);
    doc.text(badgeText, badgeX + badgeWidth / 2, yPos + 4.6, { align: "center" });
  }

  return yPos + 10;
}

// ---------------------------------------------------------------------------
// PAGE 1: COVER & EXECUTIVE SUMMARY
// ---------------------------------------------------------------------------
renderHeader("ACR OPERATIONAL FRAMEWORK", "Annual Confidential Report Guide", 1);

// Big Title Card
let curY = 18;
doc.setFillColor(COLORS.bgLight[0], COLORS.bgLight[1], COLORS.bgLight[2]);
doc.setDrawColor(COLORS.border[0], COLORS.border[1], COLORS.border[2]);
doc.setLineWidth(0.4);
doc.roundedRect(margin, curY, contentWidth, 38, 2, 2, "FD");

// Title text
doc.setTextColor(COLORS.primary[0], COLORS.primary[1], COLORS.primary[2]);
doc.setFont("helvetica", "bold");
doc.setFontSize(16);
doc.text("ACME HOSPITAL — ASSESSMENTS MODULE", margin + 6, curY + 10);

doc.setTextColor(COLORS.secondary[0], COLORS.secondary[1], COLORS.secondary[2]);
doc.setFont("helvetica", "bold");
doc.setFontSize(12);
doc.text("Annual Confidential Report (ACR / APAR) Integration Blueprint", margin + 6, curY + 17);

doc.setTextColor(COLORS.textDark[0], COLORS.textDark[1], COLORS.textDark[2]);
doc.setFont("helvetica", "normal");
doc.setFontSize(8.5);
const introText =
  "A comprehensive HR and Clinical Governance guide detailing the end-to-end integration of the Annual Confidential Report (ACR) system into ACME ERP. Designed strictly for Hospital Operations (Doctors, Nursing, Paramedics, Support) to standardize annual appraisals, link objective CBT/attendance data, and govern promotion & increment eligibility.";
doc.text(doc.splitTextToSize(introText, contentWidth - 12), margin + 6, curY + 23);

// Meta strip
doc.setFillColor(COLORS.primaryLight[0], COLORS.primaryLight[1], COLORS.primaryLight[2]);
doc.rect(margin, curY + 31, contentWidth, 7, "F");
doc.setTextColor(COLORS.primary[0], COLORS.primary[1], COLORS.primary[2]);
doc.setFont("helvetica", "bold");
doc.setFontSize(7.5);
doc.text("SCOPE: HOSPITAL PERSONNEL ONLY (EXCLUDING ACON)", margin + 6, curY + 35.5);
doc.text("TARGET AUDIENCE: HR, MEDICAL SUPERINTENDENT, HODs", pageWidth - margin - 6, curY + 35.5, { align: "right" });

curY += 42;

// Infographic: 4 Core Pillars of Hospital ACR
curY = renderSectionBanner("1. Core Pillars of the Hospital ACR System", "NABH HRM COMPLIANT", curY);

const cardWidth = (contentWidth - 6) / 2;
const cardHeight = 22;

const pillars = [
  {
    title: "1. Objective Empirical Linkage",
    desc: "Auto-aggregates annual CBT theoretical exam scores, NABH skill competency averages, and biometric muster attendance to eliminate subjective bias.",
    color: COLORS.primary,
    bgColor: COLORS.primaryLight,
  },
  {
    title: "2. Cadre-Specific Clinical Rubrics",
    desc: "Dedicated 10-point evaluation rubrics tailored for Doctors (RMOs/Specialists), Clinical Nurses, Paramedical/Lab Techs, and Hospital Administration.",
    color: COLORS.secondary,
    bgColor: COLORS.secondaryLight,
  },
  {
    title: "3. Dual-Tier Confidential Governance",
    desc: "Sequential evaluation: Department Incharge (Reporting Officer) followed by Medical Superintendent / HR Head (Reviewing Officer) with integrity clearance.",
    color: COLORS.purple,
    bgColor: COLORS.purpleBg,
  },
  {
    title: "4. Payroll & Statutory Integration",
    desc: "Final numerical grade and integrity certification directly feed annual salary increment recommendations, promotion lists, and targeted training needs.",
    color: COLORS.success,
    bgColor: COLORS.successBg,
  },
];

pillars.forEach((p, idx) => {
  const col = idx % 2;
  const row = Math.floor(idx / 2);
  const cx = margin + col * (cardWidth + 6);
  const cy = curY + row * (cardHeight + 4);

  doc.setFillColor(p.bgColor[0], p.bgColor[1], p.bgColor[2]);
  doc.setDrawColor(p.color[0], p.color[1], p.color[2]);
  doc.setLineWidth(0.4);
  doc.roundedRect(cx, cy, cardWidth, cardHeight, 1.5, 1.5, "FD");

  // Indicator pill
  doc.setFillColor(p.color[0], p.color[1], p.color[2]);
  doc.rect(cx, cy, 2.5, cardHeight, "F");

  doc.setTextColor(p.color[0], p.color[1], p.color[2]);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text(p.title, cx + 5, cy + 5.5);

  doc.setTextColor(COLORS.textDark[0], COLORS.textDark[1], COLORS.textDark[2]);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.2);
  doc.text(doc.splitTextToSize(p.desc, cardWidth - 8), cx + 5, cy + 10);
});

curY += 2 * (cardHeight + 4) + 4;

// Infographic: 5-Stage Appraisal Flowchart
curY = renderSectionBanner("2. Visual Workflow: The 5-Stage Appraisal Lifecycle", "PROCESS MAP", curY);

const stepWidth = (contentWidth - 8) / 5;
const stepHeight = 34;

const steps = [
  { num: "01", title: "AUTO-POPULATE", subtitle: "ERP Engine", desc: "Aggregates CBT, leaves & biometric attendance stats", color: COLORS.secondary, bg: COLORS.secondaryLight },
  { num: "02", title: "SELF-APPRAISAL", subtitle: "Staff Member", desc: "Records duties, key achievements, bottlenecks & training needs", color: COLORS.primary, bg: COLORS.primaryLight },
  { num: "03", title: "REPORTING", subtitle: "HOD / In-charge", desc: "Scores 5-point cadre rubric, integrity & fitness recommendation", color: COLORS.warning, bg: COLORS.warningBg },
  { num: "04", title: "REVIEWING", subtitle: "MS / HR Head", desc: "Reviews remarks, arbitrates score adjustments, final grade seal", color: COLORS.purple, bg: COLORS.purpleBg },
  { num: "05", title: "DISCLOSURE", subtitle: "Employee & HR", desc: "15-day representation window, increment trigger, PDF archive", color: COLORS.success, bg: COLORS.successBg },
];

steps.forEach((s, idx) => {
  const sx = margin + idx * (stepWidth + 2);
  const sy = curY;

  doc.setFillColor(s.bg[0], s.bg[1], s.bg[2]);
  doc.setDrawColor(s.color[0], s.color[1], s.color[2]);
  doc.setLineWidth(0.4);
  doc.roundedRect(sx, sy, stepWidth, stepHeight, 1.2, 1.2, "FD");

  // Step Number Header
  doc.setFillColor(s.color[0], s.color[1], s.color[2]);
  doc.roundedRect(sx + 2, sy + 2, 7, 5, 0.6, 0.6, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.5);
  doc.text(s.num, sx + 5.5, sy + 5.5, { align: "center" });

  doc.setTextColor(s.color[0], s.color[1], s.color[2]);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.text(s.title, sx + 10.5, sy + 5.5);

  doc.setTextColor(COLORS.textMuted[0], COLORS.textMuted[1], COLORS.textMuted[2]);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.5);
  doc.text(`[${s.subtitle}]`, sx + 2.5, sy + 11.5);

  doc.setTextColor(COLORS.textDark[0], COLORS.textDark[1], COLORS.textDark[2]);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.4);
  doc.text(doc.splitTextToSize(s.desc, stepWidth - 4), sx + 2.5, sy + 16);

  // Draw connecting arrow if not last step
  if (idx < 4) {
    doc.setTextColor(COLORS.secondary[0], COLORS.secondary[1], COLORS.secondary[2]);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text("›", sx + stepWidth + 0.3, sy + stepHeight / 2 + 1);
  }
});

curY += stepHeight + 5;

// Summary Table: Annual Timeline & Deadlines
autoTable(doc, {
  startY: curY,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Appraisal Phase", "Responsible Stakeholder", "Statutory Target Window", "System Action & Guard"]],
  body: [
    ["1. Pre-Appraisal Setup", "HR Operations", "01 Apr – 07 Apr", "Cycle initialized; system generates draft dossiers with biometric/CBT pulls."],
    ["2. Self-Appraisal Submission", "Hospital Staff Member", "08 Apr – 22 Apr (15 Days)", "Form locks on deadline; unsubmitted drafts escalate to HOD with warning."],
    ["3. Reporting Officer Appraisal", "Dept Incharge / HOD", "23 Apr – 07 May (15 Days)", "Scores cadre rubrics; confidential integrity certificate selection."],
    ["4. Reviewing Officer Sign-Off", "Medical Superintendent / HR Head", "08 May – 20 May (12 Days)", "Executive moderation; checks bell-curve distribution; signs final score."],
    ["5. Disclosure & Representation", "Staff & Appellate Committee", "21 May – 05 Jun (15 Days)", "Disclosed to employee; 15-day window to accept or submit appeal."],
  ],
  styles: { fontSize: 7, cellPadding: 1.8, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.primary, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
});

renderFooter(1, 3);

// ---------------------------------------------------------------------------
// PAGE 2: HOSPITAL CADRES, REPORTING HIERARCHY & CADRE RUBRICS
// ---------------------------------------------------------------------------
doc.addPage();
renderHeader("HOSPITAL CADRES & EVALUATION RUBRICS", "Detailed Cadre Mapping and Performance Dimensions", 2);

curY = 30;

// Section: Hospital Cadres & Hierarchy Table
curY = renderSectionBanner("3. Hospital Cadres & Reviewing Officer Hierarchy", "ORGANIZATIONAL MAPPING", curY);

autoTable(doc, {
  startY: curY,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Cadre Classification", "Staff Roles Included", "Designated Reporting Officer", "Designated Reviewing Officer"]],
  body: [
    [
      "1. Clinical Nursing Personnel",
      "Staff Nurses, ICU / OT / Emergency Nurses, Ward Sisters",
      "Ward Sister / Shift In-Charge / OT Nursing Supervisor",
      "Nursing Superintendent (NS) / Medical Superintendent",
    ],
    [
      "2. Medical Officers & Specialists",
      "RMOs, Duty Medical Officers, Registrars, Junior Consultants",
      "Clinical Department HOD / Senior Consultant",
      "Medical Superintendent (MS) / Medical Director",
    ],
    [
      "3. Paramedical & Allied Diagnostics",
      "Laboratory Techs, Pharmacists, Radiology Techs, OT Technicians",
      "Chief Pharmacist / Laboratory In-Charge / OT Lead",
      "Operations Head / Medical Superintendent",
    ],
    [
      "4. Front Office, Billing & Support",
      "OPD/IPD Billing Staff, Cashiers, Front Desk, Housekeeping Leads",
      "Section Head / Accounts Manager / Front Office Lead",
      "HR Head / Managing Director",
    ],
  ],
  styles: { fontSize: 7.2, cellPadding: 2.2, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.primary, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
});

// @ts-ignore
curY = (doc as any).lastAutoTable.finalY + 6;

// Section: The 4 Cadre Rubrics Breakdown
curY = renderSectionBanner("4. Cadre-Specific Rubric Parameters (1.0 to 10.0 Scale)", "SCORING CRITERIA", curY);

autoTable(doc, {
  startY: curY,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Cadre", "Dimension", "Key Evaluation Indicators & Observable Behaviors", "Max Score"]],
  body: [
    // Clinical Nursing
    ["Clinical Nursing", "Aseptic & Infection Control", "Hand hygiene compliance, PPE protocol, central-line care bundle, sharp disposal.", "10.0"],
    ["Clinical Nursing", "Medication Safety", "Strict adherence to the 6 Rights of medication, double-check on high-alert drugs.", "10.0"],
    ["Clinical Nursing", "Bedside Empathy & Manners", "Compassionate patient interaction, patient dignity, active listening to family distress.", "10.0"],
    ["Clinical Nursing", "Emergency & Critical Care", "Code Blue promptness, early identification of deteriorating vitals (NEWS score).", "10.0"],
    ["Clinical Nursing", "Documentation & Handover", "Accuracy of SBAR shift handover, fluid balance chart completion, real-time EHR notes.", "10.0"],

    // Medical Officers
    ["Medical Officers", "Diagnostic & Emergency Triage", "Rapid bedside clinical judgment, emergency stabilization, timely specialist escalation.", "10.0"],
    ["Medical Officers", "Treatment & Antibiotic Guard", "Compliance with hospital STGs, adherence to restricted antibiotic stewardship.", "10.0"],
    ["Medical Officers", "Attendant Counseling & Ethics", "Transparent communication regarding prognosis, informed consent diligence, empathy.", "10.0"],
    ["Medical Officers", "Documentation & Discharge TAT", "Completeness of daily SOAP progress notes, timely and accurate discharge summaries.", "10.0"],
    ["Medical Officers", "Clinical Governance & Audits", "Active participation in mortality/morbidity reviews, clinical audit follow-ups.", "10.0"],

    // Paramedical / Lab / Pharmacy
    ["Paramedical & Lab", "Test Turnaround Time (TAT)", "Adherence to lab sample processing TAT benchmarks, immediate critical value alerts.", "10.0"],
    ["Paramedical & Lab", "Quality Control & Calibration", "Diligent running of daily controls, maintenance of calibration logs, downtime logging.", "10.0"],
    ["Paramedical & Lab", "Bio-Medical Waste & Safety", "Color-coded waste segregation compliance, chemical/radiation hazard precautions.", "10.0"],
    ["Paramedical & Lab", "Inventory & Expiry Vigilance", "FEFO/FIFO dispensing, cold chain monitoring (2°C-8°C log books), zero-stockout reports.", "10.0"],
    ["Paramedical & Lab", "Interdepartmental Support", "Responsiveness to clinical ward stat requisitions, courteous sample collection.", "10.0"],

    // Front Office & Admin
    ["Hospital Admin", "Billing Accuracy & Cash Audit", "Zero calculation error, timely package billing, prompt clearance, zero handover variance.", "10.0"],
    ["Hospital Admin", "Patient Grievance Handling", "Polite and calm de-escalation of attendant grievances, rapid dispute resolution TAT.", "10.0"],
    ["Hospital Admin", "Shift Discipline & Attendance", "Punctuality in 24/7 hospital shift rosters, availability for emergency relief duty.", "10.0"],
    ["Hospital Admin", "Interdepartmental Coordination", "Coordination between TPA/Insurance, Cash counter, Nursing wards, and Pharmacy.", "10.0"],
    ["Hospital Admin", "Statutory & Records Security", "Confidential handling of patient billing data, compliance with NABH record norms.", "10.0"],
  ],
  styles: { fontSize: 6.6, cellPadding: 1.5, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.secondary, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
});

renderFooter(2, 3);

// ---------------------------------------------------------------------------
// PAGE 3: SCORING FORMULA, INTEGRITY APPRAISAL & PAYROLL INTEGRATION
// ---------------------------------------------------------------------------
doc.addPage();
renderHeader("SCORING MECHANICS & PAYROLL INTEGRATION", "Mathematical Formulation, Confidential Integrity & Actionable HR Roadmap", 3);

curY = 30;

// Section: Integrated Scoring Formula
curY = renderSectionBanner("5. The Integrated Hybrid Scoring Formula", "10.0 POINT COMPOSITE", curY);

// Formula Box
doc.setFillColor(COLORS.primaryLight[0], COLORS.primaryLight[1], COLORS.primaryLight[2]);
doc.setDrawColor(COLORS.primary[0], COLORS.primary[1], COLORS.primary[2]);
doc.setLineWidth(0.5);
doc.roundedRect(margin, curY, contentWidth, 20, 1.5, 1.5, "FD");

doc.setTextColor(COLORS.primary[0], COLORS.primary[1], COLORS.primary[2]);
doc.setFont("helvetica", "bold");
doc.setFontSize(10);
doc.text("FINAL ACR SCORE (10.0) = OBJECTIVE DATA (2.5) + REPORTING (5.0) + REVIEWING (2.5)", margin + 6, curY + 6.5);

doc.setTextColor(COLORS.textDark[0], COLORS.textDark[1], COLORS.textDark[2]);
doc.setFont("helvetica", "normal");
doc.setFontSize(7.5);
const formulaExplanation =
  "• Objective Empirical Data (Max 2.5 pts): CBT Exam Average (1.5 pts) + Biometric Attendance % (1.0 pt, with LOP penalty)\n" +
  "• Reporting Officer Assessment (Max 5.0 pts): Cadre Rubric Score (Normalized: Raw Score / 10 × 5.0)\n" +
  "• Reviewing Officer Assessment (Max 2.5 pts): Institutional Contribution, Leadership & Crisis Availability (Raw / 10 × 2.5)";
doc.text(formulaExplanation, margin + 6, curY + 11);

curY += 24;

// Two column breakdown: Benchmarks vs Integrity Box
const halfWidth = (contentWidth - 6) / 2;

// Left Box: Performance Benchmarks
doc.setFillColor(COLORS.bgLight[0], COLORS.bgLight[1], COLORS.bgLight[2]);
doc.setDrawColor(COLORS.border[0], COLORS.border[1], COLORS.border[2]);
doc.setLineWidth(0.4);
doc.roundedRect(margin, curY, halfWidth, 54, 1.5, 1.5, "FD");

doc.setFillColor(COLORS.primary[0], COLORS.primary[1], COLORS.primary[2]);
doc.roundedRect(margin, curY, halfWidth, 6.5, 1.5, 1.5, "F");
doc.setTextColor(255, 255, 255);
doc.setFont("helvetica", "bold");
doc.setFontSize(8);
doc.text("PERFORMANCE BENCHMARK GRADES", margin + 4, curY + 4.5);

const benchmarks = [
  { grade: "Outstanding (9.0 – 10.0)", impact: "Eligible for Accelerated Increment / Promotion; requires written justification.", color: COLORS.purple },
  { grade: "Very Good (7.0 – 8.9)", impact: "Eligible for Standard Annual Salary Increment & Regular Promotion.", color: COLORS.success },
  { grade: "Good (5.0 – 6.9)", impact: "Eligible for Standard Salary Increment; meets basic clinical standards.", color: COLORS.primary },
  { grade: "Fair (4.0 – 4.9)", impact: "Salary increment withheld; mandatory 3-month targeted remedial training.", color: COLORS.warning },
  { grade: "Adverse (< 4.0)", impact: "Triggers mandatory 15-day disclosure, review committee, probation extension.", color: COLORS.danger },
];

benchmarks.forEach((b, idx) => {
  const by = curY + 9 + idx * 8.8;
  doc.setTextColor(b.color[0], b.color[1], b.color[2]);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.2);
  doc.text(b.grade, margin + 4, by);

  doc.setTextColor(COLORS.textDark[0], COLORS.textDark[1], COLORS.textDark[2]);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.4);
  doc.text(doc.splitTextToSize(b.impact, halfWidth - 8), margin + 4, by + 3.4);
});

// Right Box: Confidential Integrity & Adverse Remarks
const rx = margin + halfWidth + 6;
doc.setFillColor(COLORS.bgLight[0], COLORS.bgLight[1], COLORS.bgLight[2]);
doc.setDrawColor(COLORS.border[0], COLORS.border[1], COLORS.border[2]);
doc.setLineWidth(0.4);
doc.roundedRect(rx, curY, halfWidth, 54, 1.5, 1.5, "FD");

doc.setFillColor(COLORS.danger[0], COLORS.danger[1], COLORS.danger[2]);
doc.roundedRect(rx, curY, halfWidth, 6.5, 1.5, 1.5, "F");
doc.setTextColor(255, 255, 255);
doc.setFont("helvetica", "bold");
doc.setFontSize(8);
doc.text("CONFIDENTIAL INTEGRITY & ADVERSE REMARKS", rx + 4, curY + 4.5);

const integrityPoints = [
  { title: "1. Integrity Certification", desc: "Reporting Officer must select: 'Beyond Doubt', 'Doubtful', or 'Not Observed (<3 mos)'. Hidden permanently from staff view." },
  { title: "2. Automatic Increment Hold", desc: "Any 'Doubtful' integrity flag automatically blocks annual salary increments in Payroll, initiating an internal administrative inquiry." },
  { title: "3. Mandatory Disclosure Rule", desc: "Under statutory APAR norms, any final grade < 5.0 or adverse note must be formally disclosed to the employee within 15 days." },
  { title: "4. 15-Day Representation Window", desc: "Employee has 15 calendar days to lodge an appeal with supporting evidence to the Appellate Committee (MD/MS/HR Head)." },
];

integrityPoints.forEach((ip, idx) => {
  const iy = curY + 9 + idx * 10.8;
  doc.setTextColor(COLORS.danger[0], COLORS.danger[1], COLORS.danger[2]);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.2);
  doc.text(ip.title, rx + 4, iy);

  doc.setTextColor(COLORS.textDark[0], COLORS.textDark[1], COLORS.textDark[2]);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.4);
  doc.text(doc.splitTextToSize(ip.desc, halfWidth - 8), rx + 4, iy + 3.4);
});

curY += 58;

// Section: Actionable Implementation Checklist for HR
curY = renderSectionBanner("6. HR Action Checklist for ACR Rollout", "NEXT STEPS", curY);

autoTable(doc, {
  startY: curY,
  margin: { left: margin, right: margin },
  theme: "grid",
  head: [["Step", "Action Item", "Responsible Role", "Module Impact & Output"]],
  body: [
    ["1", "Finalize Cadre Reviewers", "HR Operations", "Map each hospital staff member to their designated HOD & Reviewing Officer."],
    ["2", "Launch Appraisal Cycle", "HR Admin", "Set start/end dates, self-appraisal cut-off (15 days), and reporting deadlines."],
    ["3", "Auto-Aggregate Data", "ACME ERP Engine", "System compiles annual CBT exam scores, muster attendance % and leave records."],
    ["4", "HOD Appraisal Workshops", "Medical Superintendent", "Conduct a 30-min briefing for HODs on objective rubric scoring and integrity protocols."],
    ["5", "Payroll Increment Linking", "Accounts & HR", "Feed finalized ACR grades (>= 7.0) directly into the annual salary revision cycle."],
    ["6", "Generate Sealed PDF Dossiers", "System / Records", "Produce official, QR-stamped archival PDFs with dual counter-signatures."],
  ],
  styles: { fontSize: 6.8, cellPadding: 1.8, textColor: COLORS.textDark },
  headStyles: { fillColor: COLORS.primary, textColor: [255, 255, 255], fontStyle: "bold" },
  alternateRowStyles: { fillColor: COLORS.bgLight },
});

// Signature Strip at Bottom
// @ts-ignore
const finalTableY = (doc as any).lastAutoTable.finalY + 8;
if (finalTableY < pageHeight - 24) {
  doc.setDrawColor(COLORS.border[0], COLORS.border[1], COLORS.border[2]);
  doc.setLineWidth(0.3);
  doc.line(margin, finalTableY + 10, margin + 45, finalTableY + 10);
  doc.line(pageWidth - margin - 45, finalTableY + 10, pageWidth - margin, finalTableY + 10);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(COLORS.textMuted[0], COLORS.textMuted[1], COLORS.textMuted[2]);
  doc.text("PREPARED BY: HR HEAD", margin, finalTableY + 14);
  doc.text("APPROVED BY: MEDICAL SUPERINTENDENT", pageWidth - margin - 45, finalTableY + 14);
}

renderFooter(3, 3);

// ---------------------------------------------------------------------------
// Save Document to Disk
// ---------------------------------------------------------------------------
const outputDir = path.resolve(process.cwd(), "docs");
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}

const outputPath = path.join(outputDir, "ACR_Hospital_Assessment_Process_Guide.pdf");
const pdfBytes = doc.output("arraybuffer");
fs.writeFileSync(outputPath, Buffer.from(pdfBytes));

console.log(`Successfully generated ACR Guide PDF at: ${outputPath} (${pdfBytes.byteLength} bytes, 3 pages)`);
