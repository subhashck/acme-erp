/**
 * sop-doc-parser.ts
 * Parses raw extracted SOP text into structured, clean sections, table of contents,
 * and extracts administrative preambles (signatories, amendment tables) so mobile readers
 * can jump straight to clinical and procedural content without clutter.
 */

export interface SopSignatory {
  role: string;
  name: string;
  designation?: string;
}

export interface SopParsedSection {
  id: string;
  title: string;
  level: 1 | 2 | 3;
  paragraphs: string[];
  isAlert?: boolean;
}

export interface SopParsedDocument {
  title: string;
  signatories: SopSignatory[];
  amendmentNotes: string[];
  sections: SopParsedSection[];
  totalParagraphs: number;
}

// Noise patterns created by Word COM / XML drawing coordinates, table borders, and artifacts
const NOISE_PATTERNS = [
  /^[-0-9\s]{8,}$/, // e.g. "-102693 351608 0 0" or "932815 331470 0 0"
  /^[D\s]{4,}[A-Z]?$/i, // e.g. "DDDDDDDDDDDS", "DDDDDDDDDDD"
  /^Signature:?$/i,
  /^Name:?$/i,
  /^SL\.\s*NO\.?$/i,
  /^PG\.\s*NO\.?$/i,
  /^PAGE\s*NO\.?$/i,
  /^DETAILS\s+OF\s+AMENDMENT/i,
  /^REASONS/i,
  /^SIGNATURE\s+OF/i,
  /^DATE$/i,
  /^PAGE\s+\\\*\s+MERGEFORMAT/i,
  /^\\?iTXtXML/i,
  /^[<{\[]?[a-z0-9_.:/-]+(\.xml|\.rels|PK)/i,
  /^<\?xpacket/i,
  /^<\/?x:[a-z]+/i,
  /^<\/?rdf:[a-z]+/i,
  /^<\/?a:[a-z]+/i,
  /^xmlns:/i,
  /^(Microsoft\s+Word|Microsoft\s+Office|MSWordDoc|Word\.Document)/i,
];

// Suffixes that are fragments of broken words caused by Word drop-caps or justification
const KNOWN_BROKEN_FRAGMENTS = new Set([
  "esponsibilities", "esponsibility", "olicies", "olicy", "edicines", "edicine",
  "harmacy", "ursing", "efrigeration", "mergency", "rocedure", "rocedures",
  "eferences", "eference", "urpose", "efinition", "efinitions", "bbreviations",
  "bbreviation", "erox", "epartment", "atients", "atient", "ffice", "onsultants",
  "onsultant", "old"
]);

/**
 * Normalizes kerning, drop-cap splits, and spaced numbers from Word documents
 * e.g. "1 .0 P urpose: T o ensure" -> "1.0 Purpose: To ensure"
 */
export function normalizeWordTypography(text: string): string {
  if (!text) return "";
  return text
    // Fix "1 .0" -> "1.0", "5 .1" -> "5.1"
    .replace(/(\d+)\s*\.\s*(\d+)/g, "$1.$2")
    // Fix "T o" -> "To", "t o" -> "to"
    .replace(/\bT\s+o\b/g, "To")
    .replace(/\bt\s+o\b/g, "to")
    // Fix broken drop-cap words e.g. "P urpose" -> "Purpose", "D efinition" -> "Definition"
    .replace(/\b([A-Za-z])\s+([a-z]{3,})\b/g, (match, letter, rest) => {
      if (KNOWN_BROKEN_FRAGMENTS.has(rest.toLowerCase())) {
        return letter + rest;
      }
      return match;
    })
    // Fix space before punctuation e.g. "department ." -> "department."
    .replace(/\s+([.,;:])/g, "$1")
    .trim();
}

/**
 * Checks if a paragraph is Word COM layout coordinate noise or drawing artifact
 */
export function isNoiseParagraph(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  return NOISE_PATTERNS.some((p) => p.test(trimmed));
}

export interface HeadingCheckResult {
  isHeading: boolean;
  level: 1 | 2 | 3;
  title: string;
  inlineBody?: string;
}

/**
 * Checks if a line represents a Section Heading (and extracts any trailing inline body text)
 */
export function isSectionHeading(text: string): HeadingCheckResult {
  const normalized = normalizeWordTypography(text);
  if (normalized.length === 0) {
    return { isHeading: false, level: 3, title: "" };
  }

  // 1. Numbered heading with inline body: e.g. "1.0 Purpose: To ensure that all policies..."
  const inlineNumberedMatch = normalized.match(
    /^(\d+(?:\.\d+)*)\s*[:.-]?\s*([A-Za-z\s/&-]{3,35}):\s+(.+)$/
  );
  if (inlineNumberedMatch) {
    const num = inlineNumberedMatch[1];
    const headWord = inlineNumberedMatch[2].trim();
    const body = inlineNumberedMatch[3].trim();
    const numParts = num.split(".").filter(Boolean);
    const level = numParts.length === 1 ? 1 : numParts.length === 2 ? 2 : 3;
    return {
      isHeading: true,
      level,
      title: `${num} ${headWord}`,
      inlineBody: body,
    };
  }

  // 2. Numbered heading without inline body: e.g. "1.0 Purpose", "5.1 Registration", "6.0 Procedure:"
  const numberedMatch = normalized.match(/^(\d+(?:\.\d+)*)\s*[:.-]?\s+(.+)$/);
  if (numberedMatch && numberedMatch[2].trim().length <= 80) {
    const numParts = numberedMatch[1].split(".").filter(Boolean);
    const level = numParts.length === 1 ? 1 : numParts.length === 2 ? 2 : 3;
    const title = normalized.replace(/:$/, "").trim();
    return { isHeading: true, level, title };
  }

  // 3. Keyword heading with inline body: e.g. "Purpose: To ensure patient safety..."
  const inlineKeywordMatch = normalized.match(
    /^(PURPOSE|SCOPE|POLICY|PROCEDURE|RESPONSIBILITIES?|DEFINITIONS?|ABBREVIATIONS?|OBJECTIVES?):\s+(.+)$/i
  );
  if (inlineKeywordMatch) {
    return {
      isHeading: true,
      level: 1,
      title: inlineKeywordMatch[1].toUpperCase(),
      inlineBody: inlineKeywordMatch[2].trim(),
    };
  }

  // 4. Standard clinical SOP standalone keywords
  const keywordMatch = normalized.match(
    /^(PURPOSE|SCOPE|POLICY|PROCEDURE|RESPONSIBILITIES?|DEFINITIONS?|ABBREVIATIONS?|REFERENCES?|OBJECTIVES?|DOCUMENTATION|SAFETY\s+PRECAUTIONS|INFECTION\s+CONTROL|CRITICAL\s+ALERTS|EQUIPMENT\s+REQUIRED|SPECIAL\s+INSTRUCTIONS):?$/i
  );
  if (keywordMatch) {
    return { isHeading: true, level: 1, title: normalized.replace(/:$/, "").trim() };
  }

  // 5. Colon-ended short section headers, e.g. "Adverse event:", "Near miss:", "Sentinel event list:"
  if (
    /^[A-Za-z\s/&-]{3,45}:$/.test(normalized) &&
    !/^(prepared|reviewed|approved|name|designation|date):/i.test(normalized)
  ) {
    return { isHeading: true, level: 2, title: normalized.replace(/:$/, "").trim() };
  }

  // 6. Short UPPERCASE titles (e.g. "ANTIBIOTIC POLICY", "DEPARTMENT WISE POLICY")
  if (
    normalized.length >= 4 &&
    normalized.length <= 40 &&
    normalized === normalized.toUpperCase() &&
    !/^(AMENDMENT SHEET|SL\. NO|PAGE NO|SIGNATURE)/i.test(normalized) &&
    !normalized.includes("=") &&
    !normalized.includes("|")
  ) {
    return { isHeading: true, level: 1, title: normalized };
  }

  return { isHeading: false, level: 3, title: normalized };
}

/**
 * Checks if paragraph is an alert or high-risk statement
 */
export function isAlertParagraph(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.startsWith("note:") ||
    lower.startsWith("warning:") ||
    lower.startsWith("caution:") ||
    lower.startsWith("important:") ||
    lower.startsWith("critical:") ||
    lower.includes("high alert") ||
    lower.includes("sentinel event") ||
    lower.includes("statutory requirement") ||
    lower.includes("immediate action required")
  );
}

/**
 * Main parser: transforms raw text into structured document object
 */
export function parseSopDocument(rawContent: string, fallbackTitle: string): SopParsedDocument {
  if (!rawContent || rawContent.trim().length === 0) {
    return {
      title: fallbackTitle,
      signatories: [],
      amendmentNotes: [],
      sections: [],
      totalParagraphs: 0,
    };
  }

  // Split both paragraphs and individual lines cleanly, normalizing typography
  const rawParagraphs: string[] = [];
  const chunks = rawContent.split(/\r?\n\s*\r?\n/);
  for (const chunk of chunks) {
    const lines = chunk.split(/\r?\n/).map((l) => normalizeWordTypography(l)).filter(Boolean);
    for (const line of lines) {
      rawParagraphs.push(line);
    }
  }

  const signatories: SopSignatory[] = [];
  const amendmentNotes: string[] = [];
  const cleanParagraphs: Array<{ text: string; inlineHeading?: HeadingCheckResult }> = [];

  let inAmendmentSheet = false;
  let amendmentLinesCount = 0;
  let inSignatoriesBlock = true;

  // First pass: extract signatories, amendment notes, and filter noise
  for (let i = 0; i < rawParagraphs.length; i++) {
    const p = rawParagraphs[i];

    // Immediately stop if binary XMP image stream or zip/XML theme garbage appears
    if (
      p.includes("\\iTXtXML") ||
      p.includes("iTXtXML") ||
      p.includes("<?xpacket") ||
      p.includes("<x:xmpmeta") ||
      p.includes("[Content_Types].xml") ||
      p.includes("theme/theme") ||
      p.includes("PAGE   \\* MERGEFORMAT")
    ) {
      break;
    }

    // Check for amendment sheet marker
    if (/AMENDMENT\s+SHEET/i.test(p)) {
      inAmendmentSheet = true;
      amendmentLinesCount = 0;
      continue;
    }

    if (inAmendmentSheet) {
      amendmentLinesCount++;
      const headingCheck = isSectionHeading(p);

      // Check if we hit the first real clinical section heading or exceeded reasonable amendment sheet length
      const isStartOfClinicalContent =
        (headingCheck.isHeading &&
          (/^\d+\.?\d*\s+[A-Za-z]/i.test(p) ||
            /^(PURPOSE|POLICY|SCOPE|RESPONSIBIL|DEFINITION|ABBREVIATION)/i.test(p))) ||
        amendmentLinesCount > 25;

      if (isStartOfClinicalContent) {
        inAmendmentSheet = false;
        inSignatoriesBlock = false;
        // Don't continue; fall through to process this heading into cleanParagraphs!
      } else {
        if (!isNoiseParagraph(p) && p.length > 5) {
          amendmentNotes.push(p);
        }
        continue;
      }
    }

    // Check for signatories block (usually in the first 35 lines)
    if (inSignatoriesBlock && i < 35) {
      if (/Prepared by:/i.test(p) || /Reviewed by:/i.test(p) || /Approved by:/i.test(p)) {
        continue;
      }
      if (/^Designation:\s*(.+)$/i.test(p)) {
        const desig = p.replace(/^Designation:\s*/i, "").trim();
        if (signatories.length > 0 && !signatories[signatories.length - 1].designation) {
          signatories[signatories.length - 1].designation = desig;
        }
        continue;
      }
      if (/^Name:\s*(.+)$/i.test(p)) {
        const name = p.replace(/^Name:\s*/i, "").trim();
        if (name && name.length < 50) {
          signatories.push({ role: "Authority", name });
        }
        continue;
      }

      // Check if we reached actual clinical content
      const headingCheck = isSectionHeading(p);
      if (headingCheck.isHeading && !/AMENDMENT\s+SHEET/i.test(p) && !/^(POLICY\s+ON|SOP\s+-)/i.test(p)) {
        inSignatoriesBlock = false;
      }
    }

    // Filter layout coordinate noise
    if (isNoiseParagraph(p)) {
      continue;
    }

    const headingCheck = isSectionHeading(p);
    cleanParagraphs.push({ text: p, inlineHeading: headingCheck.isHeading ? headingCheck : undefined });
  }

  // Second pass: group clean paragraphs into sections
  const sections: SopParsedSection[] = [];
  let currentSection: SopParsedSection | null = null;
  let sectionCounter = 1;

  for (const item of cleanParagraphs) {
    if (item.inlineHeading) {
      const heading = item.inlineHeading;

      // If current section has actual content paragraphs, push it!
      if (currentSection && currentSection.paragraphs.length > 0) {
        sections.push(currentSection);
      }

      const secId = `sec-${sectionCounter++}-${heading.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .slice(0, 25)}`;

      currentSection = {
        id: secId,
        title: heading.title,
        level: heading.level,
        paragraphs: [],
        isAlert: isAlertParagraph(heading.title),
      };

      // If there was inline body text following the heading (e.g. "1.0 Purpose: To ensure..."), push it as paragraph
      if (heading.inlineBody) {
        currentSection.paragraphs.push(heading.inlineBody);
      }
    } else {
      if (!currentSection) {
        currentSection = {
          id: `sec-${sectionCounter++}-overview`,
          title: "Overview & Objectives",
          level: 1,
          paragraphs: [],
        };
      }
      currentSection.paragraphs.push(item.text);
    }
  }

  // Push final section if it has content
  if (currentSection && (currentSection.paragraphs.length > 0 || sections.length === 0)) {
    sections.push(currentSection);
  }

  return {
    title: fallbackTitle,
    signatories,
    amendmentNotes,
    sections,
    totalParagraphs: cleanParagraphs.length,
  };
}
