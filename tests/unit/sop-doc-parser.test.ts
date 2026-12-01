import { describe, it, expect } from "vitest";
import {
  parseSopDocument,
  isNoiseParagraph,
  isSectionHeading,
  isAlertParagraph,
  normalizeWordTypography,
} from "@/lib/sop-doc-parser";

describe("SOP Document Parser (sop-doc-parser)", () => {
  it("should identify and filter Word drawing/layout noise", () => {
    expect(isNoiseParagraph("-102693 351608 0 0")).toBe(true);
    expect(isNoiseParagraph("932815 331470 0 0")).toBe(true);
    expect(isNoiseParagraph("DDDDDDDDDDDS")).toBe(true);
    expect(isNoiseParagraph("SL. NO")).toBe(true);
    expect(isNoiseParagraph("PAGE NO.")).toBe(true);
    expect(isNoiseParagraph("Signature:")).toBe(true);
    expect(isNoiseParagraph("PAGE   \\* MERGEFORMAT")).toBe(true);
    expect(isNoiseParagraph("\\iTXtXML:com.adobe.xmp")).toBe(true);
    expect(isNoiseParagraph("1.0 Purpose and Scope")).toBe(false);
  });

  it("should normalize Word typography, drop-caps, and spaced decimals", () => {
    expect(normalizeWordTypography("1 .0 P urpose: T o ensure")).toBe("1.0 Purpose: To ensure");
    expect(normalizeWordTypography("2.0 R esponsibility: MRD in-charge")).toBe("2.0 Responsibility: MRD in-charge");
    expect(normalizeWordTypography("3.0 D efinition: Nil")).toBe("3.0 Definition: Nil");
    expect(normalizeWordTypography("4.0 A bbreviations:")).toBe("4.0 Abbreviations:");
    expect(normalizeWordTypography("a copy and a list are kept in d epartment .")).toBe(
      "a copy and a list are kept in department."
    );
  });

  it("should recognize numbered and keyword section headings", () => {
    expect(isSectionHeading("1.0 Purpose").isHeading).toBe(true);
    expect(isSectionHeading("1.0 Purpose: To ensure patient safety").isHeading).toBe(true);
    expect(isSectionHeading("1.0 Purpose: To ensure patient safety").inlineBody).toBe(
      "To ensure patient safety"
    );
    expect(isSectionHeading("5.1 Registration").isHeading).toBe(true);
    expect(isSectionHeading("5.2.1 High Risk Consent").isHeading).toBe(true);
    expect(isSectionHeading("PURPOSE").isHeading).toBe(true);
    expect(isSectionHeading("POLICY").isHeading).toBe(true);
    expect(isSectionHeading("PROCEDURE").isHeading).toBe(true);
    expect(isSectionHeading("Adverse event:").isHeading).toBe(true);
    expect(isSectionHeading("Near miss:").isHeading).toBe(true);
  });

  it("should recognize alert and critical clauses", () => {
    expect(isAlertParagraph("Warning: Double check high alert medications before dispensing.")).toBe(true);
    expect(isAlertParagraph("Immediate action required: Isolate suspected sentinel event.")).toBe(true);
    expect(isAlertParagraph("Routine storage temperature must be logged at 9 AM.")).toBe(false);
  });

  it("should cleanly parse raw SOP text into structured document with TOC sections", () => {
    const rawSample = `
POLICY ON MEDICATION STORAGE

Prepared by:
Reviewed by:
Approved by:
Name: JACKIE LAIPHRAKPAM
Designation: Pharmacist In-Charge
Name: S. SUSHILLO SINGH
Designation: Operations Manager
Name: Dr. Mrinalini Konjengbam
Designation: Medical Superintendent
-12238 217170 0 0
Signature:

AMENDMENT SHEET
SL. NO
PG. NO.
DATE
DETAILS OF AMENDMENT
REASONS
1
3
2.6.25
Policies/ Pharmacy storage/ Point no. 6
Process Streamlining
-102693 351608 0 0

1.0 Purpose
An effective system of medication storage promotes patient safety. This is achieved through effective storage which ensures the quality and potency of medication.

2.0 Responsibilities
The Pharmacist In-charge is responsible for ensuring compliance with this policy across all dispensary units.

3.0 Definition - Nil
No special definitions required for this policy.

5.0 Policies
5.1 Storage Environment
All medications must be stored according to manufacturer recommendations.

5.2 High Alert Medications
Warning: High alert medications must be identified with red auxiliary labels and stored in dedicated locked cupboards.
    `.trim();

    const doc = parseSopDocument(rawSample, "Policy on Medication Storage");

    expect(doc.title).toBe("Policy on Medication Storage");
    expect(doc.sections.length).toBeGreaterThanOrEqual(4);
    expect(doc.sections[0].title).toContain("1.0 Purpose");
    expect(doc.sections[0].paragraphs[0]).toContain("effective system of medication storage");

    const highAlertSec = doc.sections.find((s) => s.title.includes("High Alert Medications"));
    expect(highAlertSec).toBeDefined();

    // Word coordinates noise filtered out
    const allText = doc.sections.flatMap((s) => s.paragraphs).join(" ");
    expect(allText).not.toContain("-102693 351608 0 0");
    expect(allText).not.toContain("-12238 217170 0 0");
  });
});
