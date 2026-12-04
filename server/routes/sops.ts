import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import fs from "fs";
import path from "path";
import { db, pool } from "../db/client.ts";
import type { AuthEnv } from "../auth.ts";
import { departments, nursingSupers, staffDepartments } from "../db/schema.ts";
import { jsonBody, getCurrentStaff, isManagementApprover } from "./shared.ts";
import { convertDocxBufferToPdf, InvalidDocxError } from "../services/docx-to-pdf.ts";
import { extractSopFromBuffer } from "../services/sop-extractor.ts";
import { deleteDocument, getDocumentStream, saveSopPdf } from "../utils/upload.ts";

export const sopRoutes = new Hono<AuthEnv>();

const MAX_DOCX_BYTES = 25 * 1024 * 1024; // 25 MB

// ---------------------------------------------------------------------------
// Helpers & Permissions
// ---------------------------------------------------------------------------

function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function isNursingSupervisorRole(role?: string | null): boolean {
  const clean = (role || "").trim().toLowerCase();
  return (
    clean === "nursing_supervisor" ||
    clean === "nursing_super" ||
    /nursing\s*super/i.test(clean)
  );
}

export async function canManageSops(c: any): Promise<boolean> {
  const session = c.get("session");
  if (!session?.user) return false;

  const userRole = (session.user.role || "").trim().toLowerCase();
  if (userRole === "admin" || userRole === "hr" || isNursingSupervisorRole(userRole)) {
    return true;
  }

  const currentStaff = await getCurrentStaff(c);
  if (!currentStaff) return false;

  const staffRole = (currentStaff.role || "").trim().toLowerCase();
  if (staffRole === "admin" || staffRole === "hr" || isNursingSupervisorRole(staffRole)) {
    return true;
  }

  // Active Nursing Supervisor / Superintendent assignment
  const [ns] = await db
    .select({ id: nursingSupers.id })
    .from(nursingSupers)
    .where(and(eq(nursingSupers.staffId, currentStaff.staffId), eq(nursingSupers.active, true)))
    .limit(1);
  if (ns) return true;

  // Management Approver
  if (await isManagementApprover(c)) return true;

  // Quality / Management / Operations departments
  const activeDepts = await db
    .select({ name: departments.name })
    .from(staffDepartments)
    .innerJoin(departments, eq(staffDepartments.departmentId, departments.id))
    .where(and(eq(staffDepartments.staffId, currentStaff.staffId), eq(staffDepartments.status, "Active")));

  return activeDepts.some((d) => {
    const dept = (d.name || "").trim().toUpperCase();
    return dept === "QUALITY" || dept === "MANAGEMENT" || dept === "OPERATIONS";
  });
}

