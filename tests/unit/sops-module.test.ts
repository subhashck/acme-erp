import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "fs";
import path from "path";
import { Readable } from "node:stream";
import JSZip from "jszip";
import { Hono } from "hono";
import { classifySop, extractSopFromBuffer, extractSopFromFile } from "../../server/services/sop-extractor";
import {
  convertDocxBufferToPdf,
  InvalidDocxError,
  renderDocxBufferToPdfFallback,
} from "../../server/services/docx-to-pdf";

const state = vi.hoisted(() => ({
  sessionUser: { id: "u-admin", name: "Admin", email: "admin@acme.test", role: "admin" } as any,
  currentStaff: null as any,
  selectQueue: [] as any[][],
  poolQueries: [] as Array<{ text: string; params?: any[] }>,
  poolResponses: new Map<string, any>(),
  savedPdfs: [] as Array<{ pdfBuffer: Buffer; sopNumber: string; originalFileName: string }>,
  deletedKeys: [] as string[],
  streamMap: new Map<string, Buffer>(),
}));

vi.mock("../../server/db/client.ts", () => {
  const makeChain = () => {
    const chain: any = {
      from: () => chain,
      innerJoin: () => chain,
      leftJoin: () => chain,
      where: () => chain,
      limit: () => Promise.resolve(state.selectQueue.shift() ?? []),
      then: (resolve: any, reject: any) =>
        Promise.resolve(state.selectQueue.shift() ?? []).then(resolve, reject),
    };
    return chain;
  };

  return {
    db: {
      select: () => makeChain(),
    },
    pool: {
      query: vi.fn(async (text: string, params?: any[]) => {
        state.poolQueries.push({ text, params });
        for (const [needle, value] of state.poolResponses.entries()) {
          if (text.includes(needle)) return value;
        }
        if (text.includes(`FROM "sop_categories" WHERE "id"`)) {
          return { rows: [{ id: 1, code: "CLIN", name: "Clinical & Inpatient Care" }] };
        }
        if (text.includes(`SELECT sop_number FROM "sops"`)) {
          return { rows: [{ sop_number: "SOP-CLIN-002" }] };
        }
        if (text.includes(`INSERT INTO "sops"`)) {
          return {
            rows: [
              {
                id: 99,
                sopNumber: params?.[0] || "SOP-CLIN-003",
                title: params?.[1] || "Uploaded SOP",
                minioObjectKey: params?.[14] || "sops/SOP-CLIN-003-test.pdf",
                fileType: "pdf",
                fileSize: params?.[17] || "4 KB",
              },
            ],
          };
        }
        return { rows: [] };
      }),
    },
  };
});

vi.mock("../../server/routes/shared.ts", () => ({
  getCurrentStaff: vi.fn(async () => state.currentStaff),
  isManagementApprover: vi.fn(async () => false),
  jsonBody: vi.fn(async (c: any, schema: any) => schema.parse(await c.req.json())),
}));

vi.mock("../../server/utils/upload.ts", () => ({
  saveSopPdf: vi.fn(async (pdfBuffer: Buffer, sopNumber: string, originalFileName: string) => {
    state.savedPdfs.push({ pdfBuffer, sopNumber, originalFileName });
    return `sops/${sopNumber}-12345-${originalFileName.replace(/\.docx$/i, ".pdf")}`;
  }),
  getDocumentStream: vi.fn(async (objectKey: string) => {
    const buf = state.streamMap.get(objectKey);
    if (!buf) return null;
    return {
      stream: Readable.from(buf),
      mimeType: "application/pdf",
      filename: path.basename(objectKey),
    };
  }),
  deleteDocument: vi.fn(async (objectKey: string) => {
    state.deletedKeys.push(objectKey);
  }),
}));

import { sopRoutes } from "../../server/routes/sops";

