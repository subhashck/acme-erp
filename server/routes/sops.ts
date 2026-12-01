import { Hono } from "hono";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { z } from "zod";
import fs from "fs";
import path from "path";
import { db, pool } from "../db/client.ts";
import type { AuthEnv } from "../auth.ts";
import { sops, sopCategories, sopAcknowledgements } from "../db/schema-sops.ts";
import { jsonBody, requireAdmin, getCurrentStaff, idParam } from "./shared.ts";
import { setupSopsDb } from "../db/setup-sops-db.ts";

export const sopRoutes = new Hono<AuthEnv>();

// ---------------------------------------------------------------------------
// Helpers & Permissions
// ---------------------------------------------------------------------------

async function canManageSops(c: any): Promise<boolean> {
  const session = c.get("session");
  const role = session?.user?.role;
  if (role === "admin") return true;

  const currentStaff = await getCurrentStaff(c);
  if (!currentStaff) return false;

  const dept = (currentStaff.departmentName || "").toUpperCase();
  const staffRole = (currentStaff.role || "").toLowerCase();
  return (
    role === "hr" ||
    staffRole === "hr" ||
    dept === "QUALITY" ||
    dept === "MANAGEMENT" ||
    dept === "OPERATIONS"
  );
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

  // Total count query
  const countSql = `SELECT COUNT(*)::int as count FROM "sops" s ${whereClause}`;
  const totalRes = await pool.query(countSql, params);
  const totalRecords = totalRes.rows[0]?.count || 0;

  // Pagination limit & offset
  let paginationSql = "";
  if (page) {
    const offset = (page - 1) * pageSize;
    paginationSql = `LIMIT ${pageSize} OFFSET ${offset}`;
  }

  // Check acknowledgement by current staff member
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
      s.drive_file_id as "driveFileId",
      s.drive_file_name as "driveFileName",
      s.drive_view_url as "driveViewUrl",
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

  // Increment view count asynchronously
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
      s.drive_file_id as "driveFileId",
      s.drive_file_name as "driveFileName",
      s.drive_view_url as "driveViewUrl",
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

  // Fetch acknowledgements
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
  const staffDepartment = currentStaff?.departmentName || null;
  const staffRole = currentStaff?.designationName || null;
  const { remarks } = await jsonBody(c, acknowledgeBodySchema);

  // Insert or update acknowledgement
  await pool.query(
    `INSERT INTO "sop_acknowledgements" (
      "sop_id", "staff_id", "staff_name", "staff_code", "staff_department", "staff_role", "version", "remarks"
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    ON CONFLICT ("sop_id", "staff_id", "version") DO UPDATE
    SET "acknowledged_at" = NOW(),
        "remarks" = EXCLUDED."remarks"`,
    [id, staffId, staffName, staffCode, staffDepartment, staffRole, sop.version, remarks || null]
  );

  // Update counter
  await pool.query(
    `UPDATE "sops" 
     SET "acknowledgement_count" = (SELECT COUNT(*) FROM "sop_acknowledgements" WHERE "sop_id" = $1)
     WHERE "id" = $1`,
    [id]
  );

  return c.json({ success: true, message: "SOP successfully acknowledged." });
});

