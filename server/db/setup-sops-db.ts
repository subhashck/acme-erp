import { pool } from "./client.ts";
import fs from "fs";
import path from "path";
import { extractSopFromFile } from "../services/sop-extractor.ts";

export async function setupSopsDb() {
  console.log("Setting up and verifying PostgreSQL SOP schema tables...");

  const ddl = `
    CREATE SCHEMA IF NOT EXISTS "public";

    -- 1. Create sop_categories table
    CREATE TABLE IF NOT EXISTS "sop_categories" (
      "id" SERIAL PRIMARY KEY,
      "code" TEXT NOT NULL UNIQUE,
      "name" TEXT NOT NULL,
      "description" TEXT,
      "color" TEXT NOT NULL DEFAULT 'blue',
      "icon" TEXT NOT NULL DEFAULT 'FileText',
      "sort_order" INTEGER NOT NULL DEFAULT 0,
      "active" BOOLEAN NOT NULL DEFAULT true,
      "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
      "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS "idx_sop_categories_code" ON "sop_categories" ("code");

    -- 2. Create sops table
    CREATE TABLE IF NOT EXISTS "sops" (
      "id" SERIAL PRIMARY KEY,
      "sop_number" TEXT NOT NULL UNIQUE,
      "title" TEXT NOT NULL,
      "category_id" INTEGER REFERENCES "sop_categories"("id") ON DELETE SET NULL,
      "category_name" TEXT NOT NULL,
      "department" TEXT,
      "version" TEXT NOT NULL DEFAULT '1.0',
      "status" TEXT NOT NULL DEFAULT 'active',
      "description" TEXT,
      "content" TEXT,
      "prepared_by" TEXT,
      "reviewed_by" TEXT,
      "approved_by" TEXT,
      "effective_date" TEXT,
      "review_date" TEXT,
      "drive_file_id" TEXT,
      "drive_file_name" TEXT,
      "drive_view_url" TEXT,
      "file_type" TEXT NOT NULL DEFAULT 'docx',
      "file_size" TEXT,
      "local_file_name" TEXT,
      "tags" JSONB DEFAULT '[]'::jsonb,
      "compliance_standards" TEXT DEFAULT 'NABH 5th Edition',
      "confidentiality" TEXT NOT NULL DEFAULT 'internal',
      "acknowledgement_count" INTEGER NOT NULL DEFAULT 0,
      "view_count" INTEGER NOT NULL DEFAULT 0,
      "created_by_id" TEXT REFERENCES "user"("id") ON DELETE SET NULL,
      "created_at" TIMESTAMP NOT NULL DEFAULT NOW(),
      "updated_at" TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS "idx_sops_category" ON "sops" ("category_id", "category_name");
    CREATE INDEX IF NOT EXISTS "idx_sops_department" ON "sops" ("department");
    CREATE INDEX IF NOT EXISTS "idx_sops_status" ON "sops" ("status");
    CREATE INDEX IF NOT EXISTS "idx_sops_drive_id" ON "sops" ("drive_file_id");

    -- 3. Create sop_acknowledgements table
    CREATE TABLE IF NOT EXISTS "sop_acknowledgements" (
      "id" SERIAL PRIMARY KEY,
      "sop_id" INTEGER NOT NULL REFERENCES "sops"("id") ON DELETE CASCADE,
      "staff_id" INTEGER,
      "staff_name" TEXT NOT NULL,
      "staff_code" TEXT,
      "staff_department" TEXT,
      "staff_role" TEXT,
      "version" TEXT NOT NULL DEFAULT '1.0',
      "remarks" TEXT,
      "acknowledged_at" TIMESTAMP NOT NULL DEFAULT NOW(),
      CONSTRAINT "sop_ack_unique_per_version" UNIQUE ("sop_id", "staff_id", "version")
    );

    CREATE INDEX IF NOT EXISTS "idx_sop_ack_staff" ON "sop_acknowledgements" ("staff_id");
    CREATE INDEX IF NOT EXISTS "idx_sop_ack_sop" ON "sop_acknowledgements" ("sop_id");
  `;

  await pool.query(ddl);
  console.log("SOP tables & indexes created successfully.");

  // Seed default Categories
  const categories = [
    {
      code: "CLIN",
      name: "Clinical & Inpatient Care",
      description: "Clinical protocols, nursing procedures, ward care, patient admissions & discharge policies",
      color: "emerald",
      icon: "Stethoscope",
      sortOrder: 1,
    },
    {
      code: "MED",
      name: "Medication & Pharmacy Management",
      description: "Medication storage, dispensing, prescription policies, antibiotic protocols & high-alert drugs",
      color: "rose",
      icon: "Pill",
      sortOrder: 2,
    },
    {
      code: "CRIT",
      name: "Critical Care & Operation Theatre",
      description: "OT protocols, surgical site infection prevention, ICU/NICU care, anesthesia & emergency airway",
      color: "indigo",
      icon: "Activity",
      sortOrder: 3,
    },
    {
      code: "INFECT",
      name: "Infection Control & Hygiene",
      description: "Hospital infection control manual, CSSD sterile processing, fumigation & biological waste handling",
      color: "purple",
      icon: "ShieldCheck",
      sortOrder: 4,
    },
    {
      code: "SAFETY",
      name: "Emergency, Disaster & Security",
      description: "Disaster management, fire & non-fire emergency codes, hospital security & patient safety",
      color: "amber",
      icon: "AlertTriangle",
      sortOrder: 5,
    },
    {
      code: "FACILITY",
      name: "Facility, Engineering & Support",
      description: "Biomedical equipment management, medical gases manifold, housekeeping cleaning protocols & canteen",
      color: "cyan",
      icon: "Building2",
      sortOrder: 6,
    },
    {
      code: "ADMIN",
      name: "Medical Records & Administration",
      description: "Confidentiality, retention and destruction of medical records, access control & patient grievances",
      color: "blue",
      icon: "FileText",
      sortOrder: 7,
    },
    {
      code: "DIAG",
      name: "Diagnostics & Laboratory",
      description: "Laboratory standard procedures, critical alert values & radiology safety",
      color: "sky",
      icon: "FlaskConical",
      sortOrder: 8,
    },
  ];

  for (const cat of categories) {
    await pool.query(
      `INSERT INTO "sop_categories" ("code", "name", "description", "color", "icon", "sort_order")
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT ("code") DO UPDATE
       SET "name" = EXCLUDED."name",
           "description" = EXCLUDED."description",
           "color" = EXCLUDED."color",
           "icon" = EXCLUDED."icon",
           "sort_order" = EXCLUDED."sort_order"`,
      [cat.code, cat.name, cat.description, cat.color, cat.icon, cat.sortOrder]
    );
  }
  console.log("SOP categories seeded.");

  // Fetch category IDs
  const catRows = await pool.query(`SELECT id, code FROM "sop_categories"`);
  const catIdMap = new Map<string, number>();
  for (const row of catRows.rows) {
    catIdMap.set(row.code, row.id);
  }

  // Check local data directory
  const dataDir = path.resolve("data/sops");
  if (!fs.existsSync(dataDir)) {
    console.log("No data/sops directory found. Skipping initial documents ingestion.");
    return;
  }

  // Only ingest clean, converted .docx files (avoid binary .doc files)
  const files = fs.readdirSync(dataDir).filter((f) => f.endsWith(".docx")).sort();
  console.log(`Ingesting ${files.length} clean .docx SOP documents into database...`);

  // Cleanly reset sops table so IDs are sequential 1..35 and no legacy duplicates exist
  await pool.query(`TRUNCATE TABLE "sops" RESTART IDENTITY CASCADE`);

  let count = 0;
  for (let i = 0; i < files.length; i++) {
    const fileName = files[i];
    const filePath = path.join(dataDir, fileName);
    const stat = fs.statSync(filePath);
    const sizeKb = `${Math.round(stat.size / 1024)} KB`;
    const ext = fileName.endsWith(".docx") ? "docx" : "doc";

    const extracted = await extractSopFromFile(filePath, fileName, i + 1);
    const categoryId = catIdMap.get(extracted.categoryCode) || catIdMap.get("CLIN") || null;

    // Use filename as natural key or derive drive ID if present
    const driveViewUrl = `https://drive.google.com/drive/folders/1DUDjOTEmvyMRou1H6g2fAxk8NGUBMwTK`;

    await pool.query(
      `INSERT INTO "sops" (
        "sop_number", "title", "category_id", "category_name", "department",
        "version", "status", "description", "content", "prepared_by",
        "reviewed_by", "approved_by", "effective_date", "review_date",
        "drive_file_name", "drive_view_url", "file_type", "file_size",
        "local_file_name", "tags", "compliance_standards", "confidentiality"
      ) VALUES (
        $1, $2, $3, $4, $5,
        $6, $7, $8, $9, $10,
        $11, $12, $13, $14,
        $15, $16, $17, $18,
        $19, $20, $21, $22
      )
      ON CONFLICT ("sop_number") DO UPDATE
      SET "title" = EXCLUDED."title",
          "category_id" = EXCLUDED."category_id",
          "category_name" = EXCLUDED."category_name",
          "department" = EXCLUDED."department",
          "version" = EXCLUDED."version",
          "description" = EXCLUDED."description",
          "content" = EXCLUDED."content",
          "prepared_by" = EXCLUDED."prepared_by",
          "reviewed_by" = EXCLUDED."reviewed_by",
          "approved_by" = EXCLUDED."approved_by",
          "drive_file_name" = EXCLUDED."drive_file_name",
          "file_type" = EXCLUDED."file_type",
          "file_size" = EXCLUDED."file_size",
          "local_file_name" = EXCLUDED."local_file_name",
          "tags" = EXCLUDED."tags",
          "updated_at" = NOW()`,
      [
        extracted.sopNumber,
        extracted.title,
        categoryId,
        extracted.categoryName,
        extracted.department,
        extracted.version,
        "active",
        extracted.description,
        extracted.content,
        extracted.preparedBy || null,
        extracted.reviewedBy || null,
        extracted.approvedBy || null,
        extracted.effectiveDate,
        extracted.reviewDate,
        fileName,
        driveViewUrl,
        ext,
        sizeKb,
        fileName,
        JSON.stringify(extracted.tags),
        "NABH 5th Edition",
        "internal",
      ]
    );
    count++;
  }

  console.log(`Ingested/updated ${count} SOP documents successfully!`);
}

// Standalone execution support
if (process.argv[1] && process.argv[1].endsWith("setup-sops-db.ts")) {
  setupSopsDb()
    .then(() => {
      console.log("setupSopsDb finished successfully.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("setupSopsDb failed:", err);
      process.exit(1);
    });
}