async function generateNextSopNumber(prefix: string): Promise<string> {
  const existing = await pool.query(
    `SELECT sop_number FROM "sops" WHERE "sop_number" LIKE $1`,
    [`${prefix}-%`]
  );
  let maxNum = 0;
  for (const row of existing.rows) {
    const match = String(row.sop_number || "").match(/-(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(3, "0")}`;
}

function validateDocxFile(file: unknown): file is File {
  if (!(file instanceof File) || file.size === 0) {
    return false;
  }
  return /\.docx$/i.test(file.name);
}

function parseTagsInput(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((t) => String(t).trim()).filter(Boolean);
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((t) => String(t).trim()).filter(Boolean);
        }
      } catch {
        // Fall back to comma-separated parsing
      }
    }
    return trimmed
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
  }
  return [];
}

async function resolveSopPdfResponse(
  c: any,
  id: number,
  disposition: "inline" | "attachment"
) {
  const sopRes = await pool.query(
    `SELECT sop_number, title, minio_object_key, local_file_name FROM "sops" WHERE "id" = $1`,
    [id]
  );
  if (sopRes.rows.length === 0) return c.json({ error: "SOP not found" }, 404);

  const { sop_number, title, minio_object_key, local_file_name } = sopRes.rows[0];
  const cleanTitle = (title || sop_number || "sop").replace(/[/\\?%*:|"<>]/g, "_");
  const contentDisposition = `${disposition}; filename="${encodeURIComponent(`${cleanTitle}.pdf`)}"`;

  // Primary storage: MinIO PDF object
  if (minio_object_key) {
    const docStream = await getDocumentStream(minio_object_key);
    if (docStream) {
      return new Response(docStream.stream as any, {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": contentDisposition,
        },
      });
    }
  }

  // Fallback for locally seeded SOPs if not yet migrated to MinIO
  if (local_file_name) {
    const dataDir = path.resolve("data/sops");
    const pdfCandidate = String(local_file_name).replace(/\.(docx|doc)$/i, ".pdf");
    const pdfPath = path.join(dataDir, pdfCandidate);
    if (fs.existsSync(pdfPath)) {
      const pdfBuffer = fs.readFileSync(pdfPath);
      c.header("Content-Disposition", contentDisposition);
      c.header("Content-Type", "application/pdf");
      c.header("Content-Length", String(pdfBuffer.length));
      return c.body(pdfBuffer);
    }
  }

  return c.json({ error: "PDF document not available for this SOP" }, 404);
}

// ---------------------------------------------------------------------------
// 1. Summary Statistics & KPI Aggregates
// ---------------------------------------------------------------------------
sopRoutes.get("/sops/summary", async (c) => {
  const session = c.get("session");
  if (!session?.user) return c.json({ error: "Unauthorized" }, 401);

  const [totalRes, activeRes, underReviewRes, acksRes] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int as count FROM "sops"`),
    pool.query(`SELECT COUNT(*)::int as count FROM "sops" WHERE "status" = 'active'`),
    pool.query(`SELECT COUNT(*)::int as count FROM "sops" WHERE "status" = 'under_review'`),
    pool.query(`SELECT COUNT(*)::int as count FROM "sop_acknowledgements"`),
  ]);

  const catDistributionRes = await pool.query(`
    SELECT "category_name" as name, COUNT(*)::int as count
    FROM "sops"
    GROUP BY "category_name"
    ORDER BY count DESC
  `);

  const deptDistributionRes = await pool.query(`
    SELECT COALESCE("department", 'General') as name, COUNT(*)::int as count
    FROM "sops"
    GROUP BY "department"
    ORDER BY count DESC
  `);

  return c.json({
    totalSops: totalRes.rows[0]?.count || 0,
    activeSops: activeRes.rows[0]?.count || 0,
    underReviewSops: underReviewRes.rows[0]?.count || 0,
    totalAcknowledgements: acksRes.rows[0]?.count || 0,
    categoryDistribution: catDistributionRes.rows,
    departmentDistribution: deptDistributionRes.rows,
  });
});

// ---------------------------------------------------------------------------
// 2. Categories Master List with SOP counts
// ---------------------------------------------------------------------------
sopRoutes.get("/sops/categories", async (c) => {
  const session = c.get("session");
  if (!session?.user) return c.json({ error: "Unauthorized" }, 401);

  const res = await pool.query(`
    SELECT
      c.id, c.code, c.name, c.description, c.color, c.icon, c.sort_order, c.active,
      COUNT(s.id)::int as sop_count
    FROM "sop_categories" c
    LEFT JOIN "sops" s ON s.category_id = c.id
    WHERE c.active = true
    GROUP BY c.id
    ORDER BY c.sort_order ASC, c.name ASC
  `);

  return c.json(res.rows);
});