// ---------------------------------------------------------------------------
// 6. Download SOP Document (PDF by default, or DOCX if format=docx)
// ---------------------------------------------------------------------------
sopRoutes.get("/sops/:id/download", async (c) => {
  const session = c.get("session");
  if (!session?.user) return c.json({ error: "Unauthorized" }, 401);

  const id = parseInt(c.req.param("id") || "0", 10);
  if (isNaN(id) || id <= 0) return c.json({ error: "Invalid SOP ID" }, 400);

  const format = c.req.query("format")?.toLowerCase();

  const sopRes = await pool.query(
    `SELECT sop_number, title, local_file_name, drive_file_name, file_type FROM "sops" WHERE "id" = $1`,
    [id]
  );
  if (sopRes.rows.length === 0) return c.json({ error: "SOP not found" }, 404);

  const { sop_number, title, local_file_name, drive_file_name } = sopRes.rows[0];
  const targetFileName = local_file_name || drive_file_name;
  if (!targetFileName) return c.json({ error: "No document attached to this SOP" }, 404);

  const dataDir = path.resolve("data/sops");
  const cleanTitle = (title || sop_number).replace(/[/\\?%*:|"<>]/g, "_");

  // Determine file based on requested format (PDF is default)
  if (format === "docx") {
    const docxCandidate = targetFileName.replace(/\.doc$/i, ".docx");
    let docxPath = path.join(dataDir, docxCandidate);
    if (!fs.existsSync(docxPath)) docxPath = path.join(dataDir, targetFileName);
    if (!fs.existsSync(docxPath)) return c.json({ error: "DOCX file not found" }, 404);

    const buffer = fs.readFileSync(docxPath);
    c.header("Content-Disposition", `attachment; filename="${encodeURIComponent(`${cleanTitle}.docx`)}"`);
    c.header("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    c.header("Content-Length", String(buffer.length));
    return c.body(buffer);
  }

  // Default: Serve PDF
  const pdfCandidate = targetFileName.replace(/\.(docx|doc)$/i, ".pdf");
  const pdfPath = path.join(dataDir, pdfCandidate);

  if (fs.existsSync(pdfPath)) {
    const pdfBuffer = fs.readFileSync(pdfPath);
    c.header("Content-Disposition", `attachment; filename="${encodeURIComponent(`${cleanTitle}.pdf`)}"`);
    c.header("Content-Type", "application/pdf");
    c.header("Content-Length", String(pdfBuffer.length));
    return c.body(pdfBuffer);
  }

  // Fallback to original file if PDF is missing
  const fallbackPath = path.join(dataDir, targetFileName);
  if (!fs.existsSync(fallbackPath)) {
    return c.json({ error: "Document file not found on server storage" }, 404);
  }

  const fileBuffer = fs.readFileSync(fallbackPath);
  c.header("Content-Disposition", `attachment; filename="${encodeURIComponent(targetFileName)}"`);
  c.header("Content-Type", "application/octet-stream");
  c.header("Content-Length", String(fileBuffer.length));
  return c.body(fileBuffer);
});

// ---------------------------------------------------------------------------
// 6b. Stream PDF for In-Browser Full-Fidelity Rendering
// ---------------------------------------------------------------------------
sopRoutes.get("/sops/:id/pdf", async (c) => {
  const session = c.get("session");
  if (!session?.user) return c.json({ error: "Unauthorized" }, 401);

  const id = parseInt(c.req.param("id") || "0", 10);
  if (isNaN(id) || id <= 0) return c.json({ error: "Invalid SOP ID" }, 400);

  const sopRes = await pool.query(
    `SELECT sop_number, title, local_file_name, drive_file_name FROM "sops" WHERE "id" = $1`,
    [id]
  );
  if (sopRes.rows.length === 0) return c.json({ error: "SOP not found" }, 404);

  const { sop_number, title, local_file_name, drive_file_name } = sopRes.rows[0];
  const targetName = local_file_name || drive_file_name;
  if (!targetName) return c.json({ error: "No document attached to this SOP" }, 404);

  const dataDir = path.resolve("data/sops");
  const pdfCandidate = targetName.replace(/\.(docx|doc)$/i, ".pdf");
  const pdfPath = path.join(dataDir, pdfCandidate);

  if (!fs.existsSync(pdfPath)) {
    return c.json({ error: "PDF rendering not available for this document" }, 404);
  }

  const pdfBuffer = fs.readFileSync(pdfPath);
  const cleanTitle = (title || sop_number).replace(/[/\\?%*:|"<>]/g, "_");
  c.header("Content-Disposition", `inline; filename="${encodeURIComponent(`${cleanTitle}.pdf`)}"`);
  c.header("Content-Type", "application/pdf");
  c.header("Content-Length", String(pdfBuffer.length));
  return c.body(pdfBuffer);
});

// ---------------------------------------------------------------------------
// 6b. Stream Word DOCX Document for In-Browser Full-Fidelity Rendering
// ---------------------------------------------------------------------------
sopRoutes.get("/sops/:id/file", async (c) => {
  const session = c.get("session");
  if (!session?.user) return c.json({ error: "Unauthorized" }, 401);

  const id = parseInt(c.req.param("id") || "0", 10);
  if (isNaN(id) || id <= 0) return c.json({ error: "Invalid SOP ID" }, 400);

  const sopRes = await pool.query(
    `SELECT local_file_name, drive_file_name, file_type FROM "sops" WHERE "id" = $1`,
    [id]
  );
  if (sopRes.rows.length === 0) return c.json({ error: "SOP not found" }, 404);

  const { local_file_name, drive_file_name } = sopRes.rows[0];
  const targetName = local_file_name || drive_file_name;
  if (!targetName) return c.json({ error: "No document attached to this SOP" }, 404);

  const dataDir = path.resolve("data/sops");

  // Prefer the .docx version for docx-preview rendering
  const docxCandidate = targetName.replace(/\.doc$/i, ".docx");
  let resolvedPath = path.join(dataDir, docxCandidate);
  let resolvedName = docxCandidate;

  if (!fs.existsSync(resolvedPath)) {
    resolvedPath = path.join(dataDir, targetName);
    resolvedName = targetName;
  }

  if (!fs.existsSync(resolvedPath)) {
    return c.json({ error: "Document file not found on server storage" }, 404);
  }

  const fileBuffer = fs.readFileSync(resolvedPath);
  c.header("Content-Disposition", `inline; filename="${encodeURIComponent(resolvedName)}"`);
  c.header("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  c.header("Content-Length", String(fileBuffer.length));
  return c.body(fileBuffer);
});

// ---------------------------------------------------------------------------
// 7. Create New SOP (Manual / Admin)
// ---------------------------------------------------------------------------
const createSopSchema = z.object({
  title: z.string().min(3),
  categoryId: z.number().int().positive(),
  categoryName: z.string(),
  department: z.string().optional(),
  version: z.string().default("1.0"),
  description: z.string().optional(),
  content: z.string().optional(),
  preparedBy: z.string().optional(),
  reviewedBy: z.string().optional(),
  approvedBy: z.string().optional(),
  effectiveDate: z.string().optional(),
  reviewDate: z.string().optional(),
  tags: z.array(z.string()).default([]),
  complianceStandards: z.string().default("NABH 5th Edition"),
  confidentiality: z.enum(["public", "internal", "confidential"]).default("internal"),
});

sopRoutes.post("/sops", async (c) => {
  const allowed = await canManageSops(c);
  if (!allowed) return c.json({ error: "Access denied. Quality, HR or Admin privileges required." }, 403);

  const session = c.get("session");
  const data = await jsonBody(c, createSopSchema);

  // Generate sequence code
  const catCodeRes = await pool.query(`SELECT code FROM "sop_categories" WHERE "id" = $1`, [data.categoryId]);
  const prefix = catCodeRes.rows[0]?.code ? `SOP-${catCodeRes.rows[0].code}` : "SOP-GEN";
  const countRes = await pool.query(`SELECT COUNT(*)::int as count FROM "sops" WHERE "sop_number" LIKE $1`, [`${prefix}%`]);
  const nextNum = (countRes.rows[0]?.count || 0) + 1;
  const sopNumber = `${prefix}-${String(nextNum).padStart(3, "0")}`;

  const insertRes = await pool.query(
    `INSERT INTO "sops" (
      "sop_number", "title", "category_id", "category_name", "department",
      "version", "description", "content", "prepared_by", "reviewed_by",
      "approved_by", "effective_date", "review_date", "tags",
      "compliance_standards", "confidentiality", "created_by_id"
    ) VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8, $9, $10,
      $11, $12, $13, $14,
      $15, $16, $17
    ) RETURNING id, sop_number as "sopNumber"`,
    [
      sopNumber,
      data.title,
      data.categoryId,
      data.categoryName,
      data.department || null,
      data.version,
      data.description || null,
      data.content || null,
      data.preparedBy || null,
      data.reviewedBy || null,
      data.approvedBy || null,
      data.effectiveDate || null,
      data.reviewDate || null,
      JSON.stringify(data.tags),
      data.complianceStandards,
      data.confidentiality,
      session?.user?.id || null,
    ]
  );

  return c.json(insertRes.rows[0], 201);
});

// ---------------------------------------------------------------------------
// 8. Update SOP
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
  if (!allowed) return c.json({ error: "Access denied. Quality, HR or Admin privileges required." }, 403);

  const id = parseInt(c.req.param("id") || "0", 10);
  if (isNaN(id) || id <= 0) return c.json({ error: "Invalid SOP ID" }, 400);

  const data = await jsonBody(c, updateSopSchema);

  const existingRes = await pool.query(`SELECT id FROM "sops" WHERE "id" = $1`, [id]);
  if (existingRes.rows.length === 0) return c.json({ error: "SOP not found" }, 404);

  const updates: string[] = [];
  const params: any[] = [id];
  let pIdx = 2;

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
// 9. Sync SOPs from Google Drive / Re-run setup
// ---------------------------------------------------------------------------
sopRoutes.post("/sops/sync-drive", async (c) => {
  const allowed = await canManageSops(c);
  if (!allowed) return c.json({ error: "Access denied. Quality, HR or Admin privileges required." }, 403);

  try {
    await setupSopsDb();
    const countRes = await pool.query(`SELECT COUNT(*)::int as count FROM "sops"`);
    return c.json({
      success: true,
      message: "SOP documents synced and refreshed successfully.",
      totalSops: countRes.rows[0]?.count || 0,
    });
  } catch (err: any) {
    return c.json({ error: `Sync failed: ${err.message}` }, 500);
  }
});
