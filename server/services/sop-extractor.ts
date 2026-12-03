import fs from "fs";
import path from "path";
import JSZip from "jszip";

export interface ExtractedSopData {
  title: string;
  categoryCode: string;
  categoryName: string;
  department: string;
  version: string;
  sopNumber: string;
  description: string;
  content: string;
  preparedBy?: string;
  reviewedBy?: string;
  approvedBy?: string;
  effectiveDate?: string;
  reviewDate?: string;
  tags: string[];
}

/**
 * Intelligent categorization rules based on document titles and contents
 */
export function classifySop(fileName: string, rawText: string): {
  categoryCode: string;
  categoryName: string;
  department: string;
  defaultNumberPrefix: string;
  tags: string[];
} {
  const lowerName = fileName.toLowerCase();
  const lowerText = rawText.toLowerCase();

  if (
    lowerName.includes("medication") ||
    lowerName.includes("antibiotic") ||
    lowerName.includes("prescription") ||
    lowerName.includes("dispensing") ||
    lowerName.includes("pharmacy")
  ) {
    return {
      categoryCode: "MED",
      categoryName: "Medication & Pharmacy Management",
      department: "Dispensary / Pharmacy",
      defaultNumberPrefix: "SOP-MED",
      tags: ["Pharmacy", "Medication Management", "High Alert", "NABH"],
    };
  }

  if (
    lowerName.includes("ot") ||
    lowerName.includes("theatre") ||
    lowerName.includes("anaesthia") ||
    lowerName.includes("icu") ||
    lowerName.includes("nicu") ||
    lowerName.includes("surgery") ||
    lowerName.includes("wrong site")
  ) {
    let dept = "Operation Theatre / ICU";
    if (lowerName.includes("nicu")) dept = "NICU";
    else if (lowerName.includes("icu")) dept = "ICU";
    else if (lowerName.includes("theatre") || lowerName.includes("ot") || lowerName.includes("anaesthia")) dept = "Operation Theatre";

    return {
      categoryCode: "CRIT",
      categoryName: "Critical Care & Operation Theatre",
      department: dept,
      defaultNumberPrefix: "SOP-CRIT",
      tags: ["Critical Care", "Surgical Safety", "NABH COP", "Patient Safety"],
    };
  }

  if (
    lowerName.includes("infection") ||
    lowerName.includes("fumigation") ||
    lowerName.includes("cssd") ||
    lowerName.includes("cleaning protocol") ||
    lowerName.includes("housekeeping")
  ) {
    let dept = "Infection Control / CSSD";
    if (lowerName.includes("cssd")) dept = "CSSD";
    else if (lowerName.includes("housekeeping") || lowerName.includes("cleaning")) dept = "Housekeeping";
    else if (lowerName.includes("fumigation")) dept = "OT / Infection Control";

    return {
      categoryCode: "INFECT",
      categoryName: "Infection Control & Hygiene",
      department: dept,
      defaultNumberPrefix: "SOP-HIC",
      tags: ["Infection Control", "Sterilization", "Hygiene", "NABH HIC"],
    };
  }

  if (
    lowerName.includes("emergency") ||
    lowerName.includes("disaster") ||
    lowerName.includes("fire") ||
    lowerName.includes("security guard")
  ) {
    return {
      categoryCode: "SAFETY",
      categoryName: "Emergency, Disaster & Security",
      department: "Safety & Security",
      defaultNumberPrefix: "SOP-SAFE",
      tags: ["Emergency Preparedness", "Disaster Management", "Life Safety", "NABH FMS"],
    };
  }

  if (
    lowerName.includes("biomedical") ||
    lowerName.includes("medical gases") ||
    lowerName.includes("canteen") ||
    lowerName.includes("home_care")
  ) {
    let dept = "Facility & Engineering";
    if (lowerName.includes("biomedical")) dept = "Biomedical Engineering";
    else if (lowerName.includes("medical gases")) dept = "Medical Gases / Manifold";
    else if (lowerName.includes("canteen")) dept = "Canteen & Dietary";
    else if (lowerName.includes("home_care")) dept = "Home Care Services";

    return {
      categoryCode: "FACILITY",
      categoryName: "Facility, Engineering & Support",
      department: dept,
      defaultNumberPrefix: "SOP-FAC",
      tags: ["Facility Management", "Equipment Maintenance", "NABH FMS"],
    };
  }

  if (
    lowerName.includes("medical record") ||
    lowerName.includes("confidentiality") ||
    lowerName.includes("retention") ||
    lowerName.includes("grievance")
  ) {
    return {
      categoryCode: "ADMIN",
      categoryName: "Medical Records & Administration",
      department: lowerName.includes("grievance") ? "HR & Public Relations" : "Medical Records Department (MRD)",
      defaultNumberPrefix: "SOP-ADM",
      tags: ["Medical Records", "Information Governance", "NABH MOM", "Patient Rights"],
    };
  }

  if (
    lowerName.includes("laboratory") ||
    lowerName.includes("alert value") ||
    lowerName.includes("usg") ||
    lowerName.includes("blood")
  ) {
    let dept = "Laboratory & Blood Transfusion";
    if (lowerName.includes("usg")) dept = "Radiology / Imaging";
    else if (lowerName.includes("blood")) dept = "Blood Bank & Transfusion";

    return {
      categoryCode: "DIAG",
      categoryName: "Diagnostics & Laboratory",
      department: dept,
      defaultNumberPrefix: "SOP-LAB",
      tags: ["Diagnostics", "Critical Alerts", "Blood Safety", "NABH CAD"],
    };
  }

  // Clinical default
  return {
    categoryCode: "CLIN",
    categoryName: "Clinical & Inpatient Care",
    department: "Clinical Nursing / Inpatient",
    defaultNumberPrefix: "SOP-CLIN",
    tags: ["Clinical Protocol", "Nursing", "NABH COP", "Patient Care"],
  };
}