// ---------------------------------------------------------------------------
// 3. List SOPs with Search, Filters & Server-Side Pagination
// ---------------------------------------------------------------------------
sopRoutes.get("/sops", async (c) => {
  const session = c.get("session");
  if (!session?.user) return c.json({ error: "Unauthorized" }, 401);

  const currentStaff = await getCurrentStaff(c);
  const staffId = currentStaff?.staffId || null;

  const url = new URL(c.req.url);
  const pageParam = url.searchParams.get("page");
  const pageSizeParam = url.searchParams.get("pageSize");
  const search = url.searchParams.get("search")?.trim() || "";
  const category = url.searchParams.get("category")?.trim() || "";
  const department = url.searchParams.get("department")?.trim() || "";
  const status = url.searchParams.get("status")?.trim() || "";

  const page = pageParam ? Math.max(1, parseInt(pageParam, 10) || 1) : null;
  const pageSize = pageSizeParam ? Math.min(100, Math.max(1, parseInt(pageSizeParam, 10) || 20)) : 20;

  const conditions: any[] = [];
  const params: any[] = [];
  let paramIdx = 1;

  if (search) {
    conditions.push(`(
      s.sop_number ILIKE $${paramIdx} OR
      s.title ILIKE $${paramIdx} OR
      s.description ILIKE $${paramIdx} OR
      s.department ILIKE $${paramIdx} OR
      s.category_name ILIKE $${paramIdx} OR
      s.prepared_by ILIKE $${paramIdx} OR
      s.approved_by ILIKE $${paramIdx} OR
      s.content ILIKE $${paramIdx}
    )`);
    params.push(`%${search}%`);
    paramIdx++;
  }

  if (category) {
    conditions.push(`(s.category_name = $${paramIdx} OR s.category_id::text = $${paramIdx})`);
    params.push(category);
    paramIdx++;
  }

  if (department) {
    conditions.push(`s.department = $${paramIdx}`);
    params.push(department);
    paramIdx++;
  }

  if (status) {
    conditions.push(`s.status = $${paramIdx}`);
    params.push(status);
    paramIdx++;
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const countSql = `SELECT COUNT(*)::int as count FROM "sops" s ${whereClause}`;
  const totalRes = await pool.query(countSql, params);
  const totalRecords = totalRes.rows[0]?.count || 0;

  let paginationSql = "";
  if (page) {
    const offset = (page - 1) * pageSize;
    paginationSql = `LIMIT ${pageSize} OFFSET ${offset}`;
  }

  const currentStaffAckJoin = staffId
    ? `LEFT JOIN "sop_acknowledgements" my_ack ON my_ack.sop_id = s.id AND my_ack.staff_id = ${Number(staffId)}`
    : ``;

  const querySql = `
    SELECT
      s.id,
      s.sop_number as "sopNumber",
      s.title,
      s.category_id as "categoryId",
      s.category_name as "categoryName",
      s.department,
      s.version,
      s.status,
      s.description,
      s.prepared_by as "preparedBy",
      s.reviewed_by as "reviewedBy",
      s.approved_by as "approvedBy",
      s.effective_date as "effectiveDate",
      s.review_date as "reviewDate",
      s.minio_object_key as "minioObjectKey",
      s.original_file_name as "originalFileName",
      s.file_type as "fileType",
      s.file_size as "fileSize",
      s.local_file_name as "localFileName",
      s.tags,
      s.compliance_standards as "complianceStandards",
      s.confidentiality,
      s.acknowledgement_count as "acknowledgementCount",
      s.view_count as "viewCount",
      s.created_at as "createdAt",
      s.updated_at as "updatedAt",
      ${staffId ? `(my_ack.id IS NOT NULL)` : `false`} as "isAcknowledgedByMe"
    FROM "sops" s
    ${currentStaffAckJoin}
    ${whereClause}
    ORDER BY s.sop_number ASC
    ${paginationSql}
  `;

  const rowsRes = await pool.query(querySql, params);

  if (!page) {
    return c.json(rowsRes.rows);
  }

  return c.json({
    data: rowsRes.rows,
    pagination: {
      page,
      pageSize,
      totalRecords,
      totalPages: Math.ceil(totalRecords / pageSize),
    },
  });
});

// ---------------------------------------------------------------------------
// 4. Get Single SOP Detail with Acknowledgement Ledger
// ---------------------------------------------------------------------------
sopRoutes.get("/sops/:id", async (c) => {
  const session = c.get("session");
  if (!session?.user) return c.json({ error: "Unauthorized" }, 401);

  const id = parseInt(c.req.param("id") || "0", 10);
  if (isNaN(id) || id <= 0) return c.json({ error: "Invalid SOP ID" }, 400);

  pool.query(`UPDATE "sops" SET "view_count" = "view_count" + 1 WHERE "id" = $1`, [id]).catch(() => {});

  const currentStaff = await getCurrentStaff(c);
  const staffId = currentStaff?.staffId || null;

  const sopRes = await pool.query(
    `SELECT
      s.id,
      s.sop_number as "sopNumber",
      s.title,
      s.category_id as "categoryId",
      s.category_name as "categoryName",
      s.department,
      s.version,
      s.status,
      s.description,
      s.content,
      s.prepared_by as "preparedBy",
      s.reviewed_by as "reviewedBy",
      s.approved_by as "approvedBy",
      s.effective_date as "effectiveDate",
      s.review_date as "reviewDate",
      s.minio_object_key as "minioObjectKey",
      s.original_file_name as "originalFileName",
      s.file_type as "fileType",
      s.file_size as "fileSize",
      s.local_file_name as "localFileName",
      s.tags,
      s.compliance_standards as "complianceStandards",
      s.confidentiality,
      s.acknowledgement_count as "acknowledgementCount",
      s.view_count as "viewCount",
      s.created_at as "createdAt",
      s.updated_at as "updatedAt"
    FROM "sops" s
    WHERE s.id = $1`,
    [id]
  );

  if (sopRes.rows.length === 0) {
    return c.json({ error: "SOP not found" }, 404);
  }

  const sop = sopRes.rows[0];

  const acksRes = await pool.query(
    `SELECT
      a.id,
      a.staff_id as "staffId",
      a.staff_name as "staffName",
      a.staff_code as "staffCode",
      a.staff_department as "staffDepartment",
      a.staff_role as "staffRole",
      a.version,
      a.remarks,
      a.acknowledged_at as "acknowledgedAt"
    FROM "sop_acknowledgements" a
    WHERE a.sop_id = $1
    ORDER BY a.acknowledged_at DESC`,
    [id]
  );

  const isAcknowledgedByMe = staffId
    ? acksRes.rows.some((a) => Number(a.staffId) === Number(staffId))
    : false;

  return c.json({
    ...sop,
    acknowledgements: acksRes.rows,
    isAcknowledgedByMe,
  });
});

// ---------------------------------------------------------------------------
// 5. Staff Acknowledge SOP Compliance
// ---------------------------------------------------------------------------
const acknowledgeBodySchema = z.object({
  remarks: z.string().optional(),
});

sopRoutes.post("/sops/:id/acknowledge", async (c) => {
  const session = c.get("session");
  if (!session?.user) return c.json({ error: "Unauthorized" }, 401);

  const id = parseInt(c.req.param("id") || "0", 10);
  if (isNaN(id) || id <= 0) return c.json({ error: "Invalid SOP ID" }, 400);

  const sopRes = await pool.query(`SELECT id, version FROM "sops" WHERE "id" = $1`, [id]);
  if (sopRes.rows.length === 0) return c.json({ error: "SOP not found" }, 404);

  const sop = sopRes.rows[0];
  const currentStaff = await getCurrentStaff(c);

  const staffId = currentStaff?.staffId || null;
  const staffName = currentStaff?.name || session.user.name || "Staff Member";
  const staffCode = currentStaff?.employeeCode || null;
  const staffRole = currentStaff?.role || session.user.role || null;

  let staffDepartment: string | null = null;
  if (currentStaff?.staffId) {
    const [deptRow] = await db
      .select({ name: departments.name })
      .from(staffDepartments)
      .innerJoin(departments, eq(staffDepartments.departmentId, departments.id))
      .where(and(eq(staffDepartments.staffId, currentStaff.staffId), eq(staffDepartments.status, "Active")))
      .limit(1);
    staffDepartment = deptRow?.name || null;
  }

  const { remarks } = await jsonBody(c, acknowledgeBodySchema);

  await pool.query(
    `INSERT INTO "sop_acknowledgements" (
      "sop_id", "staff_id", "staff_name", "staff_code", "staff_department", "staff_role", "version", "remarks"
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    ON CONFLICT ("sop_id", "staff_id", "version") DO UPDATE
    SET "acknowledged_at" = NOW(),
        "remarks" = EXCLUDED."remarks"`,
    [id, staffId, staffName, staffCode, staffDepartment, staffRole, sop.version, remarks || null]
  );

  await pool.query(
    `UPDATE "sops"
     SET "acknowledgement_count" = (SELECT COUNT(*) FROM "sop_acknowledgements" WHERE "sop_id" = $1)
     WHERE "id" = $1`,
    [id]
  );

  return c.json({ success: true, message: "SOP successfully acknowledged." });
});

// ---------------------------------------------------------------------------
// 6. Download & Stream SOP PDF from MinIO (with local seed fallback)
// ---------------------------------------------------------------------------
sopRoutes.get("/sops/:id/download", async (c) => {
  const session = c.get("session");
  if (!session?.user) return c.json({ error: "Unauthorized" }, 401);

  const id = parseInt(c.req.param("id") || "0", 10);
  if (isNaN(id) || id <= 0) return c.json({ error: "Invalid SOP ID" }, 400);

  return resolveSopPdfResponse(c, id, "attachment");
});

sopRoutes.get("/sops/:id/pdf", async (c) => {
  const session = c.get("session");
  if (!session?.user) return c.json({ error: "Unauthorized" }, 401);

  const id = parseInt(c.req.param("id") || "0", 10);
  if (isNaN(id) || id <= 0) return c.json({ error: "Invalid SOP ID" }, 400);

  return resolveSopPdfResponse(c, id, "inline");
});

// ---------------------------------------------------------------------------
// 7. Upload & Create New SOP (.docx -> PDF saved in MinIO)
// ---------------------------------------------------------------------------
sopRoutes.post("/sops", async (c) => {
  const allowed = await canManageSops(c);
  if (!allowed) {
    return c.json(
      { error: "Access denied. Admin, HR, or Nursing Supervisor privileges required." },
      403
    );
  }

  const session = c.get("session");
  const contentType = c.req.header("content-type") || "";
  if (!contentType.includes("multipart/form-data")) {
    return c.json(
      { error: "Multipart form upload with a .docx file is required." },
      400
    );
  }

  const body = await c.req.parseBody();
  const fileEntry = body["file"] || body["document"];

  if (!validateDocxFile(fileEntry)) {
    return c.json(
      { error: "Please upload a valid .docx Word document." },
      400
    );
  }
  if (fileEntry.size > MAX_DOCX_BYTES) {
    return c.json({ error: "Uploaded .docx file exceeds the 25 MB size limit." }, 400);
  }

  const docxBuffer = Buffer.from(await fileEntry.arrayBuffer());

  let pdfBuffer: Buffer;
  try {
    pdfBuffer = await convertDocxBufferToPdf(docxBuffer, fileEntry.name);
  } catch (err: any) {
    if (err instanceof InvalidDocxError) {
      return c.json({ error: err.message }, 400);
    }
    console.error("[SOP Upload] DOCX to PDF conversion failed:", err);
    return c.json({ error: "Failed to convert .docx document to PDF." }, 500);
  }

  const extracted = await extractSopFromBuffer(docxBuffer, fileEntry.name, 1);

  const rawTitle = String(body["title"] ?? "").trim();
  const title = rawTitle.length >= 3 ? rawTitle : extracted.title;

  const rawCategoryId = Number(body["categoryId"]);
  let categoryId: number | null = Number.isInteger(rawCategoryId) && rawCategoryId > 0 ? rawCategoryId : null;
  let categoryCode = extracted.categoryCode;
  let categoryName = String(body["categoryName"] ?? "").trim() || extracted.categoryName;

  if (categoryId) {
    const catRes = await pool.query(
      `SELECT id, code, name FROM "sop_categories" WHERE "id" = $1`,
      [categoryId]
    );
    if (catRes.rows[0]) {
      categoryId = catRes.rows[0].id;
      categoryCode = catRes.rows[0].code;
      categoryName = catRes.rows[0].name;
    }
  } else {
    const catRes = await pool.query(
      `SELECT id, code, name FROM "sop_categories" WHERE "code" = $1 LIMIT 1`,
      [categoryCode]
    );
    if (catRes.rows[0]) {
      categoryId = catRes.rows[0].id;
      categoryName = catRes.rows[0].name;
    }
  }

  const prefix = categoryCode ? `SOP-${categoryCode}` : "SOP-GEN";
  const sopNumber = await generateNextSopNumber(prefix);

  let minioObjectKey: string;
  try {
    minioObjectKey = await saveSopPdf(pdfBuffer, sopNumber, fileEntry.name);
  } catch (err: any) {
    console.error("[MinIO] Failed to store SOP PDF:", err);
    return c.json({ error: "Failed to save converted PDF to MinIO storage." }, 500);
  }

  const department = String(body["department"] ?? "").trim() || extracted.department || null;
  const version = String(body["version"] ?? "").trim() || extracted.version || "1.0";
  const statusRaw = String(body["status"] ?? "active").trim();
  const status = ["active", "under_review", "archived", "draft"].includes(statusRaw)
    ? statusRaw
    : "active";
  const description = String(body["description"] ?? "").trim() || extracted.description || null;
  const content = String(body["content"] ?? "").trim() || extracted.content || null;
  const preparedBy = String(body["preparedBy"] ?? "").trim() || extracted.preparedBy || null;
  const reviewedBy = String(body["reviewedBy"] ?? "").trim() || extracted.reviewedBy || null;
  const approvedBy = String(body["approvedBy"] ?? "").trim() || extracted.approvedBy || null;
  const effectiveDate = String(body["effectiveDate"] ?? "").trim() || extracted.effectiveDate || null;
  const reviewDate = String(body["reviewDate"] ?? "").trim() || extracted.reviewDate || null;
  const parsedTags = parseTagsInput(body["tags"]);
  const tags = parsedTags.length > 0 ? parsedTags : extracted.tags;
  const complianceStandards =
    String(body["complianceStandards"] ?? "").trim() || "NABH 5th Edition";
  const confRaw = String(body["confidentiality"] ?? "internal").trim();
  const confidentiality = ["public", "internal", "confidential"].includes(confRaw)
    ? confRaw
    : "internal";
  const fileSize = formatFileSize(pdfBuffer.length);

  const insertRes = await pool.query(
    `INSERT INTO "sops" (
      "sop_number", "title", "category_id", "category_name", "department",
      "version", "status", "description", "content", "prepared_by",
      "reviewed_by", "approved_by", "effective_date", "review_date",
      "minio_object_key", "original_file_name", "file_type", "file_size",
      "tags", "compliance_standards", "confidentiality", "created_by_id"
    ) VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8, $9, $10,
      $11, $12, $13, $14,
      $15, $16, $17, $18,
      $19, $20, $21, $22
    ) RETURNING id, sop_number as "sopNumber", title, minio_object_key as "minioObjectKey", file_type as "fileType", file_size as "fileSize"`,
    [
      sopNumber,
      title,
      categoryId,
      categoryName,
      department,
      version,
      status,
      description,
      content,
      preparedBy,
      reviewedBy,
      approvedBy,
      effectiveDate,
      reviewDate,
      minioObjectKey,
      fileEntry.name,
      "pdf",
      fileSize,
      JSON.stringify(tags),
      complianceStandards,
      confidentiality,
      session?.user?.id || null,
    ]
  );

  return c.json(insertRes.rows[0], 201);
});

// ---------------------------------------------------------------------------
// 8. Update SOP (Metadata and/or replacement .docx converted to PDF in MinIO)
// ---------------------------------------------------------------------------
const updateSopSchema = z.object({
  title: z.string().min(3).optional(),
  categoryId: z.number().int().positive().optional(),
  categoryName: z.string().optional(),
  department: z.string().optional().nullable(),
  version: z.string().optional(),
  status: z.enum(["active", "under_review", "archived", "draft"]).optional(),
  description: z.string().optional().nullable(),
  content: z.string().optional().nullable(),
  preparedBy: z.string().optional().nullable(),
  reviewedBy: z.string().optional().nullable(),
  approvedBy: z.string().optional().nullable(),
  effectiveDate: z.string().optional().nullable(),
  reviewDate: z.string().optional().nullable(),
  tags: z.array(z.string()).optional(),
  complianceStandards: z.string().optional(),
  confidentiality: z.enum(["public", "internal", "confidential"]).optional(),
});

sopRoutes.put("/sops/:id", async (c) => {
  const allowed = await canManageSops(c);
  if (!allowed) {
    return c.json(
      { error: "Access denied. Admin, HR, or Nursing Supervisor privileges required." },
      403
    );
  }

  const id = parseInt(c.req.param("id") || "0", 10);
  if (isNaN(id) || id <= 0) return c.json({ error: "Invalid SOP ID" }, 400);

  const existingRes = await pool.query(
    `SELECT id, sop_number, minio_object_key FROM "sops" WHERE "id" = $1`,
    [id]
  );
  if (existingRes.rows.length === 0) return c.json({ error: "SOP not found" }, 404);
  const existing = existingRes.rows[0];

  const contentType = c.req.header("content-type") || "";
  let data: z.infer<typeof updateSopSchema> = {};
  let newFile: File | null = null;

  if (contentType.includes("multipart/form-data")) {
    const body = await c.req.parseBody();
    const fileEntry = body["file"] || body["document"];
    if (fileEntry !== undefined && fileEntry !== null && fileEntry !== "") {
      if (!validateDocxFile(fileEntry)) {
        return c.json({ error: "Please upload a valid .docx Word document." }, 400);
      }
      if (fileEntry.size > MAX_DOCX_BYTES) {
        return c.json({ error: "Uploaded .docx file exceeds the 25 MB size limit." }, 400);
      }
      newFile = fileEntry;
    }

    const rawObj: Record<string, any> = {};
    for (const key of [
      "title",
      "categoryName",
      "department",
      "version",
      "status",
      "description",
      "content",
      "preparedBy",
      "reviewedBy",
      "approvedBy",
      "effectiveDate",
      "reviewDate",
      "complianceStandards",
      "confidentiality",
    ]) {
      if (body[key] !== undefined) rawObj[key] = String(body[key]);
    }
    if (body["categoryId"] !== undefined && String(body["categoryId"]).trim() !== "") {
      rawObj.categoryId = Number(body["categoryId"]);
    }
    if (body["tags"] !== undefined) {
      rawObj.tags = parseTagsInput(body["tags"]);
    }
    data = updateSopSchema.parse(rawObj);
  } else {
    data = await jsonBody(c, updateSopSchema);
  }

  const updates: string[] = [];
  const params: any[] = [id];
  let pIdx = 2;

  if (newFile) {
    const docxBuffer = Buffer.from(await newFile.arrayBuffer());
    let pdfBuffer: Buffer;
    try {
      pdfBuffer = await convertDocxBufferToPdf(docxBuffer, newFile.name);
    } catch (err: any) {
      if (err instanceof InvalidDocxError) {
        return c.json({ error: err.message }, 400);
      }
      console.error("[SOP Update] DOCX to PDF conversion failed:", err);
      return c.json({ error: "Failed to convert .docx document to PDF." }, 500);
    }

    const extracted = await extractSopFromBuffer(docxBuffer, newFile.name, 1);
    let newObjectKey: string;
    try {
      newObjectKey = await saveSopPdf(pdfBuffer, existing.sop_number, newFile.name);
    } catch (err: any) {
      console.error("[MinIO] Failed to store updated SOP PDF:", err);
      return c.json({ error: "Failed to save converted PDF to MinIO storage." }, 500);
    }

    if (existing.minio_object_key) {
      deleteDocument(existing.minio_object_key).catch((err) => {
        console.warn("[MinIO] Failed to clean up old SOP PDF:", err?.message || err);
      });
    }

    updates.push(`"minio_object_key" = $${pIdx++}`);
    params.push(newObjectKey);
    updates.push(`"original_file_name" = $${pIdx++}`);
    params.push(newFile.name);
    updates.push(`"file_type" = $${pIdx++}`);
    params.push("pdf");
    updates.push(`"file_size" = $${pIdx++}`);
    params.push(formatFileSize(pdfBuffer.length));
    updates.push(`"local_file_name" = NULL`);

    if (data.content === undefined) {
      updates.push(`"content" = $${pIdx++}`);
      params.push(extracted.content);
    }
  }

  if (data.title !== undefined) {
    updates.push(`"title" = $${pIdx++}`);
    params.push(data.title);
  }
  if (data.categoryId !== undefined) {
    updates.push(`"category_id" = $${pIdx++}`);
    params.push(data.categoryId);
  }
  if (data.categoryName !== undefined) {
    updates.push(`"category_name" = $${pIdx++}`);
    params.push(data.categoryName);
  }
  if (data.department !== undefined) {
    updates.push(`"department" = $${pIdx++}`);
    params.push(data.department);
  }
  if (data.version !== undefined) {
    updates.push(`"version" = $${pIdx++}`);
    params.push(data.version);
  }
  if (data.status !== undefined) {
    updates.push(`"status" = $${pIdx++}`);
    params.push(data.status);
  }
  if (data.description !== undefined) {
    updates.push(`"description" = $${pIdx++}`);
    params.push(data.description);
  }
  if (data.content !== undefined) {
    updates.push(`"content" = $${pIdx++}`);
    params.push(data.content);
  }
  if (data.preparedBy !== undefined) {
    updates.push(`"prepared_by" = $${pIdx++}`);
    params.push(data.preparedBy);
  }
  if (data.reviewedBy !== undefined) {
    updates.push(`"reviewed_by" = $${pIdx++}`);
    params.push(data.reviewedBy);
  }
  if (data.approvedBy !== undefined) {
    updates.push(`"approved_by" = $${pIdx++}`);
    params.push(data.approvedBy);
  }
  if (data.effectiveDate !== undefined) {
    updates.push(`"effective_date" = $${pIdx++}`);
    params.push(data.effectiveDate);
  }
  if (data.reviewDate !== undefined) {
    updates.push(`"review_date" = $${pIdx++}`);
    params.push(data.reviewDate);
  }
  if (data.tags !== undefined) {
    updates.push(`"tags" = $${pIdx++}`);
    params.push(JSON.stringify(data.tags));
  }
  if (data.complianceStandards !== undefined) {
    updates.push(`"compliance_standards" = $${pIdx++}`);
    params.push(data.complianceStandards);
  }
  if (data.confidentiality !== undefined) {
    updates.push(`"confidentiality" = $${pIdx++}`);
    params.push(data.confidentiality);
  }

  updates.push(`"updated_at" = NOW()`);

  const updateSql = `UPDATE "sops" SET ${updates.join(", ")} WHERE "id" = $1 RETURNING id`;
  await pool.query(updateSql, params);

  return c.json({ success: true, message: "SOP updated successfully." });
});

// ---------------------------------------------------------------------------
// 9. Delete SOP (removes MinIO PDF object & database record)
// ---------------------------------------------------------------------------
sopRoutes.delete("/sops/:id", async (c) => {
  const allowed = await canManageSops(c);
  if (!allowed) {
    return c.json(
      { error: "Access denied. Admin, HR, or Nursing Supervisor privileges required." },
      403
    );
  }

  const id = parseInt(c.req.param("id") || "0", 10);
  if (isNaN(id) || id <= 0) return c.json({ error: "Invalid SOP ID" }, 400);

  const existingRes = await pool.query(
    `SELECT id, minio_object_key FROM "sops" WHERE "id" = $1`,
    [id]
  );
  if (existingRes.rows.length === 0) return c.json({ error: "SOP not found" }, 404);

  const { minio_object_key } = existingRes.rows[0];
  if (minio_object_key) {
    deleteDocument(minio_object_key).catch((err) => {
      console.warn("[MinIO] Failed to delete SOP PDF:", err?.message || err);
    });
  }

  await pool.query(`DELETE FROM "sops" WHERE "id" = $1`, [id]);
  return c.json({ success: true, message: "SOP deleted successfully." });
});
