import { describe, it, expect, beforeAll } from "vitest";
import fs from "fs";
import path from "path";
import { classifySop, extractSopFromFile } from "../../server/services/sop-extractor";
import { pool } from "../../server/db/client";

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
        const extracted = await extractSopFromFile(sampleFile, "11-3.2 Medication storage_R02.docx", 1);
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
  });

  describe("3. Local Repository & Database Verification", () => {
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

    it("should have all 35 SOP records in PostgreSQL database if DB is reachable", async () => {
      try {
        const res = await pool.query(`SELECT COUNT(*)::int as count FROM "sops"`);
        expect(res.rows[0].count).toBe(35);
      } catch (e: any) {
        if (e.code === "ECONNREFUSED") return; // Vitest test container 5433 not active
        throw e;
      }
    });

    it("should have seeded the 8 standard SOP taxonomy categories if DB is reachable", async () => {
      try {
        const res = await pool.query(`SELECT COUNT(*)::int as count FROM "sop_categories"`);
        expect(res.rows[0].count).toBe(8);

        const codesRes = await pool.query(`SELECT code FROM "sop_categories" ORDER BY code`);
        const codes = codesRes.rows.map((r) => r.code);
        expect(codes).toContain("MED");
        expect(codes).toContain("CLIN");
        expect(codes).toContain("CRIT");
        expect(codes).toContain("INFECT");
        expect(codes).toContain("SAFETY");
        expect(codes).toContain("FACILITY");
        expect(codes).toContain("ADMIN");
        expect(codes).toContain("DIAG");
      } catch (e: any) {
        if (e.code === "ECONNREFUSED") return; // Vitest test container 5433 not active
        throw e;
      }
    });
  });
});