async function createSampleDocxBuffer(
  paragraphText = "1.0 Purpose: Standardize clinical handover."
): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
     <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
       <Default Extension="xml" ContentType="application/xml"/>
       <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
       <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
     </Types>`
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
     <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
       <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
     </Relationships>`
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
     <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
       <w:body>
         <w:p><w:r><w:t>${paragraphText}</w:t></w:r></w:p>
         <w:tbl>
           <w:tr>
             <w:tc><w:p><w:r><w:t>Prepared By</w:t></w:r></w:p></w:tc>
             <w:tc><w:p><w:r><w:t>Nursing Supervisor</w:t></w:r></w:p></w:tc>
           </w:tr>
         </w:tbl>
       </w:body>
     </w:document>`
  );
  return await zip.generateAsync({ type: "nodebuffer" });
}

describe("Standard Operating Procedures (SOPs) Module", () => {
  describe("1. SOP Classification Engine", () => {
    it("should correctly classify medication and pharmacy policies", () => {
      const res = classifySop("Antibiotic Policy.docx", "");
      expect(res.categoryCode).toBe("MED");
      expect(res.defaultNumberPrefix).toBe("SOP-MED");
      expect(res.department).toBe("Dispensary / Pharmacy");
      expect(res.tags).toContain("Pharmacy");
    });

    it("should correctly classify critical care and OT procedures", () => {
      const res = classifySop("Operations Theatre OT.docx", "");
      expect(res.categoryCode).toBe("CRIT");
      expect(res.defaultNumberPrefix).toBe("SOP-CRIT");
      expect(res.department).toBe("Operation Theatre");
    });

    it("should correctly classify ICU and NICU procedures", () => {
      const resIcu = classifySop("SOP - ICU.docx", "");
      expect(resIcu.categoryCode).toBe("CRIT");
      expect(resIcu.department).toBe("ICU");

      const resNicu = classifySop("NICU STANDARD OPERATING PROCEDURE.docx", "");
      expect(resNicu.categoryCode).toBe("CRIT");
      expect(resNicu.department).toBe("NICU");
    });

    it("should correctly classify infection control and CSSD protocols", () => {
      const resInfect = classifySop("Infection control manual.doc", "");
      expect(resInfect.categoryCode).toBe("INFECT");
      expect(resInfect.defaultNumberPrefix).toBe("SOP-HIC");

      const resCssd = classifySop("SOP - CSSD.docx", "");
      expect(resCssd.categoryCode).toBe("INFECT");
      expect(resCssd.department).toBe("CSSD");
    });

    it("should correctly classify emergency and disaster safety", () => {
      const res = classifySop("EMERGENCY & DISASTER MANAGEMENT.doc", "");
      expect(res.categoryCode).toBe("SAFETY");
      expect(res.defaultNumberPrefix).toBe("SOP-SAFE");
      expect(res.department).toBe("Safety & Security");
    });

    it("should correctly classify medical records and governance policies", () => {
      const res = classifySop("Confidentiality integrity and security of information_Final.doc", "");
      expect(res.categoryCode).toBe("ADMIN");
      expect(res.defaultNumberPrefix).toBe("SOP-ADM");
      expect(res.department).toBe("Medical Records Department (MRD)");
    });

    it("should correctly classify laboratory standard operating procedures", () => {
      const res = classifySop("Laboratory SOP FINAL.doc", "");
      expect(res.categoryCode).toBe("DIAG");
      expect(res.defaultNumberPrefix).toBe("SOP-LAB");
    });
  });

  describe("2. Document Parsing & Extraction", () => {
    it("should extract structured data and clean title from sample file", async () => {
      const sampleFile = "data/sops/11-3.2 Medication storage_R02.docx";
      if (fs.existsSync(sampleFile)) {
        const extracted = await extractSopFromFile(
          sampleFile,
          "11-3.2 Medication storage_R02.docx",
          1
        );
        expect(extracted.version).toBe("Rev 02");
        expect(extracted.categoryCode).toBe("MED");
        expect(extracted.sopNumber).toBe("SOP-MED-001");
        expect(extracted.content.length).toBeGreaterThan(100);
        expect(extracted.title).toContain("Medication storage");
      }
    });

    it("should sanitize file names with trailing _Final or numbering prefixes", async () => {
      const res = await extractSopFromFile(
        "dummy/path",
        "21-10.9 Access to information in the medical record_Final.docx",
        5
      );
      expect(res.version).toBe("1.0 (Final)");
      expect(res.sopNumber).toBe("SOP-ADM-005");
      expect(res.title).toContain("Access to information in the medical record");
    });

    it("should extract text directly from an uploaded DOCX buffer", async () => {
      const buf = await createSampleDocxBuffer("1.0 Purpose: Ensure sterile ICU handwashing.");
      const extracted = await extractSopFromBuffer(buf, "SOP - ICU Handwashing.docx", 3);
      expect(extracted.categoryCode).toBe("CRIT");
      expect(extracted.content).toContain("Ensure sterile ICU handwashing.");
    });
  });

  describe("3. DOCX to PDF Conversion Engine", () => {
    it("should convert a valid DOCX buffer to a valid PDF buffer via pure-JS renderer", async () => {
      const docxBuf = await createSampleDocxBuffer(
        "1.0 Scope: Applies to all clinical nursing units."
      );
      const pdfBuf = await renderDocxBufferToPdfFallback(docxBuf, "Clinical_Handover.docx");
      expect(pdfBuf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
      expect(pdfBuf.length).toBeGreaterThan(500);
    });

    it("should reject empty or non-DOCX buffers with InvalidDocxError", async () => {
      await expect(convertDocxBufferToPdf(Buffer.from(""), "empty.docx")).rejects.toThrow(
        InvalidDocxError
      );
      await expect(
        convertDocxBufferToPdf(Buffer.from("not a zip archive"), "fake.docx")
      ).rejects.toThrow(InvalidDocxError);
    });
  });

  describe("4. Local Seed Fixtures Verification", () => {
    it("should have all 35 SOP documents available in DOCX format in local storage", () => {
      const sopsDir = path.resolve("data/sops");
      expect(fs.existsSync(sopsDir)).toBe(true);
      const docxFiles = fs.readdirSync(sopsDir).filter((f) => f.endsWith(".docx"));
      expect(docxFiles.length).toBe(35);
    });

    it("should have all 35 SOP documents available in PDF format in local storage", () => {
      const sopsDir = path.resolve("data/sops");
      expect(fs.existsSync(sopsDir)).toBe(true);
      const pdfFiles = fs.readdirSync(sopsDir).filter((f) => f.endsWith(".pdf"));
      expect(pdfFiles.length).toBe(35);
    });
  });
});

describe("SOP Routes: Permissions, DOCX Upload, and MinIO PDF Storage", () => {
  beforeEach(() => {
    state.sessionUser = { id: "u-admin", name: "Admin", email: "admin@acme.test", role: "admin" };
    state.currentStaff = null;
    state.selectQueue = [];
    state.poolQueries = [];
    state.poolResponses.clear();
    state.savedPdfs = [];
    state.deletedKeys = [];
    state.streamMap.clear();
  });

  function createTestApp() {
    const app = new Hono<any>();
    app.use("*", async (c, next) => {
      c.set("session", { user: state.sessionUser });
      await next();
    });
    app.route("/", sopRoutes);
    return app;
  }

  it("allows admin, hr, and nursing supervisor staff to upload a .docx SOP and saves it as PDF in MinIO", async () => {
    const app = createTestApp();
    const docxBuf = await createSampleDocxBuffer("1.0 Purpose: Nursing ward handover protocol.");

    // 1. Admin
    const fd1 = new FormData();
    fd1.append(
      "file",
      new File([docxBuf], "Ward_Handover.docx", {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      })
    );
    fd1.append("title", "Ward Handover Protocol");
    fd1.append("categoryId", "1");
    const resAdmin = await app.request("/sops", { method: "POST", body: fd1 });
    expect(resAdmin.status).toBe(201);
    const bodyAdmin = await resAdmin.json();
    expect(bodyAdmin.fileType).toBe("pdf");
    expect(bodyAdmin.minioObjectKey).toMatch(/^sops\/SOP-CLIN-003-.*\.pdf$/);

    // 2. HR
    state.sessionUser = { id: "u-hr", name: "HR", email: "hr@acme.test", role: "hr" };
    const fd2 = new FormData();
    fd2.append("file", new File([docxBuf], "HR_Sop.docx"));
    fd2.append("title", "HR Onboarding SOP");
    fd2.append("categoryId", "1");
    const resHr = await app.request("/sops", { method: "POST", body: fd2 });
    expect(resHr.status).toBe(201);

    // 3. Nursing Supervisor (active entry in nursing_supers table)
    state.sessionUser = { id: "u-ns", name: "Nurse Super", email: "ns@acme.test", role: "staff" };
    state.currentStaff = { staffId: 42, role: "Staff Nurse" };
    state.selectQueue = [[{ id: 7 }]]; // nursingSupers lookup matches
    const fd3 = new FormData();
    fd3.append("file", new File([docxBuf], "Nursing_Protocol.docx"));
    fd3.append("title", "Nursing ICU Protocol");
    fd3.append("categoryId", "1");
    const resNs = await app.request("/sops", { method: "POST", body: fd3 });
    expect(resNs.status).toBe(201);

    expect(state.savedPdfs.length).toBe(3);
    for (const saved of state.savedPdfs) {
      expect(saved.pdfBuffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    }
  });

  it("denies regular staff from uploading SOPs", async () => {
    const app = createTestApp();
    state.sessionUser = { id: "u-staff", name: "Staff", email: "staff@acme.test", role: "staff" };
    state.currentStaff = { staffId: 10, role: "Pharmacist" };
    state.selectQueue = [[], []]; // not nursingSuper, not Quality/Management/Operations dept

    const docxBuf = await createSampleDocxBuffer();
    const fd = new FormData();
    fd.append("file", new File([docxBuf], "Unauthorized.docx"));
    fd.append("title", "Unauthorized SOP");

    const res = await app.request("/sops", { method: "POST", body: fd });
    expect(res.status).toBe(403);
    expect(state.savedPdfs.length).toBe(0);
  });

  it("rejects non-DOCX file uploads with 400", async () => {
    const app = createTestApp();
    const fd = new FormData();
    fd.append(
      "file",
      new File([Buffer.from("%PDF-1.4 fake")], "already.pdf", { type: "application/pdf" })
    );
    fd.append("title", "Invalid Format");

    const res = await app.request("/sops", { method: "POST", body: fd });
    expect(res.status).toBe(400);
    expect(state.savedPdfs.length).toBe(0);
  });

  it("streams and downloads PDF from MinIO and removes sync-drive route", async () => {
    const app = createTestApp();
    const pdfKey = "sops/SOP-CLIN-003-12345-Ward_Handover.pdf";
    const fakePdf = Buffer.from("%PDF-1.4\n%fake-minio-pdf\n");
    state.streamMap.set(pdfKey, fakePdf);
    state.poolResponses.set(`SELECT sop_number, title, minio_object_key`, {
      rows: [
        {
          sop_number: "SOP-CLIN-003",
          title: "Ward Handover",
          minio_object_key: pdfKey,
          local_file_name: null,
        },
      ],
    });

    const pdfRes = await app.request("/sops/99/pdf");
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get("Content-Type")).toBe("application/pdf");
    expect(pdfRes.headers.get("Content-Disposition")).toContain("inline;");

    const dlRes = await app.request("/sops/99/download");
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get("Content-Type")).toBe("application/pdf");
    expect(dlRes.headers.get("Content-Disposition")).toContain("attachment;");

    const syncRes = await app.request("/sops/sync-drive", { method: "POST" });
    expect(syncRes.status).toBe(404);
  });
});
