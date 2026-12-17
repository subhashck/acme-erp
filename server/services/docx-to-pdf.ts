import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import JSZip from "jszip";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";

const execFileAsync = promisify(execFile);

export class InvalidDocxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidDocxError";
  }
}

function isValidPdfBuffer(buf: Buffer | null | undefined): buf is Buffer {
  return Boolean(buf && buf.length > 50 && buf.subarray(0, 5).toString("ascii") === "%PDF-");
}

function findSofficeBinary(): string | null {
  const candidates =
    process.platform === "win32"
      ? [
          "C:\\Program Files\\LibreOffice\\program\\soffice.exe",
          "C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe",
          "soffice",
        ]
      : ["/usr/bin/soffice", "/usr/local/bin/soffice", "soffice", "libreoffice"];

  for (const candidate of candidates) {
    if (candidate.includes(path.sep) || candidate.includes("/")) {
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function hasWinWordInstalled(): boolean {
  if (process.platform !== "win32") return false;
  const candidates = [
    "C:\\Program Files\\Microsoft Office\\root\\Office16\\WINWORD.EXE",
    "C:\\Program Files (x86)\\Microsoft Office\\root\\Office16\\WINWORD.EXE",
    "C:\\Program Files\\Microsoft Office\\Office16\\WINWORD.EXE",
    "C:\\Program Files\\Microsoft Office\\Office15\\WINWORD.EXE",
  ];
  return candidates.some((p) => fs.existsSync(p));
}

async function tryLibreOfficeConvert(docxPath: string, outDir: string): Promise<Buffer | null> {
  const soffice = findSofficeBinary();
  if (!soffice) return null;

  try {
    await execFileAsync(
      soffice,
      ["--headless", "--norestore", "--convert-to", "pdf", "--outdir", outDir, docxPath],
      { timeout: 30000 }
    );
    const pdfPath = path.join(outDir, `${path.parse(docxPath).name}.pdf`);
    if (fs.existsSync(pdfPath)) {
      const pdfBuf = fs.readFileSync(pdfPath);
      if (isValidPdfBuffer(pdfBuf)) return pdfBuf;
    }
  } catch (err: any) {
    console.warn("[docx-to-pdf] LibreOffice conversion failed, trying fallback:", err?.message || err);
  }
  return null;
}

async function tryWordComConvert(docxPath: string, pdfPath: string): Promise<Buffer | null> {
  if (!hasWinWordInstalled()) return null;

  const escapedIn = docxPath.replace(/'/g, "''");
  const escapedOut = pdfPath.replace(/'/g, "''");

  const psScript = `
$ErrorActionPreference = 'Stop'
$word = $null
$doc = $null
try {
  $word = New-Object -ComObject Word.Application
  $word.Visible = $false
  $word.DisplayAlerts = 0
  $doc = $word.Documents.Open('${escapedIn}', $false, $true, $false)
  $doc.SaveAs2('${escapedOut}', 17)
} finally {
  if ($doc -ne $null) { try { $doc.Close($false) } catch {} }
  if ($word -ne $null) {
    try { $word.Quit($false) } catch {}
    [System.Runtime.Interopservices.Marshal]::ReleaseComObject($word) | Out-Null
  }
}
`;

  try {
    await execFileAsync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", psScript],
      { timeout: 35000 }
    );
    if (fs.existsSync(pdfPath)) {
      const pdfBuf = fs.readFileSync(pdfPath);
      if (isValidPdfBuffer(pdfBuf)) return pdfBuf;
    }
  } catch (err: any) {
    console.warn("[docx-to-pdf] Word COM conversion failed, using pure-JS fallback:", err?.message || err);
  }
  return null;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function sanitizePdfText(str: string): string {
  return str
    .replace(/\u00A0/g, " ")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2022/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[^\x20-\x7E\n]/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

type DocBlock =
  | { kind: "paragraph"; text: string; isHeading: boolean; isBold: boolean; isListItem: boolean }
  | { kind: "table"; rows: string[][] };

function extractParagraphText(pXml: string): string {
  const withTabsAndBreaks = pXml
    .replace(/<w:tab\b[^>]*\/>/g, "    ")
    .replace(/<w:br\b[^>]*\/>/g, "\n");
  const textRuns = [...withTabsAndBreaks.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) =>
    decodeXmlEntities(m[1])
  );
  return sanitizePdfText(textRuns.join(""));
}

function parseDocxXmlBlocks(docXml: string): DocBlock[] {
  const blocks: DocBlock[] = [];
  const bodyMatch = docXml.match(/<w:body\b[^>]*>([\s\S]*?)<\/w:body>/);
  const bodyXml = bodyMatch ? bodyMatch[1] : docXml;

  // Walk top-level <w:p> and <w:tbl> elements inside <w:body> in document order
  const tokenRegex = /(<w:tbl\b[\s\S]*?<\/w:tbl>)|(<w:p\b[\s\S]*?<\/w:p>)/g;
  for (const match of bodyXml.matchAll(tokenRegex)) {
    const tblXml = match[1];
    const pXml = match[2];

    if (tblXml) {
      const rows: string[][] = [];
      for (const trMatch of tblXml.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)) {
        const rowCells: string[] = [];
        for (const tcMatch of trMatch[0].matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)) {
          const cellParas = [...tcMatch[0].matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)]
            .map((pm) => extractParagraphText(pm[0]))
            .filter(Boolean);
          rowCells.push(cellParas.join("\n"));
        }
        if (rowCells.some((c) => c.length > 0)) {
          rows.push(rowCells);
        }
      }
      if (rows.length > 0) {
        blocks.push({ kind: "table", rows });
      }
      continue;
    }

    if (pXml) {
      const text = extractParagraphText(pXml);
      if (!text) continue;

      const styleMatch = pXml.match(/<w:pStyle\s+w:val="([^"]+)"/i);
      const styleVal = styleMatch ? styleMatch[1] : "";
      const isHeading =
        /^(Heading|Title|Subtitle)/i.test(styleVal) ||
        /^(\d+(\.\d+)*)\s+[A-Za-z]/.test(text) ||
        (text.length <= 70 && text === text.toUpperCase() && /[A-Z]{3,}/.test(text));
      const isBold = isHeading || /<w:b\b(?:\s+w:val="(?:1|true)")?[^>]*\/>/i.test(pXml);
      const isListItem = /<w:numPr\b/i.test(pXml);

      blocks.push({
        kind: "paragraph",
        text: isListItem && !text.startsWith("-") ? `- ${text}` : text,
        isHeading,
        isBold,
        isListItem,
      });
    }
  }

  return blocks;
}

/**
 * Pure-JS cross-platform DOCX to PDF renderer using JSZip + jsPDF + jspdf-autotable.
 * Works cleanly in Alpine Linux Docker containers and Windows without requiring Word or LibreOffice.
 */
export async function renderDocxBufferToPdfFallback(
  docxBuffer: Buffer,
  fileName: string
): Promise<Buffer> {
  const zip = await JSZip.loadAsync(docxBuffer);
  const docXml = await zip.file("word/document.xml")?.async("text");
  if (!docXml) {
    throw new InvalidDocxError("Invalid DOCX file: missing word/document.xml");
  }

  const blocks = parseDocxXmlBlocks(docXml);
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 16;
  const maxWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 18;

  const cleanTitle = sanitizePdfText(fileName.replace(/\.docx$/i, "").replace(/_/g, " ")) || "Standard Operating Procedure";

  // Header banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 18, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("ACME HOSPITAL - STANDARD OPERATING PROCEDURE", marginX, 8.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(cleanTitle.slice(0, 90), marginX, 14);

  let y = 26;
  doc.setTextColor(30, 41, 59);

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      y = 18;
    }
  };

  for (const block of blocks) {
    if (block.kind === "table") {
      ensureSpace(20);
      const colCount = Math.max(...block.rows.map((r) => r.length));
      const normalizedRows = block.rows.map((r) => {
        const copy = [...r];
        while (copy.length < colCount) copy.push("");
        return copy;
      });
      const [headRow, ...bodyRows] = normalizedRows;
      autoTable(doc, {
        startY: y,
        head: bodyRows.length > 0 ? [headRow] : undefined,
        body: bodyRows.length > 0 ? bodyRows : normalizedRows,
        margin: { left: marginX, right: marginX, top: 18, bottom: 18 },
        styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [30, 41, 59], lineColor: [203, 213, 225], lineWidth: 0.2 },
        headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: "bold" },
        theme: "grid",
      });
      const lastY = (doc as any).lastAutoTable?.finalY;
      y = (typeof lastY === "number" ? lastY : y + 12) + 5;
      continue;
    }

    const fontSize = block.isHeading ? 11.5 : 9.8;
    const lineHeight = block.isHeading ? 5.6 : 4.8;
    doc.setFont("helvetica", block.isBold ? "bold" : "normal");
    doc.setFontSize(fontSize);

    const indent = block.isListItem ? 4 : 0;
    const wrapped = doc.splitTextToSize(block.text, maxWidth - indent) as string[];
    if (block.isHeading) y += 2;

    for (const line of wrapped) {
      ensureSpace(lineHeight + 2);
      doc.text(line, marginX + indent, y);
      y += lineHeight;
    }
    y += block.isHeading ? 2 : 2.5;
  }

  // Page footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`ACME Hospital SOP Vault | Page ${p} of ${totalPages}`, marginX, pageHeight - 8);
  }

  return Buffer.from(doc.output("arraybuffer"));
}

