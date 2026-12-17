import { pool } from "./client.ts";
import fs from "fs";
import path from "path";
import { extractSopFromFile } from "../services/sop-extractor.ts";
import { saveSopPdf } from "../utils/upload.ts";

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const SOPS_LEGACY_DRIVE_MIGRATION_SQL = `
  -- Idempotent migration from legacy Google Drive columns to MinIO columns
  DROP INDEX IF EXISTS "idx_sops_drive_id";
  ALTER TABLE "sops"
    DROP COLUMN IF EXISTS "drive_file_id",
    DROP COLUMN IF EXISTS "drive_file_name",
    DROP COLUMN IF EXISTS "drive_view_url";
  ALTER TABLE "sops"
    ADD COLUMN IF NOT EXISTS "minio_object_key" TEXT,
    ADD COLUMN IF NOT EXISTS "original_file_name" TEXT;
  ALTER TABLE "sops" ALTER COLUMN "file_type" SET DEFAULT 'pdf';
  CREATE INDEX IF NOT EXISTS "idx_sops_minio_key" ON "sops" ("minio_object_key");
`;

/**
 * Clean up legacy Google Drive columns and `idx_sops_drive_id` on an existing
 * `sops` table before `drizzle-kit push` runs (works around a drizzle-kit bug
 * where DROP COLUMN implicitly drops the index before a bare `DROP INDEX`).
 */
export async function prePushSopsMigration(): Promise<void> {
  const res = await pool.query<{ exists: string | null }>(
    `SELECT to_regclass('"public"."sops"')::text AS exists`
  );
  if (!res.rows[0]?.exists) {
    return;
  }
  await pool.query(SOPS_LEGACY_DRIVE_MIGRATION_SQL);
}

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
      "minio_object_key" TEXT,
      "original_file_name" TEXT,
      "file_type" TEXT NOT NULL DEFAULT 'pdf',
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

    ${SOPS_LEGACY_DRIVE_MIGRATION_SQL}

    CREATE INDEX IF NOT EXISTS "idx_sops_category" ON "sops" ("category_id", "category_name");
    CREATE INDEX IF NOT EXISTS "idx_sops_department" ON "sops" ("department");
    CREATE INDEX IF NOT EXISTS "idx_sops_status" ON "sops" ("status");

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

  const catRows = await pool.query(`SELECT id, code FROM "sop_categories"`);
  const catIdMap = new Map<string, number>();
  for (const row of catRows.rows) {
    catIdMap.set(row.code, row.id);
  }

  const dataDir = path.resolve("data/sops");
  if (!fs.existsSync(dataDir)) {
    console.log("No data/sops directory found. Skipping initial documents ingestion.");
    return;
  }

  const existingCountRes = await pool.query(`SELECT COUNT(*)::int as count FROM "sops"`);
  const existingCount = existingCountRes.rows[0]?.count || 0;

  if (existingCount === 0) {
    const files = fs.readdirSync(dataDir).filter((f) => f.endsWith(".docx")).sort();
    console.log(`Seeding ${files.length} initial SOP documents into database...`);

    let count = 0;
    for (let i = 0; i < files.length; i++) {
      const fileName = files[i];
      const filePath = path.join(dataDir, fileName);
      const pdfFileName = fileName.replace(/\.docx$/i, ".pdf");
      const pdfPath = path.join(dataDir, pdfFileName);
      const hasPdf = fs.existsSync(pdfPath);
      const stat = fs.statSync(hasPdf ? pdfPath : filePath);
      const fileSize = formatFileSize(stat.size);

      const extracted = await extractSopFromFile(filePath, fileName, i + 1);
      const categoryId = catIdMap.get(extracted.categoryCode) || catIdMap.get("CLIN") || null;

      let minioObjectKey: string | null = null;
      if (hasPdf) {
        try {
          const pdfBuffer = fs.readFileSync(pdfPath);
          minioObjectKey = await saveSopPdf(pdfBuffer, extracted.sopNumber, fileName);
        } catch (err: any) {
          console.warn(`[SOP Seed] MinIO unavailable for "${fileName}", keeping local fallback:`, err?.message || err);
        }
      }

      await pool.query(
        `INSERT INTO "sops" (
          "sop_number", "title", "category_id", "category_name", "department",
          "version", "status", "description", "content", "prepared_by",
          "reviewed_by", "approved_by", "effective_date", "review_date",
          "minio_object_key", "original_file_name", "file_type", "file_size",
          "local_file_name", "tags", "compliance_standards", "confidentiality"
        ) VALUES (
          $1, $2, $3, $4, $5,
          $6, $7, $8, $9, $10,
          $11, $12, $13, $14,
          $15, $16, $17, $18,
          $19, $20, $21, $22
        )
        ON CONFLICT ("sop_number") DO NOTHING`,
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
          minioObjectKey,
          fileName,
          "pdf",
          fileSize,
          fileName,
          JSON.stringify(extracted.tags),
          "NABH 5th Edition",
          "internal",
        ]
      );
      count++;
    }
    console.log(`Seeded ${count} initial SOP documents successfully!`);
    return;
  }

  // Backfill any existing local-seeded SOPs into MinIO when MinIO is reachable
  const unmigratedRes = await pool.query(
    `SELECT id, sop_number, local_file_name, original_file_name
     FROM "sops"
     WHERE "minio_object_key" IS NULL AND "local_file_name" IS NOT NULL`
  );
  for (const row of unmigratedRes.rows) {
    const baseName = row.local_file_name;
    const pdfPath = path.join(dataDir, baseName.replace(/\.(docx|doc)$/i, ".pdf"));
    if (!fs.existsSync(pdfPath)) continue;
    try {
      const pdfBuffer = fs.readFileSync(pdfPath);
      const minioObjectKey = await saveSopPdf(pdfBuffer, row.sop_number, baseName);
      await pool.query(
        `UPDATE "sops"
         SET "minio_object_key" = $1,
             "original_file_name" = COALESCE("original_file_name", $2),
             "file_type" = 'pdf',
             "file_size" = $3,
             "updated_at" = NOW()
         WHERE "id" = $4`,
        [minioObjectKey, baseName, formatFileSize(pdfBuffer.length), row.id]
      );
    } catch {
      // MinIO not reachable right now; keep local fallback intact
      break;
    }
  }
}

// Standalone execution support
const isMain =
  process.argv[1] &&
  (process.argv[1].endsWith("setup-sops-db.ts") ||
    process.argv[1].endsWith("setup-sops-db.js"));

if (isMain) {
  const isPrePush = process.argv.includes("--pre-push");
  const runner = isPrePush ? prePushSopsMigration : setupSopsDb;
  const label = isPrePush ? "prePushSopsMigration" : "setupSopsDb";
  runner()
    .then(async () => {
      if (isPrePush) {
        await pool.end();
      } else {
        console.log(`${label} finished successfully.`);
      }
      process.exit(0);
    })
    .catch(async (err) => {
      console.error(`${label} failed:`, err);
      await pool.end().catch(() => {});
      process.exit(1);
    });
}
