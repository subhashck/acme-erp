import { pgTable, serial, integer, text, boolean, timestamp, jsonb, index, unique } from "drizzle-orm/pg-core";
import { user } from "./schema.ts";

/**
 * sop_categories — master taxonomy for hospital SOPs and clinical policies
 */
export const sopCategories = pgTable("sop_categories", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(), // e.g. 'MED', 'CLIN', 'INFECT', 'SAFETY'
  name: text("name").notNull(),
  description: text("description"),
  color: text("color").notNull().default("blue"), // badge tint
  icon: text("icon").notNull().default("FileText"), // lucide icon identifier
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [
  index("idx_sop_categories_code").on(table.code),
]);

/**
 * sops — hospital Standard Operating Procedures and policy document repository
 */
export const sops = pgTable(
  "sops",
  {
    id: serial("id").primaryKey(),
    sopNumber: text("sop_number").notNull().unique(), // e.g. "SOP-MED-001"
    title: text("title").notNull(),
    categoryId: integer("category_id").references(() => sopCategories.id, { onDelete: "set null" }),
    categoryName: text("category_name").notNull(),
    department: text("department"), // e.g. "Pharmacy", "OT", "ICU", "CSSD", "General"
    version: text("version").notNull().default("1.0"),
    status: text("status").notNull().default("active"), // 'active' | 'under_review' | 'archived' | 'draft'

    description: text("description"),
    content: text("content"), // searchable extracted text & procedural steps

    preparedBy: text("prepared_by"),
    reviewedBy: text("reviewed_by"),
    approvedBy: text("approved_by"),

    effectiveDate: text("effective_date"), // YYYY-MM-DD
    reviewDate: text("review_date"), // YYYY-MM-DD

    driveFileId: text("drive_file_id"),
    driveFileName: text("drive_file_name"),
    driveViewUrl: text("drive_view_url"),
    fileType: text("file_type").notNull().default("docx"), // 'docx' | 'doc' | 'pdf'
    fileSize: text("file_size"),
    localFileName: text("local_file_name"),

    tags: jsonb("tags").$type<string[]>().default([]),
    complianceStandards: text("compliance_standards").default("NABH 5th Edition"),
    confidentiality: text("confidentiality").notNull().default("internal"), // 'public' | 'internal' | 'confidential'

    acknowledgementCount: integer("acknowledgement_count").notNull().default(0),
    viewCount: integer("view_count").notNull().default(0),

    createdById: text("created_by_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("idx_sops_category").on(table.categoryId, table.categoryName),
    index("idx_sops_department").on(table.department),
    index("idx_sops_status").on(table.status),
    index("idx_sops_drive_id").on(table.driveFileId),
  ]
);

/**
 * sop_acknowledgements — records staff review, training, and NABH compliance sign-off
 */
export const sopAcknowledgements = pgTable(
  "sop_acknowledgements",
  {
    id: serial("id").primaryKey(),
    sopId: integer("sop_id").notNull().references(() => sops.id, { onDelete: "cascade" }),
    staffId: integer("staff_id"),
    staffName: text("staff_name").notNull(),
    staffCode: text("staff_code"),
    staffDepartment: text("staff_department"),
    staffRole: text("staff_role"),
    version: text("version").notNull().default("1.0"),
    remarks: text("remarks"),
    acknowledgedAt: timestamp("acknowledged_at").defaultNow().notNull(),
  },
  (table) => [
    unique("sop_ack_unique_per_version").on(table.sopId, table.staffId, table.version),
    index("idx_sop_ack_staff").on(table.staffId),
    index("idx_sop_ack_sop").on(table.sopId),
  ]
);

export type SopCategory = typeof sopCategories.$inferSelect;
export type InsertSopCategory = typeof sopCategories.$inferInsert;
export type Sop = typeof sops.$inferSelect;
export type InsertSop = typeof sops.$inferInsert;
export type SopAcknowledgement = typeof sopAcknowledgements.$inferSelect;
export type InsertSopAcknowledgement = typeof sopAcknowledgements.$inferInsert;