/**
 * Validates an uploaded .docx buffer and converts it to a PDF Buffer.
 * Uses LibreOffice (if available), Microsoft Word COM on Windows (if available),
 * or falls back to the built-in pure-JS DOCX-to-PDF renderer.
 */
export async function convertDocxBufferToPdf(
  docxBuffer: Buffer,
  fileName: string = "document.docx"
): Promise<Buffer> {
  if (!docxBuffer || docxBuffer.length === 0) {
    throw new InvalidDocxError("Uploaded DOCX file is empty.");
  }

  // Validate DOCX archive structure up-front
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(docxBuffer);
  } catch {
    throw new InvalidDocxError("Uploaded file is not a valid .docx archive.");
  }

  if (!zip.file("word/document.xml")) {
    throw new InvalidDocxError("Invalid DOCX file: missing word/document.xml.");
  }

  const safeBase = (path.parse(fileName).name || "sop").replace(/[^a-zA-Z0-9._-]/g, "_");
  const canUseExternal = Boolean(findSofficeBinary()) || hasWinWordInstalled();

  if (canUseExternal) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "acme-sop-"));
    const docxPath = path.join(tmpDir, `${safeBase}.docx`);
    const pdfPath = path.join(tmpDir, `${safeBase}.pdf`);
    try {
      fs.writeFileSync(docxPath, docxBuffer);
      const librePdf = await tryLibreOfficeConvert(docxPath, tmpDir);
      if (librePdf) return librePdf;

      const wordPdf = await tryWordComConvert(docxPath, pdfPath);
      if (wordPdf) return wordPdf;
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  return await renderDocxBufferToPdfFallback(docxBuffer, fileName);
}