function parseDocxContent(docXml: string): {
  content: string;
  preparedBy: string;
  reviewedBy: string;
  approvedBy: string;
} {
  let preparedBy = "Hospital Quality Team";
  let reviewedBy = "Quality Manager / Operations Manager";
  let approvedBy = "Medical Superintendent";

  const paragraphs = docXml
    .split(/<\/w:p>/g)
    .map((p) => p.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())
    .filter((p) => p.length > 0);

  const content = paragraphs.join("\n\n");

  const prepMatch = content.match(/Prepared by:[\s\S]*?Name:\s*([^\n\r]+)/i);
  if (prepMatch && prepMatch[1].trim().length < 50) {
    preparedBy = prepMatch[1].trim();
  }
  const revMatch = content.match(/Reviewed by:[\s\S]*?Name:\s*([^\n\r]+)/i);
  if (revMatch && revMatch[1].trim().length < 50) {
    reviewedBy = revMatch[1].trim();
  }
  const appMatch = content.match(/Approved by:[\s\S]*?Name:\s*([^\n\r]+)/i);
  if (appMatch && appMatch[1].trim().length < 50) {
    approvedBy = appMatch[1].trim();
  }

  return { content, preparedBy, reviewedBy, approvedBy };
}

function buildExtractedSopData(
  fileName: string,
  index: number,
  content: string,
  signatories?: { preparedBy?: string; reviewedBy?: string; approvedBy?: string }
): ExtractedSopData {
  let version = "1.0";
  if (/R\d+/i.test(fileName)) {
    const match = fileName.match(/R(\d+)/i);
    if (match) version = `Rev ${match[1]}`;
  } else if (/final/i.test(fileName)) {
    version = "1.0 (Final)";
  }

  let cleanTitle = fileName
    .replace(/\.(docx|doc)$/i, "")
    .replace(/_Final$/i, "")
    .replace(/_R\d+$/i, "")
    .replace(/^SOP\s*-\s*/i, "")
    .replace(/^[\d.-]+\s*/, "") // remove leading numbers like 11-3.2 or 21-10.9
    .replace(/_/g, " ")
    .trim();

  if (
    !cleanTitle.toLowerCase().includes("sop") &&
    !cleanTitle.toLowerCase().includes("policy") &&
    !cleanTitle.toLowerCase().includes("protocol") &&
    !cleanTitle.toLowerCase().includes("manual")
  ) {
    cleanTitle = `SOP - ${cleanTitle}`;
  }

  const { categoryCode, categoryName, department, defaultNumberPrefix, tags } = classifySop(fileName, content);
  const sopNumber = `${defaultNumberPrefix}-${String(index).padStart(3, "0")}`;

  let description = `Standard Operating Procedure for ${cleanTitle} governing institutional standards, clinical protocol, and NABH compliance at ACME Hospital.`;
  if (content.length > 50) {
    const firstSentences = content.slice(0, 300).replace(/\s+/g, " ").trim();
    if (firstSentences.length > 40) {
      description = firstSentences.length > 200 ? `${firstSentences.slice(0, 197)}...` : firstSentences;
    }
  }

  return {
    title: cleanTitle,
    categoryCode,
    categoryName,
    department,
    version,
    sopNumber,
    description,
    content: content || `Full document "${fileName}" is archived and available for download and review.`,
    preparedBy: signatories?.preparedBy || "Hospital Quality Team",
    reviewedBy: signatories?.reviewedBy || "Quality Manager / Operations Manager",
    approvedBy: signatories?.approvedBy || "Medical Superintendent",
    effectiveDate: "2025-01-01",
    reviewDate: "2027-01-01",
    tags,
  };
}

