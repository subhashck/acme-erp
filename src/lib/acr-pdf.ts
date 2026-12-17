import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  CATEGORY_LABELS,
  DEFAULT_ACR_SCORE_BLEND_WEIGHTS,
  GRADE_STYLES,
  computeCompositeAcrScoreClient,
  computeWeightedScoreClient,
  type AcrReport,
  type AcrScoreBlendWeights,
} from "../components/acr/AcrTypes";

export function exportAcrDossierPdf(
  report: AcrReport,
  cycleTitle: string,
  blendWeights: AcrScoreBlendWeights = DEFAULT_ACR_SCORE_BLEND_WEIGHTS
) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = 210;
  const margin = 14;

  // Header band
  doc.setFillColor(15, 23, 42); // Slate 900
  doc.rect(0, 0, pageWidth, 24, "F");
  doc.setFillColor(13, 148, 136); // Teal 600
  doc.rect(0, 24, pageWidth, 1.5, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("ANNUAL CONFIDENTIAL REPORT (ACR) DOSSIER", margin, 11);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`${report.entity}  •  ${cycleTitle}`, margin, 17.5);
  doc.text(`Ref: ${report.acrNumber}`, pageWidth - margin, 11, { align: "right" });
  doc.text(`Status: ${report.status.replaceAll("_", " ")}`, pageWidth - margin, 17.5, {
    align: "right",
  });

  // Employee & Hierarchy Metadata Table
  const isClinical = report.workflowTrack === "CLINICAL";
  const selfScore = computeWeightedScoreClient(report.scores, "self");
  const repScore = computeWeightedScoreClient(report.scores, "reporting");
  const nsScore = isClinical ? computeWeightedScoreClient(report.scores, "nursingSuper") : 0;
  const compositeScore = computeCompositeAcrScoreClient(report, blendWeights);
  const finalScore =
    report.msAdjustedScore !== null && report.msAdjustedScore !== undefined
      ? Number(report.msAdjustedScore)
      : report.gmAdjustedScore !== null && report.gmAdjustedScore !== undefined
        ? Number(report.gmAdjustedScore)
        : compositeScore;
  const finalGradeKey =
    (report.mdApprovedAt && report.mdFinalGrade !== "NA" ? report.mdFinalGrade : null) ||
    (report.msReviewedAt && report.msRecommendedGrade !== "NA" ? report.msRecommendedGrade : null) ||
    (report.gmReviewedAt && report.gmRecommendedGrade !== "NA" ? report.gmRecommendedGrade : null);
  const finalGradeMeta = finalGradeKey && finalGradeKey !== "NA" ? GRADE_STYLES[finalGradeKey] : null;

  autoTable(doc, {
    startY: 30,
    margin: { left: margin, right: margin },
    theme: "grid",
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold" },
    head: [["Employee Profile", "Appraisal & Governance Chain"]],
    body: [
      [
        `Name: ${report.employeeName} (${report.employeeCode})\nDesignation: ${report.designation}\nDepartment: ${report.departmentName}\nKPI Category: ${CATEGORY_LABELS[report.staffCategory] || report.staffCategory}`,
        `Reporting Officer: ${report.reportingOfficerName} (${report.reportingTitle})\nReviewing Officer: ${report.reviewingOfficerName}\nAccepting Authority: ${report.acceptingOfficerName}\nSelf: ${selfScore}%  |  Dept: ${repScore}%${isClinical ? `  |  NS: ${nsScore}%` : ""}  |  Composite: ${compositeScore}%  |  Final: ${finalScore}% (${finalGradeMeta?.shortLabel || "Pending"})`,
      ],
    ],
  });

  // Biometric & Leave Discipline
  const attPct =
    report.totalWorkingDays > 0
      ? Math.round((report.daysPresent / report.totalWorkingDays) * 100)
      : 0;
  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 5,
    margin: { left: margin, right: margin },
    theme: "grid",
    styles: { fontSize: 8.5, cellPadding: 2.5, halign: "center" },
    headStyles: { fillColor: [13, 148, 136], textColor: [255, 255, 255], fontStyle: "bold" },
    head: [
      [
        "Working Days",
        "Days Present",
        "Unapproved Absences",
        "Late Marks",
        "Approved Leave Days",
        "CBT Avg %",
      ],
    ],
    body: [
      [
        String(report.totalWorkingDays),
        `${report.daysPresent} (${attPct}%)`,
        String(report.unapprovedAbsences),
        String(report.lateMarksCount),
        String(report.approvedLeaveDays ?? 0),
        report.cbtAvgScore !== null && report.cbtAvgScore !== undefined
          ? `${report.cbtAvgScore}%`
          : "N/A",
      ],
    ],
  });

  // Part I: Self-Appraisal
  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 5,
    margin: { left: margin, right: margin },
    theme: "grid",
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold" },
    head: [["Part I: Employee Self-Appraisal & NABH Compliance", "Details"]],
    columnStyles: { 0: { cellWidth: 52, fontStyle: "bold" } },
    body: [
      ["Key Achievements & Contributions", report.keyAchievements || "—"],
      ["NABH / SOP / CME Trainings", report.nabhTrainingAttended || "—"],
      ["Challenges / Support Needed", report.challengesFaced || "—"],
      [
        "Self-Appraisal Submitted",
        report.selfSubmittedAt ? new Date(report.selfSubmittedAt).toLocaleString("en-IN") : "Pending",
      ],
    ],
  });

  // Part II: KPI Scoring Matrix (Self-Rating + Dept. In-Charge + Nursing Super Assessment)
  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 5,
    margin: { left: margin, right: margin },
    theme: "grid",
    styles: { fontSize: 8, cellPadding: 2.3 },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: "bold" },
    head: [
      isClinical
        ? ["KPI Section & Criterion", "Weight", "Self (/10)", "Dept. In-Charge (/10)", "Nursing Super (/10)", "Evaluator Remarks"]
        : ["KPI Section & Criterion", "Weight", "Self (/10)", "Dept. In-Charge (/10)", "Evaluator Remarks"],
    ],
    columnStyles: isClinical
      ? {
          1: { halign: "center", cellWidth: 14 },
          2: { halign: "center", cellWidth: 16 },
          3: { halign: "center", cellWidth: 24 },
          4: { halign: "center", cellWidth: 24 },
          5: { cellWidth: 42 },
        }
      : {
          1: { halign: "center", cellWidth: 16 },
          2: { halign: "center", cellWidth: 18 },
          3: { halign: "center", cellWidth: 26 },
          4: { cellWidth: 50 },
        },
    body: [
      ...report.scores.map((s) =>
        isClinical
          ? [
              `${s.criterionSection}: ${s.criterionTitle}`,
              `${s.weightage}%`,
              s.selfScore !== null && s.selfScore !== undefined ? String(s.selfScore) : "—",
              s.reportingScore !== null && s.reportingScore !== undefined ? String(s.reportingScore) : "—",
              s.nursingSuperScore !== null && s.nursingSuperScore !== undefined ? String(s.nursingSuperScore) : "—",
              s.evaluatorComment || "—",
            ]
          : [
              `${s.criterionSection}: ${s.criterionTitle}`,
              `${s.weightage}%`,
              s.selfScore !== null && s.selfScore !== undefined ? String(s.selfScore) : "—",
              s.reportingScore !== null && s.reportingScore !== undefined ? String(s.reportingScore) : "—",
              s.evaluatorComment || "—",
            ]
      ),
      isClinical
        ? [
            "Weighted Composite Score",
            "100%",
            `${selfScore}%`,
            `${repScore}%`,
            `${nsScore}%`,
            report.integrity ? `Integrity: ${report.integrity}` : "Confidential",
          ]
        : [
            "Weighted Composite Score",
            "100%",
            `${selfScore}%`,
            `${repScore}%`,
            report.integrity ? `Integrity: ${report.integrity}` : "Confidential",
          ],
    ],
  });

  // Part III & IV: Reporting, Clinical Chain, GM, MS & MD Assessment
  const governanceRows: Array<[string, string]> = [
    [
      `Dept. In-Charge Remarks\n(${report.reportingOfficerName})`,
      report.reportingRemarks || "Pending",
    ],
  ];

  if (report.workflowTrack === "CLINICAL") {
    governanceRows.push([
      `Nursing Supervisors\n(${report.nursingSuperOfficerName || "Nursing Supervisor"})`,
      `Decision: ${
        report.nursingSuperReviewedAt
          ? report.nursingSuperDecision || "Verified Competent"
          : report.nursingSuperDecision && report.nursingSuperDecision !== "NA" && report.nursingSuperDecision !== "Verified Competent"
            ? report.nursingSuperDecision
            : "Pending"
      }${
        report.nursingSuperScore !== null && report.nursingSuperScore !== undefined
          ? `  |  Score: ${report.nursingSuperScore}%`
          : ""
      }\nRemarks: ${report.nursingSuperRemarks || "—"}`,
    ]);
  }

  governanceRows.push(
    [
      "HR KPI Evaluation & Compliance\n(Parallel Review)",
      `HR KPI Score: ${report.hrWeightedScore !== null && report.hrWeightedScore !== undefined ? `${report.hrWeightedScore}%` : "Pending"}  |  Biometric Verified: ${report.hrBiometricVerified ? "Yes" : "No"}\nRemarks: ${report.hrRemarks || "—"}`,
    ],
    [
      `AGM Review\n(${report.agmOfficerName || "Assistant General Manager"})`,
      `Grade: ${report.agmReviewedAt && report.agmRecommendedGrade !== "NA" ? GRADE_STYLES[report.agmRecommendedGrade]?.label || report.agmRecommendedGrade : "Pending"}\nRemarks: ${report.agmRemarks || "—"}`,
    ],
    [
      `General Manager Calibration\n(${report.reviewingOfficerName})`,
      `Grade: ${report.gmReviewedAt && report.gmRecommendedGrade !== "NA" ? GRADE_STYLES[report.gmRecommendedGrade]?.label || report.gmRecommendedGrade : "Pending"}\nCalibrated Score: ${finalScore}%\nIncrement: ${report.recommendIncrement ? "Recommended" : "Not Recommended"}  |  Promotion: ${report.recommendPromotion ? "Recommended" : "No"}\nRemarks: ${report.gmRemarks || "—"}`,
    ],
    [
      `MS / COO Endorsement\n(${report.msOfficerName || "MS / COO"})`,
      `Endorsement: ${report.msReviewedAt && report.msClinicalEndorsement !== "NA" ? report.msClinicalEndorsement : "Pending"}  |  Grade: ${report.msReviewedAt && report.msRecommendedGrade !== "NA" ? GRADE_STYLES[report.msRecommendedGrade]?.label || report.msRecommendedGrade : "Pending"}${report.msAdjustedScore !== null && report.msAdjustedScore !== undefined ? `  |  Calibrated Score: ${report.msAdjustedScore}%` : ""}\nRemarks: ${report.msRemarks || "—"}`,
    ]
  );

  governanceRows.push([
    `Managing Director Sign-Off\n(${report.acceptingOfficerName})`,
    `Final Accepted Grade: ${report.mdApprovedAt && report.mdFinalGrade !== "NA" ? GRADE_STYLES[report.mdFinalGrade]?.label || report.mdFinalGrade : "Pending"}\nRemarks: ${report.mdFinalRemarks || "Pending"}\nLocked: ${report.isLocked ? "Yes (Finalized)" : "No"}`,
  ]);

  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 5,
    margin: { left: margin, right: margin },
    theme: "grid",
    styles: { fontSize: 8.2, cellPadding: 2.3 },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold" },
    head: [
      [
        `Governance Chain (${report.workflowTrack === "CLINICAL" ? "Clinical (Dept Master)" : "Non-Clinical"})`,
        "Evaluation & Endorsement",
      ],
    ],
    columnStyles: { 0: { cellWidth: 54, fontStyle: "bold" } },
    body: governanceRows,
  });

  const footerY = Math.min(282, (doc as any).lastAutoTable.finalY + 12);
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  if (report.workflowTrack === "CLINICAL") {
    doc.text("Staff  •  Dept. In-Charge  •  Nursing Super  •  HR/AGM/GM (Parallel)", margin, footerY);
  } else {
    doc.text("Staff  •  Dept. In-Charge  •  HR/AGM/GM (Parallel)", margin, footerY);
  }
  doc.text("MS / COO  •  Managing Director", pageWidth - margin, footerY, {
    align: "right",
  });

  doc.save(`${report.acrNumber}-${report.employeeCode}.pdf`);
}

