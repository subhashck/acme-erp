import { aliasedTable, eq, sql, and, ilike } from "drizzle-orm";
import { Hono } from "hono";
import type { AuthEnv } from "../auth.ts";
import { db } from "../db/client.ts";
import {
  banks,
  departmentLeaders,
  departments,
  designations,
  leaveTypes,
  managementApprovers,
  nursingSupers,
  shifts,
  staff,
} from "../db/schema.ts";
import { aconDepartments, aconDesignations } from "../db/schema-acon.ts";
import { ensureAconTablesExist, isAconAuthority } from "./college-hr.ts";
import { z } from "zod";
import {
  bankInput,
  departmentInput,
  idParam,
  jsonBody,
  leaveTypeInput,
  requireAdmin,
  requireAdminOrHr,
  roleTypeInput,
  shiftInput,
} from "./shared.ts";

export const mastersRoutes = new Hono<AuthEnv>()
  // -------------------------------------------------------------------------
  // Roles (designations)
  // -------------------------------------------------------------------------
  .get("/masters/roles", async (c) =>
    c.json(
      await db
        .select()
        .from(designations)
        .orderBy(designations.name)
        .execute()
    )
  )
  .post("/masters/roles", requireAdmin, async (c) => {
    const input = await jsonBody(c, roleTypeInput);
    const [row] = await db
      .insert(designations)
      .values(input)
      .returning()
      .execute();
    return c.json(row, 201);
  })
  .put("/masters/roles/:id", requireAdmin, async (c) => {
    const { id } = idParam.parse(c.req.param());
    const input = await jsonBody(c, roleTypeInput);
    const [row] = await db
      .update(designations)
      .set(input)
      .where(eq(designations.id, id))
      .returning()
      .execute();
    return c.json(row);
  })

  // -------------------------------------------------------------------------
  // Leave types
  // -------------------------------------------------------------------------
  .get("/masters/leave-types", async (c) =>
    c.json(
      await db.select().from(leaveTypes).orderBy(leaveTypes.name).execute()
    )
  )
  .post("/masters/leave-types", requireAdmin, async (c) => {
    const input = await jsonBody(c, leaveTypeInput);
    const [row] = await db
      .insert(leaveTypes)
      .values({
        ...input,
        paymentRate: String(input.payable ? input.paymentRate : 0),
      })
      .returning()
      .execute();
    return c.json(row, 201);
  })
  .put("/masters/leave-types/:id", requireAdmin, async (c) => {
    const { id } = idParam.parse(c.req.param());
    const input = await jsonBody(c, leaveTypeInput);
    const [row] = await db
      .update(leaveTypes)
      .set({
        ...input,
        paymentRate: String(input.payable ? input.paymentRate : 0),
      })
      .where(eq(leaveTypes.id, id))
      .returning()
      .execute();
    return c.json(row);
  })

  // -------------------------------------------------------------------------
  // Departments
  // -------------------------------------------------------------------------
  .get("/masters/departments", async (c) => {
    const pageStr = c.req.query("page");
    const limitStr = c.req.query("limit");
    const name = c.req.query("name");
    const floor = c.req.query("floor");
    const isClinical = c.req.query("isClinical");
    const active = c.req.query("active");

    const conditions: any[] = [];
    if (name) {
      conditions.push(ilike(departments.name, `%${name}%`));
    }
    if (floor) {
      conditions.push(ilike(departments.floor, `%${floor}%`));
    }
    if (isClinical !== undefined && isClinical !== "" && isClinical !== "all") {
      conditions.push(eq(departments.isClinical, isClinical === "true"));
    }
    if (active !== undefined && active !== "" && active !== "all") {
      conditions.push(eq(departments.active, active === "true"));
    }

    const headStaff = aliasedTable(staff, "head_staff");
    const subheadStaff = aliasedTable(staff, "subhead_staff");

    if (pageStr !== undefined || limitStr !== undefined) {
      let countQuery = db
        .select({ count: sql<number>`count(*)` })
        .from(departments)
        .$dynamic();

      if (conditions.length > 0) {
        countQuery = countQuery.where(and(...conditions)) as any;
      }
      const [countResult] = await countQuery.execute();
      const total = Number(countResult?.count || 0);

      const page = Math.max(1, parseInt(pageStr ?? "1", 10));
      const limit = Math.max(1, parseInt(limitStr ?? "10", 10));
      const offset = (page - 1) * limit;

      let baseQuery = db
        .select({
          id: departments.id,
          name: departments.name,
          floor: departments.floor,
          active: departments.active,
          isClinical: departments.isClinical,
          head: departments.head,
          headStaffId: departmentLeaders.headStaffId,
          headName: headStaff.name,
          subheadStaffId: departmentLeaders.subheadStaffId,
          subheadName: subheadStaff.name,
        })
        .from(departments)
        .leftJoin(departmentLeaders, eq(departments.id, departmentLeaders.departmentId))
        .leftJoin(headStaff, and(eq(departmentLeaders.headStaffId, headStaff.staffId), eq(headStaff.active, true)))
        .leftJoin(subheadStaff, and(eq(departmentLeaders.subheadStaffId, subheadStaff.staffId), eq(subheadStaff.active, true)))
        .$dynamic();

      if (conditions.length > 0) {
        baseQuery = baseQuery.where(and(...conditions)) as any;
      }

      const rows = await baseQuery.orderBy(departments.name).limit(limit).offset(offset).execute();

      return c.json({
        data: rows,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      });
    }

    let query = db
      .select({
        id: departments.id,
        name: departments.name,
        floor: departments.floor,
        active: departments.active,
        isClinical: departments.isClinical,
        head: departments.head,
        headStaffId: departmentLeaders.headStaffId,
        headName: headStaff.name,
        subheadStaffId: departmentLeaders.subheadStaffId,
        subheadName: subheadStaff.name,
      })
      .from(departments)
      .leftJoin(departmentLeaders, eq(departments.id, departmentLeaders.departmentId))
      .leftJoin(headStaff, and(eq(departmentLeaders.headStaffId, headStaff.staffId), eq(headStaff.active, true)))
      .leftJoin(subheadStaff, and(eq(departmentLeaders.subheadStaffId, subheadStaff.staffId), eq(subheadStaff.active, true)))
      .$dynamic();

    if (conditions.length > 0) {
      query = query.where(and(...conditions)) as any;
    }

    const rows = await query.orderBy(departments.name).execute();
    return c.json(rows);
  })
  .post("/masters/departments", requireAdminOrHr, async (c) => {
    const input = await jsonBody(c, departmentInput);
    const { headStaffId, subheadStaffId, ...deptData } = input;

    let headName = deptData.head || "";
    if (headStaffId) {
      const hStaff = await db
        .select()
        .from(staff)
        .where(sql`${staff.staffId} = ${headStaffId} AND ${staff.active} = true`)
        .limit(1)
        .then((res: any) => res[0]);
      if (hStaff) headName = hStaff.name;
    }

    const [row] = await db
      .insert(departments)
      .values({ ...deptData, head: headName })
      .returning()
      .execute();

    await db
      .insert(departmentLeaders)
      .values({
        departmentId: row.id,
        headStaffId: headStaffId || null,
        subheadStaffId: subheadStaffId || null,
      })
      .execute();

    return c.json(row, 201);
  })
  .put("/masters/departments/:id", requireAdminOrHr, async (c) => {
    const { id } = idParam.parse(c.req.param());
    const input = await jsonBody(c, departmentInput);
    const { headStaffId, subheadStaffId, ...deptData } = input;

    let headName = deptData.head || "";
    if (headStaffId) {
      const hStaff = await db
        .select()
        .from(staff)
        .where(sql`${staff.staffId} = ${headStaffId} AND ${staff.active} = true`)
        .limit(1)
        .then((res: any) => res[0]);
      if (hStaff) headName = hStaff.name;
    }

    const [row] = await db
      .update(departments)
      .set({ ...deptData, head: headName })
      .where(eq(departments.id, id))
      .returning()
      .execute();

    const existingLeader = await db
      .select()
      .from(departmentLeaders)
      .where(eq(departmentLeaders.departmentId, id))
      .limit(1)
      .then((res: any) => res[0]);

    if (existingLeader) {
      await db
        .update(departmentLeaders)
        .set({
          headStaffId: headStaffId || null,
          subheadStaffId: subheadStaffId || null,
        })
        .where(eq(departmentLeaders.departmentId, id))
        .execute();
    } else {
      await db
        .insert(departmentLeaders)
        .values({
          departmentId: id,
          headStaffId: headStaffId || null,
          subheadStaffId: subheadStaffId || null,
        })
        .execute();
    }

    return c.json(row);
  })

  // -------------------------------------------------------------------------
  // Shifts
  // -------------------------------------------------------------------------
  .get("/masters/shifts", async (c) =>
    c.json(
      await db
        .select()
        .from(shifts)
        .orderBy(shifts.sortOrder, shifts.name)
        .execute()
    )
  )
  .post("/masters/shifts", requireAdmin, async (c) => {
    const input = await jsonBody(c, shiftInput);
    const [row] = await db.insert(shifts).values(input).returning().execute();
    return c.json(row, 201);
  })
  .put("/masters/shifts/:id", requireAdmin, async (c) => {
    const { id } = idParam.parse(c.req.param());
    const input = await jsonBody(c, shiftInput);
    const [row] = await db
      .update(shifts)
      .set(input)
      .where(eq(shifts.id, id))
      .returning()
      .execute();
    return c.json(row);
  })

  // -------------------------------------------------------------------------
  // Banks
  // -------------------------------------------------------------------------
  .get("/masters/banks", async (c) => {
    let rows = await db.select().from(banks).orderBy(banks.name).execute();
    if (rows.length === 0) {
      const defaults = [
        "State Bank of India",
        "HDFC Bank",
        "ICICI Bank",
        "Axis Bank",
        "Punjab National Bank",
        "Bank of Baroda",
        "Canara Bank",
        "Kotak Mahindra Bank",
        "Union Bank of India",
        "Indian Bank",
        "IDBI Bank",
        "IndusInd Bank",
        "Federal Bank",
      ];
      await db.insert(banks).values(defaults.map((name) => ({ name }))).execute();
      rows = await db.select().from(banks).orderBy(banks.name).execute();
    }
    return c.json(rows);
  })
  .post("/masters/banks", requireAdmin, async (c) => {
    const input = await jsonBody(c, bankInput);
    const [row] = await db.insert(banks).values(input).returning().execute();
    return c.json(row, 201);
  })
  .put("/masters/banks/:id", requireAdmin, async (c) => {
    const { id } = idParam.parse(c.req.param());
    const input = await jsonBody(c, bankInput);
    const [row] = await db
      .update(banks)
      .set(input)
      .where(eq(banks.id, id))
      .returning()
      .execute();
    return c.json(row);
  })

  // -------------------------------------------------------------------------
  // Management Approvers (Staff who can approve payroll after HR)
  // -------------------------------------------------------------------------
  .get("/masters/management-approvers", async (c) => {
    const rows = await db
      .select({
        id: managementApprovers.id,
        staffId: managementApprovers.staffId,
        active: managementApprovers.active,
        createdAt: managementApprovers.createdAt,
        name: staff.name,
        employeeCode: staff.employeeCode,
        role: staff.role,
      })
      .from(managementApprovers)
      .innerJoin(
        staff,
        sql`${managementApprovers.staffId} = ${staff.staffId} AND ${staff.active} = true`
      )
      .orderBy(staff.name)
      .execute();

    return c.json(rows);
  })
  .post("/masters/management-approvers", requireAdmin, async (c) => {
    const input = z.object({ staffId: z.number().int().positive() }).parse(await c.req.json());

    // Check if entry already exists for staffId
    const existing = await db
      .select()
      .from(managementApprovers)
      .where(eq(managementApprovers.staffId, input.staffId))
      .limit(1)
      .then((res: any) => res[0]);

    if (existing) {
      if (!existing.active) {
        const [updated] = await db
          .update(managementApprovers)
          .set({ active: true })
          .where(eq(managementApprovers.id, existing.id))
          .returning()
          .execute();
        return c.json(updated);
      }
      return c.json(existing);
    }

    const [row] = await db
      .insert(managementApprovers)
      .values({ staffId: input.staffId, active: true })
      .returning()
      .execute();

    return c.json(row, 201);
  })
  .put("/masters/management-approvers/:id", requireAdmin, async (c) => {
    const { id } = idParam.parse(c.req.param());
    const input = z.object({ active: z.boolean() }).parse(await c.req.json());

    const [row] = await db
      .update(managementApprovers)
      .set({ active: input.active })
      .where(eq(managementApprovers.id, id))
      .returning()
      .execute();

    return c.json(row);
  })
  .delete("/masters/management-approvers/:id", requireAdmin, async (c) => {
    const { id } = idParam.parse(c.req.param());

    await db
      .delete(managementApprovers)
      .where(eq(managementApprovers.id, id))
      .execute();

    return c.json({ ok: true });
  })

  // -------------------------------------------------------------------------
  // Nursing Supers (Staff who oversee clinical departments)
  // -------------------------------------------------------------------------
  .get("/masters/nursing-supers", async (c) => {
    const rows = await db
      .select({
        id: nursingSupers.id,
        staffId: nursingSupers.staffId,
        active: nursingSupers.active,
        createdAt: nursingSupers.createdAt,
        name: staff.name,
        employeeCode: staff.employeeCode,
        role: staff.role,
      })
      .from(nursingSupers)
      .innerJoin(
        staff,
        sql`${nursingSupers.staffId} = ${staff.staffId} AND ${staff.active} = true`
      )
      .orderBy(staff.name)
      .execute();

    return c.json(rows);
  })
  .post("/masters/nursing-supers", requireAdmin, async (c) => {
    const input = z.object({ staffId: z.number().int().positive() }).parse(await c.req.json());

    // Check if entry already exists for staffId
    const existing = await db
      .select()
      .from(nursingSupers)
      .where(eq(nursingSupers.staffId, input.staffId))
      .limit(1)
      .then((res: any) => res[0]);

    if (existing) {
      if (!existing.active) {
        const [updated] = await db
          .update(nursingSupers)
          .set({ active: true })
          .where(eq(nursingSupers.id, existing.id))
          .returning()
          .execute();
        return c.json(updated);
      }
      return c.json(existing);
    }

    const [row] = await db
      .insert(nursingSupers)
      .values({ staffId: input.staffId, active: true })
      .returning()
      .execute();

    return c.json(row, 201);
  })
  .put("/masters/nursing-supers/:id", requireAdmin, async (c) => {
    const { id } = idParam.parse(c.req.param());
    const input = z.object({ active: z.boolean() }).parse(await c.req.json());

    const [row] = await db
      .update(nursingSupers)
      .set({ active: input.active })
      .where(eq(nursingSupers.id, id))
      .returning()
      .execute();

    return c.json(row);
  })
  .delete("/masters/nursing-supers/:id", requireAdmin, async (c) => {
    const { id } = idParam.parse(c.req.param());

    await db
      .delete(nursingSupers)
      .where(eq(nursingSupers.id, id))
      .execute();

    return c.json({ ok: true });
  })

  // -------------------------------------------------------------------------
  // Departments shortcut (used by dropdowns)
  // -------------------------------------------------------------------------
  .get("/departments", async (c) =>
    c.json(
      await db.select().from(departments).orderBy(departments.name).execute()
    )
  )

  // -------------------------------------------------------------------------
  // Academic Departments & Designations (ACON Masters)
  // -------------------------------------------------------------------------
  .get("/masters/academic-departments", async (c) => {
    await ensureAconTablesExist();
    const activeOnly = c.req.query("activeOnly") === "true";
    const rows = await db
      .select()
      .from(aconDepartments)
      .where(activeOnly ? eq(aconDepartments.active, true) : undefined)
      .orderBy(aconDepartments.name)
      .execute();
    return c.json(rows);
  })
  .post("/masters/academic-departments", async (c) => {
    await ensureAconTablesExist();
    const session = c.get("session");
    const role = (session?.user?.role || "").trim().toLowerCase();
    if (!session || (role !== "admin" && role !== "hr" && !(await isAconAuthority(c)))) {
      return c.json({ error: "Unauthorized" }, 403);
    }
    const input = z
      .object({
        code: z.string().trim().min(2, "Code must be at least 2 characters"),
        name: z.string().trim().min(2, "Name must be at least 2 characters"),
        description: z.string().optional().nullable(),
        active: z.boolean().default(true),
      })
      .parse(await c.req.json());

    const [row] = await db
      .insert(aconDepartments)
      .values({
        code: input.code.toUpperCase(),
        name: input.name,
        description: input.description?.trim() || null,
        active: input.active,
      })
      .returning()
      .execute();
    return c.json(row, 201);
  })
  .put("/masters/academic-departments/:id", async (c) => {
    await ensureAconTablesExist();
    const session = c.get("session");
    const role = (session?.user?.role || "").trim().toLowerCase();
    if (!session || (role !== "admin" && role !== "hr" && !(await isAconAuthority(c)))) {
      return c.json({ error: "Unauthorized" }, 403);
    }
    const { id } = idParam.parse(c.req.param());
    const input = z
      .object({
        code: z.string().trim().min(2, "Code must be at least 2 characters"),
        name: z.string().trim().min(2, "Name must be at least 2 characters"),
        description: z.string().optional().nullable(),
        active: z.boolean().default(true),
      })
      .parse(await c.req.json());

    const [row] = await db
      .update(aconDepartments)
      .set({
        code: input.code.toUpperCase(),
        name: input.name,
        description: input.description?.trim() || null,
        active: input.active,
      })
      .where(eq(aconDepartments.id, id))
      .returning()
      .execute();
    if (!row) return c.json({ error: "Academic department not found" }, 404);
    return c.json(row);
  })

  .get("/masters/academic-designations", async (c) => {
    await ensureAconTablesExist();
    const activeOnly = c.req.query("activeOnly") === "true";
    const rows = await db
      .select()
      .from(aconDesignations)
      .where(activeOnly ? eq(aconDesignations.active, true) : undefined)
      .orderBy(aconDesignations.id)
      .execute();
    return c.json(rows);
  })
  .post("/masters/academic-designations", async (c) => {
    await ensureAconTablesExist();
    const session = c.get("session");
    const role = (session?.user?.role || "").trim().toLowerCase();
    if (!session || (role !== "admin" && role !== "hr" && !(await isAconAuthority(c)))) {
      return c.json({ error: "Unauthorized" }, 403);
    }
    const input = z
      .object({
        name: z.string().trim().min(2, "Designation name must be at least 2 characters"),
        label: z.string().trim().min(2, "Display label must be at least 2 characters").optional(),
        facultyType: z.enum(["Teaching", "Non-Teaching", "Administrative"]).default("Teaching"),
        active: z.boolean().default(true),
      })
      .parse(await c.req.json());

    const [row] = await db
      .insert(aconDesignations)
      .values({
        name: input.name,
        label: input.label?.trim() || input.name,
        facultyType: input.facultyType,
        active: input.active,
      })
      .returning()
      .execute();
    return c.json(row, 201);
  })
  .put("/masters/academic-designations/:id", async (c) => {
    await ensureAconTablesExist();
    const session = c.get("session");
    const role = (session?.user?.role || "").trim().toLowerCase();
    if (!session || (role !== "admin" && role !== "hr" && !(await isAconAuthority(c)))) {
      return c.json({ error: "Unauthorized" }, 403);
    }
    const { id } = idParam.parse(c.req.param());
    const input = z
      .object({
        name: z.string().trim().min(2, "Designation name must be at least 2 characters"),
        label: z.string().trim().min(2, "Display label must be at least 2 characters").optional(),
        facultyType: z.enum(["Teaching", "Non-Teaching", "Administrative"]).default("Teaching"),
        active: z.boolean().default(true),
      })
      .parse(await c.req.json());

    const [row] = await db
      .update(aconDesignations)
      .set({
        name: input.name,
        label: input.label?.trim() || input.name,
        facultyType: input.facultyType,
        active: input.active,
      })
      .where(eq(aconDesignations.id, id))
      .returning()
      .execute();
    if (!row) return c.json({ error: "Academic designation not found" }, 404);
    return c.json(row);
  });