/**
 * Extracts clean text and metadata directly from an uploaded .docx buffer.
 */
export async function extractSopFromBuffer(
  buffer: Buffer,
  fileName: string,
  index: number = 1
): Promise<ExtractedSopData> {
  let parsed = {
    content: "",
    preparedBy: "Hospital Quality Team",
    reviewedBy: "Quality Manager / Operations Manager",
    approvedBy: "Medical Superintendent",
  };

  try {
    const zip = await JSZip.loadAsync(buffer);
    const docXml = await zip.file("word/document.xml")?.async("text");
    if (docXml) {
      parsed = parseDocxContent(docXml);
    }
  } catch (e: any) {
    console.warn(`[sop-extractor] Could not extract xml from docx buffer ${fileName}:`, e.message);
  }

  return buildExtractedSopData(fileName, index, parsed.content, parsed);
}

/**
 * Extracts clean text and metadata from .docx or .doc files on disk
 */
export async function extractSopFromFile(
  filePath: string,
  fileName: string,
  index: number
): Promise<ExtractedSopData> {
  const isDocx = fileName.toLowerCase().endsWith(".docx");
  const docxCandidate = filePath.replace(/\.doc$/i, ".docx");
  const actualFilePath = !isDocx && fs.existsSync(docxCandidate) ? docxCandidate : filePath;
  const isActuallyDocx = actualFilePath.toLowerCase().endsWith(".docx");

  if (isActuallyDocx && fs.existsSync(actualFilePath)) {
    const data = fs.readFileSync(actualFilePath);
    return extractSopFromBuffer(data, fileName, index);
  }

  let content = "";
  if (fs.existsSync(filePath)) {
    // For binary .doc files, extract readable ASCII strings
    try {
      const buffer = fs.readFileSync(filePath);
      const asciiStrings: string[] = [];
      let currentStr = "";
      for (let i = 0; i < buffer.length; i++) {
        const charCode = buffer[i];
        if (charCode >= 32 && charCode <= 126) {
          currentStr += String.fromCharCode(charCode);
        } else if (charCode === 10 || charCode === 13) {
          if (currentStr.trim().length > 3) {
            asciiStrings.push(currentStr.trim());
          }
          currentStr = "";
        } else {
          if (currentStr.trim().length > 8) {
            asciiStrings.push(currentStr.trim());
          }
          currentStr = "";
        }
      }
      if (currentStr.trim().length > 8) asciiStrings.push(currentStr.trim());

      const readable = asciiStrings
        .filter((s) => /[a-zA-Z]{3,}/.test(s) && !/^[0-9\W]+$/.test(s))
        .filter((s, idx, arr) => arr.indexOf(s) === idx);

      const stopPatterns = [
        "\\iTXtXML",
        "<?xpacket",
        "<x:xmpmeta",
        "<rdf:RDF",
        "[Content_Types].xml",
        "Microsoft Word 97-2003",
        "Word.Document.8",
      ];
      const cleanList: string[] = [];
      for (const line of readable) {
        if (stopPatterns.some((sp) => line.includes(sp))) {
          break;
        }
        cleanList.push(line);
      }

      content = cleanList.join("\n\n");
    } catch (e: any) {
      console.warn(`[sop-extractor] Could not read .doc file ${fileName}:`, e.message);
    }
  }

  return buildExtractedSopData(fileName, index, content);
}