export function exportAcrSummaryCsv(reports: AcrReport[], cycleCode: string) {
  const headers = [
    "ACR Number",
    "Entity",
    "Employee ID",
    "Employee Name",
    "Designation",
    "Department",
    "Category",
    "Reporting Officer",
    "Working Days",
    "Days Present",
    "Unapproved Absences",
    "Late Marks",
    "Self Score (%)",
    "Dept Score (%)",
    "GM Calibrated Score (%)",
    "Final Grade",
    "Recommend Increment",
    "Recommend Promotion",
    "Status",
  ];

  const escapeCsv = (val: unknown) => {
    const s = String(val ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const rows = reports.map((r) => [
    r.acrNumber,
    r.entity,
    r.employeeCode,
    r.employeeName,
    r.designation,
    r.departmentName,
    CATEGORY_LABELS[r.staffCategory] || r.staffCategory,
    r.reportingOfficerName,
    r.totalWorkingDays,
    r.daysPresent,
    r.unapprovedAbsences,
    r.lateMarksCount,
    computeWeightedScoreClient(r.scores, "self"),
    computeWeightedScoreClient(r.scores, "reporting"),
    r.gmAdjustedScore ?? computeWeightedScoreClient(r.scores, "reporting"),
    r.mdFinalGrade || r.gmRecommendedGrade,
    r.recommendIncrement ? "Yes" : "No",
    r.recommendPromotion ? "Yes" : "No",
    r.status,
  ]);

  const csv = [headers.join(","), ...rows.map((row) => row.map(escapeCsv).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ACME-ACR-Summary-${cycleCode}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
