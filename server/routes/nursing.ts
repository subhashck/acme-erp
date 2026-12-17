import { and, or, asc, desc, eq, ne, sql, like, gte, lte, count } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { AuthEnv } from "../auth.ts";
import { db } from "../db/client.ts";
import {
  nursingCourses,
  nursingBatches,
  nursingApplicants,
  nursingStudents,
  nursingStudentDocuments,
  nursingFeeStructures,
  nursingFeeTransactions,
  nursingStudentFeeFrequencies,
  nursingAttendanceRecords,
  nursingAuditLogs,
  nursingSubjects,
  nursingAcademicSchedules,
  nursingReferrers,
  nursingReferrerPayments,
  nursingReferrerPaymentAllocations,
  dailyClosingReports,
  dailyExpenditures,
  monthlyBankExpenses,
  user,
} from "../db/schema.ts";
import { jsonBody, idParam, code, requireAdmin, requireCollegeAccess } from "./shared.ts";
import { saveStudentDocument, getDocumentStream, deleteDocument } from "../utils/upload.ts";

function toNum(v: unknown): number {
  const n = typeof v === "string" ? parseFloat(v) : (v as number);
  return Number.isFinite(n) ? n : 0;
}

function parseRemarks(remarks: unknown): any {
  if (!remarks) return null;
  if (typeof remarks === "object") return remarks;
  if (typeof remarks === "string") {
    try {
      return JSON.parse(remarks);
    } catch {
      return null;
    }
  }
  return null;
}

export function getAcademicYear(dateStr?: string): string {
  const d = dateStr ? new Date(dateStr) : new Date();
  const year = isNaN(d.getFullYear()) ? new Date().getFullYear() : d.getFullYear();
  const month = isNaN(d.getMonth()) ? new Date().getMonth() + 1 : d.getMonth() + 1;
  return month >= 6 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

function getAcademicYearMonths(academicYear: string): string[] {
  const startYear = parseInt(academicYear.split("-")[0], 10);
  if (!Number.isFinite(startYear)) return [];
  return [
    `${startYear}-06`, `${startYear}-07`, `${startYear}-08`, `${startYear}-09`,
    `${startYear}-10`, `${startYear}-11`, `${startYear}-12`, `${startYear + 1}-01`,
    `${startYear + 1}-02`, `${startYear + 1}-03`, `${startYear + 1}-04`, `${startYear + 1}-05`,
  ];
}

const MONTH_NAMES_MAP: Record<string, string> = {
  january: "01", jan: "01",
  february: "02", feb: "02",
  march: "03", mar: "03",
  april: "04", apr: "04",
  may: "05",
  june: "06", jun: "06",
  july: "07", jul: "07",
  august: "08", aug: "08",
  september: "09", sep: "09", sept: "09",
  october: "10", oct: "10",
  november: "11", nov: "11",
  december: "12", dec: "12",
};

export function normalizeToIsoMonth(token: string): string {
  if (!token) return "";
  const trimmed = String(token).trim();
  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})$/);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = String(Number(isoMatch[2])).padStart(2, "0");
    return `${y}-${m}`;
  }
  const wordMatch = trimmed.match(/^([A-Za-z]+)\s+['’]?(\d{2,4})$/);
  if (wordMatch) {
    const rawMon = wordMatch[1].toLowerCase();
    const rawYr = wordMatch[2];
    const fullYr = rawYr.length === 2 ? `20${rawYr}` : rawYr;
    const mStr = MONTH_NAMES_MAP[rawMon] || MONTH_NAMES_MAP[rawMon.slice(0, 3)];
    if (mStr) {
      return `${fullYr}-${mStr}`;
    }
  }
  return trimmed;
}

export type FeeHeadCategory = "course" | "hostel" | "mess" | "other";

export function classifyFeeCategory(nameOrCat: string): FeeHeadCategory {
  const c = String(nameOrCat || "").toLowerCase().trim();
  if (c.includes("mess") || c.includes("catering") || c.includes("food") || c.includes("dining") || c.includes("meal")) return "mess";
  if (c.includes("hostel") || c.includes("lodging") || c.includes("room")) return "hostel";
  if (c.includes("course") || c.includes("tuition") || c.includes("academic")) return "course";
  return "other";
}

type ScheduleRange = {
  id?: number;
  semester: number;
  startDate: string;
  endDate: string;
  feeDueDate?: string | null;
};

function monthKeysBetween(startDate: string, endDate: string): string[] {
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return [];
  const cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
  const last = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 1));
  const result: string[] = [];
  while (cursor <= last) {
    result.push(`${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, "0")}`);
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return result;
}

function scheduledDaysInMonth(schedule: ScheduleRange, monthKey: string): number {
  const [year, month] = monthKey.split("-").map(Number);
  const monthStart = Date.UTC(year, month - 1, 1);
  const monthEnd = Date.UTC(year, month, 0);
  const scheduleStart = new Date(`${schedule.startDate}T00:00:00Z`).getTime();
  const scheduleEnd = new Date(`${schedule.endDate}T00:00:00Z`).getTime();
  const overlapStart = Math.max(monthStart, scheduleStart);
  const overlapEnd = Math.min(monthEnd, scheduleEnd);
  return overlapEnd < overlapStart ? 0 : Math.floor((overlapEnd - overlapStart) / 86_400_000) + 1;
}

function inferScheduleMonthPlan(schedules: ScheduleRange[]) {
  const sortedSchedules = [...schedules].sort(
    (a, b) => a.startDate.localeCompare(b.startDate) || a.semester - b.semester
  );
  const candidateMonths = Array.from(
    new Set(sortedSchedules.flatMap((schedule) => monthKeysBetween(schedule.startDate, schedule.endDate)))
  ).sort();
  const semesterMonths = new Map<number, string[]>();
  const monthOwners = new Map<string, ScheduleRange>();

  candidateMonths.forEach((monthKey) => {
    const owner = sortedSchedules
      .map((schedule) => ({ schedule, days: scheduledDaysInMonth(schedule, monthKey) }))
      .filter((entry) => entry.days > 0)
      .sort((a, b) => b.days - a.days || a.schedule.semester - b.schedule.semester)[0]?.schedule;
    if (!owner) return;
    const current = semesterMonths.get(owner.semester) || [];
    current.push(monthKey);
    semesterMonths.set(owner.semester, current);
    monthOwners.set(monthKey, owner);
  });

  const monthDueDates = new Map<string, string>();
  sortedSchedules.forEach((schedule) => {
    const ownedMonths = semesterMonths.get(schedule.semester) || [];
    const baseDueDate = new Date(`${schedule.feeDueDate || schedule.startDate}T00:00:00Z`);
    if (Number.isNaN(baseDueDate.getTime())) return;
    ownedMonths.forEach((monthKey, index) => {
      const dueDate = new Date(baseDueDate);
      dueDate.setUTCMonth(dueDate.getUTCMonth() + index);
      monthDueDates.set(monthKey, dueDate.toISOString().slice(0, 10));
    });
  });

  return {
    months: candidateMonths.filter((monthKey) =>
      Array.from(semesterMonths.values()).some((semester) => semester.includes(monthKey))
    ),
    semesterMonths,
    monthOwners,
    monthDueDates,
  };
}

function expandBillingPeriodsToMonths(
  academicYear: string,
  periodType: string,
  periods: string[],
  schedules: ScheduleRange[] = []
): string[] {
  if (schedules.length > 0) {
    const plan = inferScheduleMonthPlan(schedules);
    const selected = new Set<string>();
    if (periodType === "academic_year") plan.months.forEach((month) => selected.add(month));
    for (const period of periods) {
      const value = period.trim().toLowerCase();
      if (periodType === "month") {
        const match = period.match(/^([A-Za-z]+)\s+(\d{4})$/);
        if (match) {
          const date = new Date(`${match[1]} 1, ${match[2]} UTC`);
          const key = Number.isNaN(date.getTime())
            ? ""
            : `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
          if (plan.months.includes(key)) selected.add(key);
        }
      } else if (periodType === "semester") {
        const semester = Number(value.match(/semester\s*(\d+)/)?.[1] || 0);
        (plan.semesterMonths.get(semester) || []).forEach((month) => selected.add(month));
      } else if (periodType === "quarter") {
        const quarter = Number(value.match(/q(\d+)/)?.[1] || 0);
        plan.months.slice((quarter - 1) * 3, quarter * 3).forEach((month) => selected.add(month));
      }
    }
    return [...selected].sort();
  }

  // Legacy receipts created before Academic Schedule inference retain the
  // historical June-May interpretation when no master rows are available.
  const months = getAcademicYearMonths(academicYear);
  if (months.length !== 12) return [];
  const indexes = new Set<number>();
  const addRange = (start: number, end: number) => {
    for (let index = start; index <= end; index += 1) indexes.add(index);
  };

  if (periodType === "academic_year") addRange(0, 11);
  for (const period of periods) {
    const value = period.trim().toLowerCase();
    if (periodType === "month") {
      const match = period.match(/^([A-Za-z]+)\s+(\d{4})$/);
      if (match) {
        const date = new Date(`${match[1]} 1, ${match[2]}`);
        const key = Number.isNaN(date.getTime()) ? "" : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
        const index = months.indexOf(key);
        if (index >= 0) indexes.add(index);
      }
    } else if (periodType === "semester") {
      const semester = Number(value.match(/semester\s*(\d+)/)?.[1] || 1);
      addRange(semester % 2 === 0 ? 6 : 0, semester % 2 === 0 ? 11 : 5);
    } else if (periodType === "quarter") {
      const quarter = Number(value.match(/q([1-4])/)?.[1] || 1);
      addRange((quarter - 1) * 3, quarter * 3 - 1);
    }
  }
  return [...indexes].sort((a, b) => a - b).map((index) => months[index]);
}

function splitAmountAcrossMonths(amount: number, months: string[]): Array<{ month: string; amount: number }> {
  if (months.length === 0) return [];
  const totalRupees = Math.round(amount);
  const baseRupees = Math.floor(totalRupees / months.length);
  let remainder = totalRupees - baseRupees * months.length;
  return months.map((month) => {
    const monthlyAmount = baseRupees + (remainder-- > 0 ? 1 : 0);
    return { month, amount: monthlyAmount };
  });
}

export async function syncAconCashReceiptToDailyClosing(paymentDate: string) {
  if (!paymentDate) return;
  try {
    const cashTxList = await db
      .select({ amount: nursingFeeTransactions.amount })
      .from(nursingFeeTransactions)
      .where(
        and(
          eq(nursingFeeTransactions.paymentDate, paymentDate),
          sql`LOWER(${nursingFeeTransactions.paymentMode}) = 'cash'`,
          ne(nursingFeeTransactions.status, "refunded")
        )
      )
      .execute();

    const totalAconCash = cashTxList.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);

    let [report] = await db
      .select()
      .from(dailyClosingReports)
      .where(eq(dailyClosingReports.reportDate, paymentDate))
      .limit(1)
      .execute();

    if (!report) {
      const [newReport] = await db
        .insert(dailyClosingReports)
        .values({
          reportDate: paymentDate,
          createdBy: "system",
          openingBalance: "0",
          cashReceiptAcon: totalAconCash.toFixed(2),
          cashReceiptsTotal: totalAconCash.toFixed(2),
          status: "draft",
        })
        .returning()
        .execute();
      report = newReport;
    } else {
      const cashSir = parseFloat(report.cashReceiptSir) || 0;
      const cashMam = parseFloat(report.cashReceiptMam) || 0;
      const newCashTotal = cashSir + cashMam + totalAconCash;

      await db
        .update(dailyClosingReports)
        .set({
          cashReceiptAcon: totalAconCash.toFixed(2),
          cashReceiptsTotal: newCashTotal.toFixed(2),
          updatedAt: new Date(),
        })
        .where(eq(dailyClosingReports.id, report.id))
        .execute();
    }
  } catch (err) {
    console.error("Failed to sync ACON cash receipt to Daily Closing:", err);
  }
}

export async function generateNextEnrollmentNo(batchStartYear: string): Promise<string> {
  const existing = await db
    .select({ enrollmentNo: nursingStudents.enrollmentNo })
    .from(nursingStudents)
    .execute();

  const existingSet = new Set(existing.map((e) => (e.enrollmentNo || "").trim().toUpperCase()));
  const prefix = `NUR-STU-${batchStartYear}-`;

  let maxSeq = 0;
  for (const item of existing) {
    const en = (item.enrollmentNo || "").trim();
    if (en.toUpperCase().startsWith(prefix.toUpperCase())) {
      const suffix = en.slice(prefix.length);
      const num = parseInt(suffix, 10);
      if (!isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  }

  let candidateSeq = Math.max(maxSeq + 1, existing.length + 1);
  let candidate = `${prefix}${String(candidateSeq).padStart(4, "0")}`;

  while (existingSet.has(candidate.toUpperCase())) {
    candidateSeq++;
    candidate = `${prefix}${String(candidateSeq).padStart(4, "0")}`;
  }

  return candidate;
}

export async function generateNextReferrerPaymentVoucherNo(year: string): Promise<string> {
  const existing = await db
    .select({ voucherNo: nursingReferrerPayments.voucherNo })
    .from(nursingReferrerPayments)
    .execute();

  const existingSet = new Set(existing.map((e) => (e.voucherNo || "").trim().toUpperCase()));
  const prefix = `REF-PAY-${year}-`;

  let maxSeq = 0;
  for (const item of existing) {
    const vn = (item.voucherNo || "").trim();
    if (vn.toUpperCase().startsWith(prefix.toUpperCase())) {
      const suffix = vn.slice(prefix.length);
      const num = parseInt(suffix, 10);
      if (!isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  }

  let candidateSeq = Math.max(maxSeq + 1, existing.length + 1);
  let candidate = `${prefix}${String(candidateSeq).padStart(4, "0")}`;

  while (existingSet.has(candidate.toUpperCase())) {
    candidateSeq++;
    candidate = `${prefix}${String(candidateSeq).padStart(4, "0")}`;
  }

  return candidate;
}

function extractMonthlyTariffs(structure: {
  tuitionFee?: string | number | null;
  hostelFee?: string | number | null;
  hostelMessMonthlyFee?: string | number | null;
  totalAmount?: string | number | null;
  componentsConfig?: string | null;
  paymentFrequency?: string | null;
  feeType?: string | null;
}) {
  let monthlyCourseFee = Number(structure.tuitionFee || 0);
  let monthlyHostelFee = Number(structure.hostelFee || 0);
  let monthlyMessFee = Number(structure.hostelMessMonthlyFee || 0);

  // If any component is 0, parse componentsConfig as fallback
  if (structure.componentsConfig && (monthlyCourseFee === 0 || monthlyHostelFee === 0 || monthlyMessFee === 0)) {
    try {
      const comps = JSON.parse(structure.componentsConfig);
      if (Array.isArray(comps)) {
        for (const c of comps) {
          const name = String(c.name || "").trim().toLowerCase();
          const amt = Number(c.amount || 0);
          const freq = String(c.selectedFrequencyKey || "annually").toLowerCase();
          const count = c.frequencyRows?.find((r: any) => r.key === freq)?.count || (freq === "monthly" ? 12 : 1);
          const monthlyRate =
            freq === "monthly" && count === 12 && amt > 12000
              ? Math.round(amt / 12)
              : freq === "monthly" && amt > 0
                ? amt
                : Math.round(amt / 12);

          if (monthlyHostelFee === 0 && name.includes("hostel") && !name.includes("mess")) {
            monthlyHostelFee = monthlyRate;
          } else if (monthlyMessFee === 0 && name.includes("mess")) {
            monthlyMessFee = monthlyRate;
          } else if (monthlyCourseFee === 0 && (name.includes("course") || name.includes("tuition"))) {
            monthlyCourseFee = monthlyRate;
          }
        }
      }
    } catch (e) {
      // ignore JSON parse error
    }
  }

  // If fee structure was configured as monthly paymentFrequency or Monthly Fee Structure,
  // the columns are already monthly rates from the fee master (http://localhost:5173/college/fee-structures).
  // Only convert from annual total if paymentFrequency was yearly or one_time and values exceed realistic monthly rates
  const isMonthlyFrequency =
    structure.paymentFrequency === "monthly" ||
    (structure.feeType || "").toLowerCase().includes("monthly");

  if (!isMonthlyFrequency) {
    if (monthlyHostelFee > 10000) {
      monthlyHostelFee = Math.round(monthlyHostelFee / 12);
    }
    if (monthlyMessFee > 20000) {
      monthlyMessFee = Math.round(monthlyMessFee / 12);
    }
  }

  const monthlyTotal = monthlyCourseFee + monthlyHostelFee + monthlyMessFee;

  return {
    monthlyCourseFee,
    monthlyHostelFee,
    monthlyMessFee,
    monthlyTotal: monthlyTotal > 0 ? monthlyTotal : Number(structure.totalAmount || 0),
  };
}

export const nursingRoutes = new Hono<AuthEnv>()
  .use("/nursing/*", requireCollegeAccess)
  // -------------------------------------------------------------------------
  // Dashboard / Analytics Stats
  // -------------------------------------------------------------------------
  .get("/nursing/dashboard/stats", async (c) => {
    const totalApplicants = await db.select({ val: count() }).from(nursingApplicants).then(res => res[0]?.val ?? 0);
    const totalStudents = await db.select({ val: count() }).from(nursingStudents).then(res => res[0]?.val ?? 0);

    const feeTxRows = await db.select().from(nursingFeeTransactions).execute();
    const totalFeeCollected = feeTxRows.reduce((sum, tx) => sum + toNum(tx.amount), 0);

    const totalAttendance = await db.select({ val: count() }).from(nursingAttendanceRecords).then(res => res[0]?.val ?? 0);
    const presentAttendance = await db.select({ val: count() }).from(nursingAttendanceRecords).where(eq(nursingAttendanceRecords.status, "present")).then(res => res[0]?.val ?? 0);
    const avgAttendancePercent = totalAttendance > 0 ? Math.round((presentAttendance / totalAttendance) * 100) : 0;

    // Monthly Fee Collection Trend (group by YYYY-MM)
    const monthlyFeeMap: Record<string, number> = {};
    feeTxRows.forEach(tx => {
      if (tx.paymentDate) {
        const monthKey = tx.paymentDate.slice(0, 7); // "YYYY-MM"
        monthlyFeeMap[monthKey] = (monthlyFeeMap[monthKey] || 0) + toNum(tx.amount);
      }
    });
    const feeTrend = Object.keys(monthlyFeeMap).sort().map(month => ({
      month,
      amount: monthlyFeeMap[month],
    }));

    // Quota Seat Occupancy
    const applicantsList = await db.select().from(nursingApplicants).execute();
    const quotaMap = {
      general: applicantsList.filter(a => a.quotaCategory === "general").length,
      reserved: applicantsList.filter(a => a.quotaCategory === "reserved").length,
      management: applicantsList.filter(a => a.quotaCategory === "management").length,
    };

    return c.json({
      totalApplicants,
      totalStudents,
      totalFeeCollected,
      avgAttendancePercent,
      feeTrend,
      quotaMap,
    });
  })

  // -------------------------------------------------------------------------
  // Courses CRUD
  // -------------------------------------------------------------------------
  .get("/nursing/courses", async (c) => {
    const rows = await db.select().from(nursingCourses).orderBy(desc(nursingCourses.id)).execute();
    return c.json(rows);
  })

  .post("/nursing/courses", async (c) => {
    const input = await jsonBody(
      c,
      z.object({
        code: z.string().min(1),
        name: z.string().min(1),
        durationYears: z.number().int().positive().default(3),
        totalSeats: z.number().int().positive().default(60),
        regulatoryBody: z.string().default("INC / State Council"),
      })
    );

    const [row] = await db.insert(nursingCourses).values(input).returning().execute();

    const session = c.get("session");
    await db.insert(nursingAuditLogs).values({
      entity: "nursing_courses",
      entityId: String(row.id),
      action: "CREATE",
      changedBy: session?.user?.id,
      diff: row,
    }).execute();

    return c.json(row, 201);
  })

  .put("/nursing/courses/:id", async (c) => {
    const id = Number(c.req.param("id"));
    if (!id || isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

    const input = await jsonBody(
      c,
      z.object({
        code: z.string().min(1).optional(),
        name: z.string().min(1).optional(),
        durationYears: z.number().int().positive().optional(),
        totalSeats: z.number().int().positive().optional(),
        regulatoryBody: z.string().optional(),
        active: z.boolean().optional(),
      })
    );

    const [updated] = await db
      .update(nursingCourses)
      .set({
        ...input,
        updatedAt: new Date(),
      })
      .where(eq(nursingCourses.id, id))
      .returning()
      .execute();

    if (!updated) {
      return c.json({ error: "Course not found" }, 404);
    }

    const session = c.get("session");
    await db.insert(nursingAuditLogs).values({
      entity: "nursing_courses",
      entityId: String(id),
      action: "UPDATE",
      changedBy: session?.user?.id,
      diff: updated,
    }).execute();

    return c.json(updated);
  })

  .delete("/nursing/courses/:id", async (c) => {
    const id = Number(c.req.param("id"));
    if (!id || isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

    try {
      const [deleted] = await db
        .delete(nursingCourses)
        .where(eq(nursingCourses.id, id))
        .returning()
        .execute();

      if (!deleted) {
        return c.json({ error: "Course not found" }, 404);
      }

      const session = c.get("session");
      await db.insert(nursingAuditLogs).values({
        entity: "nursing_courses",
        entityId: String(id),
        action: "DELETE",
        changedBy: session?.user?.id,
        diff: deleted,
      }).execute();

      return c.json({ success: true, message: "Course deleted successfully" });
    } catch (err: any) {
      if (err.code === "23503" || err.message?.includes("foreign key")) {
        return c.json(
          { error: "Cannot delete course as it is referenced by existing academic batches, applicants, or fee structures." },
          400
        );
      }
      throw err;
    }
  })

  // -------------------------------------------------------------------------
  // Batches CRUD
  // -------------------------------------------------------------------------
  .get("/nursing/batches", async (c) => {
    const rows = await db
      .select({
        id: nursingBatches.id,
        courseId: nursingBatches.courseId,
        courseName: nursingCourses.name,
        courseCode: nursingCourses.code,
        academicYear: nursingBatches.academicYear,
        section: nursingBatches.section,
        maxSeats: nursingBatches.maxSeats,
        startDate: nursingBatches.startDate,
        endDate: nursingBatches.endDate,
        active: nursingBatches.active,
      })
      .from(nursingBatches)
      .leftJoin(nursingCourses, eq(nursingBatches.courseId, nursingCourses.id))
      .orderBy(desc(nursingBatches.id))
      .execute();
    return c.json(rows);
  })

  .post("/nursing/batches", async (c) => {
    const input = await jsonBody(
      c,
      z.object({
        courseId: z.number().int().positive(),
        academicYear: z.string().min(1),
        section: z.string().default("A"),
        maxSeats: z.number().int().positive().default(60),
        startDate: z.string().optional().nullable(),
        endDate: z.string().optional().nullable(),
      })
    );

    const [row] = await db.insert(nursingBatches).values(input).returning().execute();

    const session = c.get("session");
    await db.insert(nursingAuditLogs).values({
      entity: "nursing_batches",
      entityId: String(row.id),
      action: "CREATE",
      changedBy: session?.user?.id,
      diff: row,
    }).execute();

    return c.json(row, 201);
  })

  .put("/nursing/batches/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const input = await jsonBody(
      c,
      z.object({
        courseId: z.number().int().positive().optional(),
        academicYear: z.string().min(1).optional(),
        section: z.string().optional(),
        maxSeats: z.number().int().positive().optional(),
        active: z.boolean().optional(),
      })
    );

    const [updated] = await db
      .update(nursingBatches)
      .set({
        ...input,
        updatedAt: new Date(),
      })
      .where(eq(nursingBatches.id, id))
      .returning()
      .execute();

    if (!updated) {
      return c.json({ error: "Batch not found" }, 404);
    }

    const session = c.get("session");
    await db.insert(nursingAuditLogs).values({
      entity: "nursing_batches",
      entityId: String(id),
      action: "UPDATE",
      changedBy: session?.user?.id,
      diff: updated,
    }).execute();

    return c.json(updated);
  })

  .delete("/nursing/batches/:id", async (c) => {
    const id = Number(c.req.param("id"));

    const [deleted] = await db
      .delete(nursingBatches)
      .where(eq(nursingBatches.id, id))
      .returning()
      .execute();

    if (!deleted) {
      return c.json({ error: "Batch not found" }, 404);
    }

    const session = c.get("session");
    await db.insert(nursingAuditLogs).values({
      entity: "nursing_batches",
      entityId: String(id),
      action: "DELETE",
      changedBy: session?.user?.id,
      diff: deleted,
    }).execute();

    return c.json({ success: true, message: "Batch deleted successfully" });
  })

  // -------------------------------------------------------------------------
  // Applicants & Admissions CRUD
  // -------------------------------------------------------------------------
  .get("/nursing/applicants", async (c) => {
    const status = c.req.query("status");
    const courseId = c.req.query("courseId");
    const batchId = c.req.query("batchId");
    const quotaCategory = c.req.query("quotaCategory");
    const search = c.req.query("search")?.trim().toLowerCase();
    const academicYear = c.req.query("academicYear");
    const pageParam = c.req.query("page");
    const pageSizeParam = c.req.query("pageSize");

    let query = db
      .select({
        id: nursingApplicants.id,
        applicationNo: nursingApplicants.applicationNo,
        batchId: nursingApplicants.batchId,
        courseId: nursingApplicants.courseId,
        courseName: nursingCourses.name,
        academicYear: nursingApplicants.academicYear,
        name: nursingApplicants.name,
        email: nursingApplicants.email,
        phone: nursingApplicants.phone,
        aadharNo: nursingApplicants.aadharNo,
        gender: nursingApplicants.gender,
        dob: nursingApplicants.dob,
        bloodGroup: nursingApplicants.bloodGroup,
        address: nursingApplicants.address,
        // Referrer Details
        referrerId: nursingApplicants.referrerId,
        referralAmount: nursingApplicants.referralAmount,
        referralComments: nursingApplicants.referralComments,
        referrerName: nursingReferrers.name,
        referrerPhone: nursingReferrers.phone,
        // Parents Information
        fatherDeceased: nursingApplicants.fatherDeceased,
        fatherName: nursingApplicants.fatherName,
        fatherPhone: nursingApplicants.fatherPhone,
        fatherAadharNo: nursingApplicants.fatherAadharNo,
        fatherOccupation: nursingApplicants.fatherOccupation,
        fatherOrganization: nursingApplicants.fatherOrganization,
        fatherAnnualIncome: nursingApplicants.fatherAnnualIncome,
        motherDeceased: nursingApplicants.motherDeceased,
        motherName: nursingApplicants.motherName,
        motherPhone: nursingApplicants.motherPhone,
        motherAadharNo: nursingApplicants.motherAadharNo,
        motherOccupation: nursingApplicants.motherOccupation,
        motherOrganization: nursingApplicants.motherOrganization,
        motherAnnualIncome: nursingApplicants.motherAnnualIncome,
        // Guardian Information
        hasGuardian: nursingApplicants.hasGuardian,
        guardianName: nursingApplicants.guardianName,
        guardianRelation: nursingApplicants.guardianRelation,
        guardianPhone: nursingApplicants.guardianPhone,
        guardianAadharNo: nursingApplicants.guardianAadharNo,
        guardianOccupation: nursingApplicants.guardianOccupation,
        guardianOrganization: nursingApplicants.guardianOrganization,
        guardianAnnualIncome: nursingApplicants.guardianAnnualIncome,
        // Addresses
        presentAddress: nursingApplicants.presentAddress,
        presentDistrict: nursingApplicants.presentDistrict,
        presentPincode: nursingApplicants.presentPincode,
        presentState: nursingApplicants.presentState,
        permanentAddress: nursingApplicants.permanentAddress,
        permanentDistrict: nursingApplicants.permanentDistrict,
        permanentPincode: nursingApplicants.permanentPincode,
        permanentState: nursingApplicants.permanentState,
        // Academic History
        academicHistory: nursingApplicants.academicHistory,
        entranceMeritScore: nursingApplicants.entranceMeritScore,
        quotaCategory: nursingApplicants.quotaCategory,
        status: nursingApplicants.status,
        notes: nursingApplicants.notes,
        seatBookingAmount: nursingApplicants.seatBookingAmount,
        seatBookingStatus: nursingApplicants.seatBookingStatus,
        seatBookingReceiptNo: nursingApplicants.seatBookingReceiptNo,
        seatBookingDate: nursingApplicants.seatBookingDate,
        seatBookingPaymentMode: nursingApplicants.seatBookingPaymentMode,
        seatBookingNotes: nursingApplicants.seatBookingNotes,
        createdAt: nursingApplicants.createdAt,
      })
      .from(nursingApplicants)
      .leftJoin(nursingCourses, eq(nursingApplicants.courseId, nursingCourses.id))
      .leftJoin(nursingReferrers, eq(nursingApplicants.referrerId, nursingReferrers.id));

    const sortColumns = {
      applicationNo: nursingApplicants.applicationNo,
      name: sql`lower(${nursingApplicants.name})`,
      courseName: sql`lower(coalesce(${nursingCourses.name}, 'B.Sc Nursing'))`,
      entranceMeritScore: nursingApplicants.entranceMeritScore,
      status: nursingApplicants.status,
      seatBookingAmount: sql`coalesce(${nursingApplicants.seatBookingAmount}, 0)`,
    };
    const sortBy = c.req.query("sortBy");
    const sortColumn = sortBy && Object.prototype.hasOwnProperty.call(sortColumns, sortBy)
      ? sortColumns[sortBy as keyof typeof sortColumns]
      : undefined;
    const sortOrder = c.req.query("sortDirection") === "desc" ? desc : asc;
    const rows = await query.orderBy(
      ...(sortColumn ? [sortOrder(sortColumn)] : []),
      desc(nursingApplicants.id),
    ).execute();

    let filtered = rows;
    if (status && status !== "all") filtered = filtered.filter(r => r.status === status);
    if (courseId && courseId !== "0" && courseId !== "all") filtered = filtered.filter(r => r.courseId === Number(courseId));
    if (batchId && batchId !== "0" && batchId !== "all") filtered = filtered.filter(r => r.batchId === Number(batchId));
    if (quotaCategory && quotaCategory !== "all") filtered = filtered.filter(r => r.quotaCategory === quotaCategory);
    if (academicYear && academicYear !== "all") filtered = filtered.filter(r => r.academicYear === academicYear);
    if (search) {
      filtered = filtered.filter(r =>
        (r.name || "").toLowerCase().includes(search) ||
        (r.applicationNo || "").toLowerCase().includes(search) ||
        (r.email || "").toLowerCase().includes(search) ||
        (r.phone || "").toLowerCase().includes(search) ||
        (r.aadharNo || "").toLowerCase().includes(search) ||
        (r.fatherName || "").toLowerCase().includes(search) ||
        (r.fatherPhone || "").toLowerCase().includes(search) ||
        (r.motherPhone || "").toLowerCase().includes(search)
      );
    }

    if (pageParam !== undefined || pageSizeParam !== undefined) {
      const page = Math.max(1, Number(pageParam) || 1);
      const pageSize = Math.min(100, Math.max(1, Number(pageSizeParam) || 10));
      const totalRecords = filtered.length;
      const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
      const safePage = Math.min(page, totalPages);
      const offset = (safePage - 1) * pageSize;
      const paginatedRows = filtered.slice(offset, offset + pageSize);

      return c.json({
        data: paginatedRows,
        pagination: {
          page: safePage,
          pageSize,
          totalRecords,
          totalPages,
        },
      });
    }

    return c.json(filtered);
  })

  .post("/nursing/applicants", async (c) => {
    const input = await jsonBody(
      c,
      z.object({
        batchId: z.coerce.number().int().positive().optional().nullable(),
        courseId: z.coerce.number().int().positive("Select a valid program course"),
        academicYear: z.string().min(1).default(() => getAcademicYear()),
        name: z.string().min(1, "Applicant name is required"),
        email: z.string().optional().or(z.literal("")).nullable(),
        phone: z.string().transform((v) => (v ? v.replace(/\D/g, "") : "")).refine((v) => v.length === 10, "Student contact number must be exactly 10 digits"),
        aadharNo: z.string().transform((v) => (v ? v.replace(/\D/g, "") : "")).refine((v) => v.length === 12, "Student Aadhar number must be exactly 12 digits"),
        gender: z.string().default("Female"),
        dob: z.string().optional().nullable(),
        bloodGroup: z.string().optional().nullable(),
        address: z.string().optional().nullable(),
        // Referrer Details
        referrerId: z.coerce.number().optional().nullable(),
        referralAmount: z.string().optional().nullable(),
        referralComments: z.string().optional().nullable(),
        // Parents Information
        fatherDeceased: z.boolean().optional().default(false),
        fatherName: z.string().optional().nullable(),
        fatherPhone: z.string().optional().nullable().transform((v) => (v ? v.replace(/\D/g, "") : "")),
        fatherAadharNo: z.string().optional().nullable().transform((v) => (v ? v.replace(/\D/g, "") : "")),
        fatherOccupation: z.string().optional().nullable(),
        fatherOrganization: z.string().optional().nullable(),
        fatherAnnualIncome: z.coerce.number().optional().nullable(),
        motherDeceased: z.boolean().optional().default(false),
        motherName: z.string().optional().nullable(),
        motherPhone: z.string().optional().nullable().transform((v) => (v ? v.replace(/\D/g, "") : "")),
        motherAadharNo: z.string().optional().nullable().transform((v) => (v ? v.replace(/\D/g, "") : "")),
        motherOccupation: z.string().optional().nullable(),
        motherOrganization: z.string().optional().nullable(),
        motherAnnualIncome: z.coerce.number().optional().nullable(),
        // Guardian Information
        hasGuardian: z.boolean().optional().default(false),
        guardianName: z.string().optional().nullable(),
        guardianRelation: z.string().optional().nullable(),
        guardianPhone: z.string().optional().nullable().transform((v) => (v ? v.replace(/\D/g, "") : "")),
        guardianAadharNo: z.string().optional().nullable().transform((v) => (v ? v.replace(/\D/g, "") : "")),
        guardianOccupation: z.string().optional().nullable(),
        guardianOrganization: z.string().optional().nullable(),
        guardianAnnualIncome: z.coerce.number().optional().nullable(),
        // Addresses
        presentAddress: z.string().optional().nullable(),
        presentDistrict: z.string().optional().nullable(),
        presentPincode: z.string().optional().nullable(),
        presentState: z.string().optional().nullable(),
        permanentAddress: z.string().optional().nullable(),
        permanentDistrict: z.string().optional().nullable(),
        permanentPincode: z.string().optional().nullable(),
        permanentState: z.string().optional().nullable(),
        // Exams History
        academicHistory: z.any().optional().nullable(),
        entranceMeritScore: z.coerce
          .number({ message: "Entrance / Merit Score must be a valid number" })
          .min(0, "Entrance / Merit Score (%) must be at least 0%")
          .max(100, "Entrance / Merit Score (%) cannot exceed 100%")
          .default(0),
        quotaCategory: z.enum(["general", "reserved", "management"]).default("general"),
        notes: z.string().optional().nullable(),
      }).superRefine((data, ctx) => {
        if (!data.fatherDeceased) {
          if (!data.fatherPhone || data.fatherPhone.length !== 10) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["fatherPhone"], message: "Father's contact number must be exactly 10 digits" });
          }
          if (!data.fatherAadharNo || data.fatherAadharNo.length !== 12) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["fatherAadharNo"], message: "Father's Aadhar number must be exactly 12 digits" });
          }
        } else {
          if (!data.fatherName || !data.fatherName.trim()) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["fatherName"], message: "Father's name is required" });
          }
        }
        if (!data.motherDeceased) {
          if (!data.motherPhone || data.motherPhone.length !== 10) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["motherPhone"], message: "Mother's contact number must be exactly 10 digits" });
          }
          if (!data.motherAadharNo || data.motherAadharNo.length !== 12) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["motherAadharNo"], message: "Mother's Aadhar number must be exactly 12 digits" });
          }
        } else {
          if (!data.motherName || !data.motherName.trim()) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["motherName"], message: "Mother's name is required" });
          }
        }
        if (data.hasGuardian) {
          if (!data.guardianName || !data.guardianName.trim()) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["guardianName"], message: "Guardian's full name is required when guardian is enabled" });
          }
          if (!data.guardianRelation || !data.guardianRelation.trim()) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["guardianRelation"], message: "Relationship with student is required" });
          }
          if (!data.guardianPhone || data.guardianPhone.length !== 10) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["guardianPhone"], message: "Guardian's contact number is required and must be exactly 10 digits" });
          }
          if (!data.guardianAadharNo || data.guardianAadharNo.length !== 12) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["guardianAadharNo"], message: "Guardian's Aadhar number is required and must be exactly 12 digits" });
          }
        }
      })
    );

    const appStartYear = input.academicYear
      ? input.academicYear.split(/[-/]/)[0].trim()
      : String(new Date().getFullYear());
    const applicationNo = code(`NUR-APP-${appStartYear}`);
    const meritScore = typeof input.entranceMeritScore === "number" && !isNaN(input.entranceMeritScore)
      ? input.entranceMeritScore.toFixed(2)
      : "0.00";

    const [row] = await db
      .insert(nursingApplicants)
      .values({
        batchId: input.batchId || null,
        courseId: input.courseId,
        academicYear: input.academicYear,
        name: input.name.trim().toUpperCase(),
        email: input.email || "",
        phone: input.phone,
        aadharNo: input.aadharNo,
        gender: input.gender,
        dob: input.dob || null,
        bloodGroup: input.bloodGroup?.trim() || null,
        address: input.address || input.presentAddress || null,
        referrerId: input.referrerId || null,
        referralAmount: input.referralAmount ? String(input.referralAmount).trim() : null,
        referralComments: input.referralComments ? input.referralComments.trim() : null,
        fatherDeceased: Boolean(input.fatherDeceased),
        fatherName: input.fatherName || null,
        fatherPhone: input.fatherDeceased ? null : (input.fatherPhone || null),
        fatherAadharNo: input.fatherDeceased ? null : (input.fatherAadharNo || null),
        fatherOccupation: input.fatherDeceased ? null : (input.fatherOccupation || null),
        fatherOrganization: input.fatherDeceased ? null : (input.fatherOrganization || null),
        fatherAnnualIncome: input.fatherDeceased || input.fatherAnnualIncome == null ? null : String(input.fatherAnnualIncome),
        motherDeceased: Boolean(input.motherDeceased),
        motherName: input.motherName || null,
        motherPhone: input.motherDeceased ? null : (input.motherPhone || null),
        motherAadharNo: input.motherDeceased ? null : (input.motherAadharNo || null),
        motherOccupation: input.motherDeceased ? null : (input.motherOccupation || null),
        motherOrganization: input.motherDeceased ? null : (input.motherOrganization || null),
        motherAnnualIncome: input.motherDeceased || input.motherAnnualIncome == null ? null : String(input.motherAnnualIncome),
        hasGuardian: Boolean(input.hasGuardian),
        guardianName: input.hasGuardian ? (input.guardianName || null) : null,
        guardianRelation: input.hasGuardian ? (input.guardianRelation || null) : null,
        guardianPhone: input.hasGuardian ? (input.guardianPhone || null) : null,
        guardianAadharNo: input.hasGuardian ? (input.guardianAadharNo || null) : null,
        guardianOccupation: input.hasGuardian ? (input.guardianOccupation || null) : null,
        guardianOrganization: input.hasGuardian ? (input.guardianOrganization || null) : null,
        guardianAnnualIncome: input.hasGuardian && input.guardianAnnualIncome != null ? String(input.guardianAnnualIncome) : null,
        presentAddress: input.presentAddress || null,
        presentDistrict: input.presentDistrict || null,
        presentPincode: input.presentPincode || null,
        presentState: input.presentState || null,
        permanentAddress: input.permanentAddress || null,
        permanentDistrict: input.permanentDistrict || null,
        permanentPincode: input.permanentPincode || null,
        permanentState: input.permanentState || null,
        academicHistory: input.academicHistory || null,
        entranceMeritScore: meritScore,
        quotaCategory: input.quotaCategory,
        notes: input.notes || null,
        applicationNo,
        status: "pending",
      })
      .returning()
      .execute();

    const session = c.get("session");
    await db.insert(nursingAuditLogs).values({
      entity: "nursing_applicants",
      entityId: String(row.id),
      action: "CREATE",
      changedBy: session?.user?.id,
      diff: row,
    }).execute();

    return c.json(row, 201);
  })

  .put("/nursing/applicants/:id/status", async (c) => {
    const id = Number(c.req.param("id"));
    if (!id || isNaN(id)) return c.json({ error: "Invalid applicant ID" }, 400);

    const { status, notes } = await jsonBody(
      c,
      z.object({
        status: z.enum(["pending", "approved", "rejected", "converted"]),
        notes: z.string().optional().nullable(),
      })
    );

    const [updated] = await db
      .update(nursingApplicants)
      .set({
        status,
        notes: notes || undefined,
        updatedAt: new Date(),
      })
      .where(eq(nursingApplicants.id, id))
      .returning()
      .execute();

    if (!updated) {
      return c.json({ error: "Applicant not found" }, 404);
    }

    const session = c.get("session");
    await db.insert(nursingAuditLogs).values({
      entity: "nursing_applicants",
      entityId: String(id),
      action: "STATUS_UPDATE",
      changedBy: session?.user?.id,
      diff: { status, notes },
    }).execute();

    return c.json(updated);
  })

  .put("/nursing/applicants/:id", async (c) => {
    const id = Number(c.req.param("id"));
    if (!id || isNaN(id)) return c.json({ error: "Invalid applicant ID" }, 400);

    const input = await jsonBody(
      c,
      z.object({
        batchId: z.coerce.number().int().positive().optional().nullable(),
        courseId: z.coerce.number().int().positive("Select a valid program course").optional(),
        academicYear: z.string().min(1).optional(),
        name: z.string().min(1, "Applicant name is required").optional(),
        email: z.string().optional().or(z.literal("")).nullable(),
        phone: z.string().transform((v) => (v ? v.replace(/\D/g, "") : "")).refine((v) => !v || v.length === 10, "Student contact number must be exactly 10 digits").optional(),
        aadharNo: z.string().transform((v) => (v ? v.replace(/\D/g, "") : "")).refine((v) => !v || v.length === 12, "Student Aadhar number must be exactly 12 digits").optional(),
        gender: z.string().optional(),
        dob: z.string().optional().nullable(),
        bloodGroup: z.string().optional().nullable(),
        address: z.string().optional().nullable(),
        // Referrer Details
        referrerId: z.coerce.number().optional().nullable(),
        referralAmount: z.string().optional().nullable(),
        referralComments: z.string().optional().nullable(),
        // Parents Information
        fatherDeceased: z.boolean().optional(),
        fatherName: z.string().optional().nullable(),
        fatherPhone: z.string().optional().nullable().transform((v) => (v ? v.replace(/\D/g, "") : "")),
        fatherAadharNo: z.string().optional().nullable().transform((v) => (v ? v.replace(/\D/g, "") : "")),
        fatherOccupation: z.string().optional().nullable(),
        fatherOrganization: z.string().optional().nullable(),
        fatherAnnualIncome: z.coerce.number().optional().nullable(),
        motherDeceased: z.boolean().optional(),
        motherName: z.string().optional().nullable(),
        motherPhone: z.string().optional().nullable().transform((v) => (v ? v.replace(/\D/g, "") : "")),
        motherAadharNo: z.string().optional().nullable().transform((v) => (v ? v.replace(/\D/g, "") : "")),
        motherOccupation: z.string().optional().nullable(),
        motherOrganization: z.string().optional().nullable(),
        motherAnnualIncome: z.coerce.number().optional().nullable(),
        // Guardian Information
        hasGuardian: z.boolean().optional(),
        guardianName: z.string().optional().nullable(),
        guardianRelation: z.string().optional().nullable(),
        guardianPhone: z.string().optional().nullable().transform((v) => (v ? v.replace(/\D/g, "") : "")),
        guardianAadharNo: z.string().optional().nullable().transform((v) => (v ? v.replace(/\D/g, "") : "")),
        guardianOccupation: z.string().optional().nullable(),
        guardianOrganization: z.string().optional().nullable(),
        guardianAnnualIncome: z.coerce.number().optional().nullable(),
        // Addresses
        presentAddress: z.string().optional().nullable(),
        presentDistrict: z.string().optional().nullable(),
        presentPincode: z.string().optional().nullable(),
        presentState: z.string().optional().nullable(),
        permanentAddress: z.string().optional().nullable(),
        permanentDistrict: z.string().optional().nullable(),
        permanentPincode: z.string().optional().nullable(),
        permanentState: z.string().optional().nullable(),
        // Exams History
        academicHistory: z.any().optional().nullable(),
        entranceMeritScore: z.coerce
          .number({ message: "Entrance / Merit Score must be a valid number" })
          .min(0, "Entrance / Merit Score (%) must be at least 0%")
          .max(100, "Entrance / Merit Score (%) cannot exceed 100%")
          .optional(),
        quotaCategory: z.enum(["general", "reserved", "management"]).optional(),
        status: z.enum(["pending", "approved", "rejected", "converted"]).optional(),
        notes: z.string().optional().nullable(),
      }).superRefine((data, ctx) => {
        if (data.hasGuardian) {
          if (!data.guardianName || !data.guardianName.trim()) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["guardianName"], message: "Guardian's full name is required when guardian is enabled" });
          }
          if (!data.guardianRelation || !data.guardianRelation.trim()) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["guardianRelation"], message: "Relationship with student is required" });
          }
          if (!data.guardianPhone || data.guardianPhone.length !== 10) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["guardianPhone"], message: "Guardian's contact number is required and must be exactly 10 digits" });
          }
          if (!data.guardianAadharNo || data.guardianAadharNo.length !== 12) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["guardianAadharNo"], message: "Guardian's Aadhar number is required and must be exactly 12 digits" });
          }
        }
      })
    );

    const updatePayload: Record<string, any> = { updatedAt: new Date() };

    if (input.batchId !== undefined) updatePayload.batchId = input.batchId || null;
    if (input.courseId !== undefined) updatePayload.courseId = input.courseId;
    if (input.academicYear !== undefined) updatePayload.academicYear = input.academicYear;
    if (input.name !== undefined) updatePayload.name = input.name.trim().toUpperCase();
    if (input.email !== undefined) updatePayload.email = input.email || "";
    if (input.phone !== undefined) updatePayload.phone = input.phone || "";
    if (input.aadharNo !== undefined) updatePayload.aadharNo = input.aadharNo ? input.aadharNo.trim().toUpperCase() : null;
    if (input.gender !== undefined) updatePayload.gender = input.gender;
    if (input.dob !== undefined) updatePayload.dob = input.dob || null;
    if (input.bloodGroup !== undefined) updatePayload.bloodGroup = input.bloodGroup?.trim() || null;
    if (input.address !== undefined) updatePayload.address = input.address || null;
    if (input.referrerId !== undefined) updatePayload.referrerId = input.referrerId || null;
    if (input.referralAmount !== undefined) updatePayload.referralAmount = input.referralAmount ? String(input.referralAmount).trim() : null;
    if (input.referralComments !== undefined) updatePayload.referralComments = input.referralComments ? input.referralComments.trim() : null;
    if (input.fatherDeceased !== undefined) updatePayload.fatherDeceased = Boolean(input.fatherDeceased);
    if (input.fatherName !== undefined) updatePayload.fatherName = input.fatherName || null;
    if (input.fatherDeceased) {
      updatePayload.fatherPhone = null;
      updatePayload.fatherAadharNo = null;
      updatePayload.fatherOccupation = null;
      updatePayload.fatherOrganization = null;
      updatePayload.fatherAnnualIncome = null;
    } else {
      if (input.fatherPhone !== undefined) updatePayload.fatherPhone = input.fatherPhone ? input.fatherPhone.trim() : null;
      if (input.fatherAadharNo !== undefined) updatePayload.fatherAadharNo = input.fatherAadharNo ? input.fatherAadharNo.trim().toUpperCase() : null;
      if (input.fatherOccupation !== undefined) updatePayload.fatherOccupation = input.fatherOccupation || null;
      if (input.fatherOrganization !== undefined) updatePayload.fatherOrganization = input.fatherOrganization || null;
      if (input.fatherAnnualIncome !== undefined) updatePayload.fatherAnnualIncome = input.fatherAnnualIncome != null ? String(input.fatherAnnualIncome) : null;
    }
    if (input.motherDeceased !== undefined) updatePayload.motherDeceased = Boolean(input.motherDeceased);
    if (input.motherName !== undefined) updatePayload.motherName = input.motherName || null;
    if (input.motherDeceased) {
      updatePayload.motherPhone = null;
      updatePayload.motherAadharNo = null;
      updatePayload.motherOccupation = null;
      updatePayload.motherOrganization = null;
      updatePayload.motherAnnualIncome = null;
    } else {
      if (input.motherPhone !== undefined) updatePayload.motherPhone = input.motherPhone ? input.motherPhone.trim() : null;
      if (input.motherAadharNo !== undefined) updatePayload.motherAadharNo = input.motherAadharNo ? input.motherAadharNo.trim().toUpperCase() : null;
      if (input.motherOccupation !== undefined) updatePayload.motherOccupation = input.motherOccupation || null;
      if (input.motherOrganization !== undefined) updatePayload.motherOrganization = input.motherOrganization || null;
      if (input.motherAnnualIncome !== undefined) updatePayload.motherAnnualIncome = input.motherAnnualIncome != null ? String(input.motherAnnualIncome) : null;
    }
    if (input.hasGuardian !== undefined) updatePayload.hasGuardian = Boolean(input.hasGuardian);
    if (input.hasGuardian === false) {
      updatePayload.guardianName = null;
      updatePayload.guardianRelation = null;
      updatePayload.guardianPhone = null;
      updatePayload.guardianAadharNo = null;
      updatePayload.guardianOccupation = null;
      updatePayload.guardianOrganization = null;
      updatePayload.guardianAnnualIncome = null;
    } else {
      if (input.guardianName !== undefined) updatePayload.guardianName = input.guardianName || null;
      if (input.guardianRelation !== undefined) updatePayload.guardianRelation = input.guardianRelation || null;
      if (input.guardianPhone !== undefined) updatePayload.guardianPhone = input.guardianPhone ? input.guardianPhone.trim() : null;
      if (input.guardianAadharNo !== undefined) updatePayload.guardianAadharNo = input.guardianAadharNo ? input.guardianAadharNo.trim().toUpperCase() : null;
      if (input.guardianOccupation !== undefined) updatePayload.guardianOccupation = input.guardianOccupation || null;
      if (input.guardianOrganization !== undefined) updatePayload.guardianOrganization = input.guardianOrganization || null;
      if (input.guardianAnnualIncome !== undefined) updatePayload.guardianAnnualIncome = input.guardianAnnualIncome != null ? String(input.guardianAnnualIncome) : null;
    }
    if (input.presentAddress !== undefined) updatePayload.presentAddress = input.presentAddress || null;
    if (input.presentDistrict !== undefined) updatePayload.presentDistrict = input.presentDistrict || null;
    if (input.presentPincode !== undefined) updatePayload.presentPincode = input.presentPincode || null;
    if (input.presentState !== undefined) updatePayload.presentState = input.presentState || null;
    if (input.permanentAddress !== undefined) updatePayload.permanentAddress = input.permanentAddress || null;
    if (input.permanentDistrict !== undefined) updatePayload.permanentDistrict = input.permanentDistrict || null;
    if (input.permanentPincode !== undefined) updatePayload.permanentPincode = input.permanentPincode || null;
    if (input.permanentState !== undefined) updatePayload.permanentState = input.permanentState || null;
    if (input.academicHistory !== undefined) updatePayload.academicHistory = input.academicHistory || null;
    if (input.entranceMeritScore !== undefined) {
      updatePayload.entranceMeritScore = !isNaN(input.entranceMeritScore)
        ? input.entranceMeritScore.toFixed(2)
        : "0.00";
    }
    if (input.quotaCategory !== undefined) updatePayload.quotaCategory = input.quotaCategory;
    if (input.status !== undefined) updatePayload.status = input.status;
    if (input.notes !== undefined) updatePayload.notes = input.notes || null;

    const session = c.get("session");
    const updated = await db.transaction(async (tx) => {
      const [updatedApplicant] = await tx
        .update(nursingApplicants)
        .set(updatePayload)
        .where(eq(nursingApplicants.id, id))
        .returning()
        .execute();

      if (!updatedApplicant) return null;

      const referralChanged =
        input.referrerId !== undefined ||
        input.referralAmount !== undefined ||
        input.referralComments !== undefined;

      // A converted applicant also has a nursing_students row. Keep referral
      // attribution synchronized because the referrer ledger reads students
      // from that table and would otherwise omit later pipeline assignments.
      if (referralChanged) {
        await tx
          .update(nursingStudents)
          .set({
            referrerId: updatedApplicant.referrerId,
            referralAmount: updatedApplicant.referralAmount,
            referralComments: updatedApplicant.referralComments,
            updatedAt: new Date(),
          })
          .where(eq(nursingStudents.applicantId, id))
          .execute();
      }

      await tx.insert(nursingAuditLogs).values({
        entity: "nursing_applicants",
        entityId: String(id),
        action: "UPDATE",
        changedBy: session?.user?.id,
        diff: updatedApplicant,
      }).execute();

      return updatedApplicant;
    });

    if (!updated) {
      return c.json({ error: "Applicant not found" }, 404);
    }

    return c.json(updated);
  })

  // Record Seat Booking Advance Payment for an Applicant
  .post("/nursing/applicants/:id/seat-booking", async (c) => {
    const applicantId = Number(c.req.param("id"));
    const input = await jsonBody(
      c,
      z.object({
        amount: z.number().int("Seat booking advance must be a whole-rupee amount").positive("Seat booking advance amount must be greater than 0"),
        paymentMode: z.enum(["cash", "bank_transfer", "upi", "upi_bank_transfer_dr_je", "card", "cheque"]).default("cash"),
        paymentDate: z.string().default(() => new Date().toISOString().split("T")[0]),
        notes: z.string().optional().nullable(),
      })
    );

    const [applicant] = await db
      .select({
        id: nursingApplicants.id,
        applicationNo: nursingApplicants.applicationNo,
        name: nursingApplicants.name,
        courseId: nursingApplicants.courseId,
        courseName: nursingCourses.name,
        academicYear: nursingApplicants.academicYear,
        status: nursingApplicants.status,
        seatBookingStatus: nursingApplicants.seatBookingStatus,
        seatBookingAmount: nursingApplicants.seatBookingAmount,
      })
      .from(nursingApplicants)
      .leftJoin(nursingCourses, eq(nursingApplicants.courseId, nursingCourses.id))
      .where(eq(nursingApplicants.id, applicantId))
      .execute();

    if (!applicant) {
      return c.json({ error: "Applicant not found" }, 404);
    }

    if (applicant.status === "rejected") {
      return c.json({ error: "Cannot record seat booking for a rejected application." }, 400);
    }

    const currentYear = new Date().getFullYear();
    const invoiceNo = code(`INV-ADV-${currentYear}`);
    const receiptNumber = code(`RCP-ADV-${currentYear}`);
    const session = c.get("session");

    // Check if applicant is already converted to a student
    const [existingStudent] = await db
      .select({ id: nursingStudents.id })
      .from(nursingStudents)
      .where(eq(nursingStudents.applicantId, applicantId))
      .execute();

    // 1. Record in nursingFeeTransactions
    const [tx] = await db
      .insert(nursingFeeTransactions)
      .values({
        studentId: existingStudent?.id ?? null,
        applicantId: applicant.id,
        feeType: "Seat Booking Advance",
        paymentFrequency: "one_time",
        invoiceNo,
        receiptNumber,
        amount: String(input.amount),
        paymentMode: input.paymentMode,
        paymentDate: input.paymentDate,
        status: "paid",
        remarks: JSON.stringify({
          isSeatBookingAdvance: true,
          applicationNo: applicant.applicationNo,
          applicantName: applicant.name,
          courseName: applicant.courseName,
          academicYear: applicant.academicYear,
          notes: input.notes ?? null,
        }),
        collectedBy: session?.user?.id,
      })
      .returning()
      .execute();

    // 2. Update nursingApplicants (accumulate total advance amount)
    const currentTotal = toNum(applicant.seatBookingAmount);
    const newTotalAdvance = String(Math.round(currentTotal + input.amount));

    const [updatedApplicant] = await db
      .update(nursingApplicants)
      .set({
        seatBookingAmount: newTotalAdvance,
        seatBookingStatus: "unadjusted",
        seatBookingReceiptNo: receiptNumber,
        seatBookingDate: input.paymentDate,
        seatBookingPaymentMode: input.paymentMode,
        seatBookingNotes: input.notes ?? null,
        updatedAt: new Date(),
      })
      .where(eq(nursingApplicants.id, applicantId))
      .returning()
      .execute();

    await db.insert(nursingAuditLogs).values({
      entity: "nursing_applicants",
      entityId: String(applicantId),
      action: "BOOK_SEAT_ADVANCE",
      changedBy: session?.user?.id,
      diff: { amount: input.amount, receiptNumber, paymentMode: input.paymentMode, newTotalAdvance },
    }).execute();

    // Auto-sync ACON Cash Receipt to Daily Closing if payment mode is cash
    if (input.paymentMode.toLowerCase() === "cash") {
      await syncAconCashReceiptToDailyClosing(input.paymentDate);
    }

    return c.json({
      transaction: tx,
      applicant: updatedApplicant,
    }, 201);
  })

  // Get Fee Transactions & Receipts for an Applicant / Converted Student
  .get("/nursing/applicants/:id/transactions", async (c) => {
    const applicantId = Number(c.req.param("id"));
    if (!applicantId || isNaN(applicantId)) return c.json({ error: "Invalid applicant ID" }, 400);

    const [existingStudent] = await db
      .select({ id: nursingStudents.id })
      .from(nursingStudents)
      .where(eq(nursingStudents.applicantId, applicantId))
      .execute();

    const transactions = await db
      .select()
      .from(nursingFeeTransactions)
      .where(
        existingStudent
          ? or(
            eq(nursingFeeTransactions.applicantId, applicantId),
            eq(nursingFeeTransactions.studentId, existingStudent.id)
          )
          : eq(nursingFeeTransactions.applicantId, applicantId)
      )
      .orderBy(desc(nursingFeeTransactions.id))
      .execute();

    return c.json(transactions);
  })

  // Get Next Suggested Sequential Enrollment Number
  .get("/nursing/next-enrollment-no", async (c) => {
    const batchId = c.req.query("batchId");
    let batchStartYear = String(new Date().getFullYear());
    if (batchId) {
      const [batch] = await db.select().from(nursingBatches).where(eq(nursingBatches.id, Number(batchId))).execute();
      if (batch) {
        batchStartYear = batch.academicYear
          ? batch.academicYear.split(/[-/]/)[0].trim()
          : batch.startDate
            ? batch.startDate.slice(0, 4)
            : String(new Date().getFullYear());
      }
    }
    const enrollmentNo = await generateNextEnrollmentNo(batchStartYear);
    return c.json({ enrollmentNo });
  })

  // Transactionally Convert Applicant to Student
  .post("/nursing/applicants/:id/convert-to-student", async (c) => {
    const applicantId = Number(c.req.param("id"));
    const {
      batchId,
      enrollmentNo: userEnrollmentNo,
      bloodGroup: convertBloodGroup,
      hasGuardian,
      guardianName,
      guardianPhone,
      guardianRelation,
      guardianAadharNo,
      guardianOccupation,
      guardianOrganization,
      guardianAnnualIncome,
      referrerId,
      referralAmount,
      referralComments,
    } = await jsonBody(
      c,
      z.object({
        batchId: z.number().int().positive(),
        enrollmentNo: z.string().optional().nullable(),
        bloodGroup: z.string().optional().nullable(),
        hasGuardian: z.boolean().optional(),
        guardianName: z.string().optional().nullable(),
        guardianPhone: z.string().optional().nullable(),
        guardianRelation: z.string().optional().nullable(),
        guardianAadharNo: z.string().optional().nullable(),
        guardianOccupation: z.string().optional().nullable(),
        guardianOrganization: z.string().optional().nullable(),
        guardianAnnualIncome: z.union([z.number(), z.string()]).optional().nullable(),
        referrerId: z.coerce.number().optional().nullable(),
        referralAmount: z.string().optional().nullable(),
        referralComments: z.string().optional().nullable(),
      })
    );

    const [applicant] = await db.select().from(nursingApplicants).where(eq(nursingApplicants.id, applicantId)).execute();
    if (!applicant) {
      return c.json({ error: "Applicant not found" }, 404);
    }
    if (applicant.status === "converted") {
      return c.json({ error: "Applicant is already converted to student" }, 400);
    }

    // Check batch seat capacity
    const [batch] = await db.select().from(nursingBatches).where(eq(nursingBatches.id, batchId)).execute();
    if (!batch) {
      return c.json({ error: "Selected batch not found" }, 404);
    }

    const currentEnrolledCount = await db
      .select({ val: count() })
      .from(nursingStudents)
      .where(eq(nursingStudents.batchId, batchId))
      .then(res => res[0]?.val ?? 0);

    if (currentEnrolledCount >= batch.maxSeats) {
      return c.json({ error: `Batch maximum seat capacity (${batch.maxSeats}) reached.` }, 400);
    }

    const batchStartYear = batch.academicYear
      ? batch.academicYear.split(/[-/]/)[0].trim()
      : batch.startDate
        ? batch.startDate.slice(0, 4)
        : String(new Date().getFullYear());

    let finalEnrollmentNo = (userEnrollmentNo || "").trim();
    if (finalEnrollmentNo) {
      // User provided custom enrollment number -> verify uniqueness
      const [existingStudent] = await db
        .select({ id: nursingStudents.id })
        .from(nursingStudents)
        .where(sql`LOWER(${nursingStudents.enrollmentNo}) = LOWER(${finalEnrollmentNo})`)
        .execute();

      if (existingStudent) {
        return c.json({ error: `Enrollment number "${finalEnrollmentNo}" is already in use. Please provide a unique enrollment number.` }, 400);
      }
    } else {
      // Default to next auto sequence
      finalEnrollmentNo = await generateNextEnrollmentNo(batchStartYear);
    }

    const admissionDate = new Date().toISOString().split("T")[0];

    const isGuardianEnabled = hasGuardian !== undefined ? Boolean(hasGuardian) : Boolean(applicant.hasGuardian);

    // Transactional conversion
    const [student] = await db
      .insert(nursingStudents)
      .values({
        applicantId: applicant.id,
        batchId,
        enrollmentNo: finalEnrollmentNo,
        name: applicant.name,
        email: applicant.email,
        phone: applicant.phone,
        aadharNo: applicant.aadharNo,
        gender: applicant.gender,
        dob: applicant.dob,
        bloodGroup: convertBloodGroup !== undefined ? (convertBloodGroup?.trim() || null) : (applicant.bloodGroup || null),
        address: applicant.address,
        referrerId: referrerId !== undefined ? (referrerId || null) : (applicant.referrerId || null),
        referralAmount: referralAmount !== undefined ? (referralAmount ? String(referralAmount).trim() : null) : (applicant.referralAmount ? String(applicant.referralAmount).trim() : null),
        referralComments: referralComments !== undefined ? (referralComments ? referralComments.trim() : null) : (applicant.referralComments ? applicant.referralComments.trim() : null),
        fatherDeceased: Boolean(applicant.fatherDeceased),
        fatherName: applicant.fatherName,
        fatherPhone: applicant.fatherPhone,
        fatherAadharNo: applicant.fatherAadharNo,
        fatherOccupation: applicant.fatherOccupation,
        fatherOrganization: applicant.fatherOrganization,
        fatherAnnualIncome: applicant.fatherAnnualIncome,
        motherDeceased: Boolean(applicant.motherDeceased),
        motherName: applicant.motherName,
        motherPhone: applicant.motherPhone,
        motherAadharNo: applicant.motherAadharNo,
        motherOccupation: applicant.motherOccupation,
        motherOrganization: applicant.motherOrganization,
        motherAnnualIncome: applicant.motherAnnualIncome,
        hasGuardian: isGuardianEnabled,
        guardianName: isGuardianEnabled ? (guardianName ?? applicant.guardianName ?? null) : null,
        guardianRelation: isGuardianEnabled ? (guardianRelation ?? applicant.guardianRelation ?? null) : null,
        guardianPhone: isGuardianEnabled ? (guardianPhone ?? applicant.guardianPhone ?? null) : null,
        guardianAadharNo: isGuardianEnabled ? (guardianAadharNo ?? applicant.guardianAadharNo ?? null) : null,
        guardianOccupation: isGuardianEnabled ? (guardianOccupation ?? applicant.guardianOccupation ?? null) : null,
        guardianOrganization: isGuardianEnabled ? (guardianOrganization ?? applicant.guardianOrganization ?? null) : null,
        guardianAnnualIncome: isGuardianEnabled
          ? (guardianAnnualIncome != null ? String(guardianAnnualIncome) : (applicant.guardianAnnualIncome ? String(applicant.guardianAnnualIncome) : null))
          : null,
        presentAddress: applicant.presentAddress,
        presentDistrict: applicant.presentDistrict,
        presentPincode: applicant.presentPincode,
        presentState: applicant.presentState,
        permanentAddress: applicant.permanentAddress,
        permanentDistrict: applicant.permanentDistrict,
        permanentPincode: applicant.permanentPincode,
        permanentState: applicant.permanentState,
        academicHistory: applicant.academicHistory,
        status: "active",
        admissionDate,
      })
      .returning()
      .execute();

    // Link student documents from applicant if any
    await db
      .update(nursingStudentDocuments)
      .set({ studentId: student.id })
      .where(eq(nursingStudentDocuments.applicantId, applicant.id))
      .execute();

    // Link any fee transactions (e.g. seat booking advance) from applicant to student
    await db
      .update(nursingFeeTransactions)
      .set({ studentId: student.id })
      .where(eq(nursingFeeTransactions.applicantId, applicant.id))
      .execute();

    // Mark applicant status as converted
    await db
      .update(nursingApplicants)
      .set({ status: "converted", updatedAt: new Date() })
      .where(eq(nursingApplicants.id, applicant.id))
      .execute();

    const session = c.get("session");
    await db.insert(nursingAuditLogs).values({
      entity: "nursing_students",
      entityId: String(student.id),
      action: "CONVERT_TO_STUDENT",
      changedBy: session?.user?.id,
      diff: { applicantId: applicant.id, studentId: student.id, enrollmentNo: finalEnrollmentNo },
    }).execute();

    return c.json(student, 201);
  })

  // -------------------------------------------------------------------------
  // Student Master & Profile
  // -------------------------------------------------------------------------
  .get("/nursing/students", async (c) => {
    const batchId = c.req.query("batchId");
    const courseId = c.req.query("courseId");
    const status = c.req.query("status");
    const gender = c.req.query("gender");
    const quotaCategory = c.req.query("quotaCategory");
    const search = c.req.query("search")?.trim().toLowerCase();
    const academicYear = c.req.query("academicYear");
    const pageParam = c.req.query("page");
    const pageSizeParam = c.req.query("pageSize");

    const rows = await db
      .select({
        id: nursingStudents.id,
        applicantId: nursingStudents.applicantId,
        enrollmentNo: nursingStudents.enrollmentNo,
        name: nursingStudents.name,
        email: nursingStudents.email,
        phone: nursingStudents.phone,
        aadharNo: nursingStudents.aadharNo,
        gender: nursingStudents.gender,
        dob: nursingStudents.dob,
        bloodGroup: nursingStudents.bloodGroup,
        address: nursingStudents.address,
        referrerId: nursingStudents.referrerId,
        referralAmount: nursingStudents.referralAmount,
        referralComments: nursingStudents.referralComments,
        referrerName: nursingReferrers.name,
        referrerPhone: nursingReferrers.phone,
        fatherDeceased: nursingStudents.fatherDeceased,
        fatherName: nursingStudents.fatherName,
        fatherPhone: nursingStudents.fatherPhone,
        fatherAadharNo: nursingStudents.fatherAadharNo,
        fatherOccupation: nursingStudents.fatherOccupation,
        fatherOrganization: nursingStudents.fatherOrganization,
        fatherAnnualIncome: nursingStudents.fatherAnnualIncome,
        motherDeceased: nursingStudents.motherDeceased,
        motherName: nursingStudents.motherName,
        motherPhone: nursingStudents.motherPhone,
        motherAadharNo: nursingStudents.motherAadharNo,
        motherOccupation: nursingStudents.motherOccupation,
        motherOrganization: nursingStudents.motherOrganization,
        motherAnnualIncome: nursingStudents.motherAnnualIncome,
        presentAddress: nursingStudents.presentAddress,
        presentDistrict: nursingStudents.presentDistrict,
        presentPincode: nursingStudents.presentPincode,
        presentState: nursingStudents.presentState,
        permanentAddress: nursingStudents.permanentAddress,
        permanentDistrict: nursingStudents.permanentDistrict,
        permanentPincode: nursingStudents.permanentPincode,
        permanentState: nursingStudents.permanentState,
        academicHistory: nursingStudents.academicHistory,
        hasGuardian: nursingStudents.hasGuardian,
        guardianName: nursingStudents.guardianName,
        guardianRelation: nursingStudents.guardianRelation,
        guardianPhone: nursingStudents.guardianPhone,
        guardianAadharNo: nursingStudents.guardianAadharNo,
        guardianOccupation: nursingStudents.guardianOccupation,
        guardianOrganization: nursingStudents.guardianOrganization,
        guardianAnnualIncome: nursingStudents.guardianAnnualIncome,
        status: nursingStudents.status,
        batchId: nursingStudents.batchId,
        academicYear: nursingBatches.academicYear,
        section: nursingBatches.section,
        courseId: nursingBatches.courseId,
        courseName: nursingCourses.name,
        admissionDate: nursingStudents.admissionDate,
        applicationNo: nursingApplicants.applicationNo,
        quotaCategory: nursingApplicants.quotaCategory,
        entranceMeritScore: nursingApplicants.entranceMeritScore,
        applicantNotes: nursingApplicants.notes,
        seatBookingAmount: nursingApplicants.seatBookingAmount,
        seatBookingStatus: nursingApplicants.seatBookingStatus,
      })
      .from(nursingStudents)
      .leftJoin(nursingBatches, eq(nursingStudents.batchId, nursingBatches.id))
      .leftJoin(nursingCourses, eq(nursingBatches.courseId, nursingCourses.id))
      .leftJoin(nursingApplicants, eq(nursingStudents.applicantId, nursingApplicants.id))
      .leftJoin(nursingReferrers, eq(nursingStudents.referrerId, nursingReferrers.id))
      .orderBy(desc(nursingStudents.id))
      .execute();

    let filtered = rows;
    if (batchId && batchId !== "all" && batchId !== "0") filtered = filtered.filter(r => r.batchId === Number(batchId));
    if (courseId && courseId !== "all" && courseId !== "0") filtered = filtered.filter(r => r.courseId === Number(courseId));
    if (status && status !== "all") filtered = filtered.filter(r => r.status === status);
    if (gender && gender !== "all") filtered = filtered.filter(r => (r.gender || "").toLowerCase() === gender.toLowerCase());
    if (quotaCategory && quotaCategory !== "all") filtered = filtered.filter(r => (r.quotaCategory || "general").toLowerCase() === quotaCategory.toLowerCase());
    if (academicYear && academicYear !== "all") filtered = filtered.filter(r => r.academicYear === academicYear);
    if (search) {
      filtered = filtered.filter(r =>
        (r.name || "").toLowerCase().includes(search) ||
        (r.enrollmentNo || "").toLowerCase().includes(search) ||
        (r.email || "").toLowerCase().includes(search) ||
        (r.phone || "").toLowerCase().includes(search) ||
        (r.aadharNo || "").toLowerCase().includes(search) ||
        (r.applicationNo || "").toLowerCase().includes(search) ||
        (r.fatherName || "").toLowerCase().includes(search) ||
        (r.motherName || "").toLowerCase().includes(search) ||
        (r.guardianName || "").toLowerCase().includes(search)
      );
    }

    const sortValues = {
      enrollmentNo: (row: typeof rows[number]) => row.enrollmentNo || "",
      name: (row: typeof rows[number]) => row.name || "",
      aadharNo: (row: typeof rows[number]) => `${row.aadharNo || ""} ${row.quotaCategory || "general"}`,
      courseName: (row: typeof rows[number]) => row.courseName || "",
      batch: (row: typeof rows[number]) => `${row.academicYear || ""} ${row.section || ""}`,
      parents: (row: typeof rows[number]) => `${row.fatherName || ""} ${row.motherName || ""} ${row.guardianName || ""}`,
      status: (row: typeof rows[number]) => row.status || "",
    };
    const sortBy = c.req.query("sortBy");
    if (sortBy && Object.prototype.hasOwnProperty.call(sortValues, sortBy)) {
      const value = sortValues[sortBy as keyof typeof sortValues];
      const direction = c.req.query("sortDirection") === "desc" ? -1 : 1;
      const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
      filtered = [...filtered].sort((left, right) => direction * collator.compare(value(left), value(right)) || right.id - left.id);
    }

    if (pageParam !== undefined || pageSizeParam !== undefined) {
      const page = Math.max(1, Number(pageParam) || 1);
      const pageSize = Math.min(100, Math.max(1, Number(pageSizeParam) || 10));
      const totalRecords = filtered.length;
      const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
      const safePage = Math.min(page, totalPages);
      const offset = (safePage - 1) * pageSize;
      const paginatedRows = filtered.slice(offset, offset + pageSize);

      return c.json({
        data: paginatedRows,
        pagination: {
          page: safePage,
          pageSize,
          totalRecords,
          totalPages,
        },
      });
    }

    return c.json(filtered);
  })

  .get("/nursing/students/:id", async (c) => {
    const id = Number(c.req.param("id"));

    const [student] = await db
      .select({
        id: nursingStudents.id,
        applicantId: nursingStudents.applicantId,
        batchId: nursingStudents.batchId,
        enrollmentNo: nursingStudents.enrollmentNo,
        name: nursingStudents.name,
        email: nursingStudents.email,
        phone: nursingStudents.phone,
        aadharNo: nursingStudents.aadharNo,
        gender: nursingStudents.gender,
        dob: nursingStudents.dob,
        bloodGroup: nursingStudents.bloodGroup,
        address: nursingStudents.address,
        referrerId: nursingStudents.referrerId,
        referralAmount: nursingStudents.referralAmount,
        referralComments: nursingStudents.referralComments,
        referrerName: nursingReferrers.name,
        referrerPhone: nursingReferrers.phone,
        fatherDeceased: nursingStudents.fatherDeceased,
        fatherName: nursingStudents.fatherName,
        fatherPhone: nursingStudents.fatherPhone,
        fatherAadharNo: nursingStudents.fatherAadharNo,
        fatherOccupation: nursingStudents.fatherOccupation,
        fatherOrganization: nursingStudents.fatherOrganization,
        fatherAnnualIncome: nursingStudents.fatherAnnualIncome,
        motherDeceased: nursingStudents.motherDeceased,
        motherName: nursingStudents.motherName,
        motherPhone: nursingStudents.motherPhone,
        motherAadharNo: nursingStudents.motherAadharNo,
        motherOccupation: nursingStudents.motherOccupation,
        motherOrganization: nursingStudents.motherOrganization,
        motherAnnualIncome: nursingStudents.motherAnnualIncome,
        presentAddress: nursingStudents.presentAddress,
        presentDistrict: nursingStudents.presentDistrict,
        presentPincode: nursingStudents.presentPincode,
        presentState: nursingStudents.presentState,
        permanentAddress: nursingStudents.permanentAddress,
        permanentDistrict: nursingStudents.permanentDistrict,
        permanentPincode: nursingStudents.permanentPincode,
        permanentState: nursingStudents.permanentState,
        academicHistory: nursingStudents.academicHistory,
        hasGuardian: nursingStudents.hasGuardian,
        guardianName: nursingStudents.guardianName,
        guardianRelation: nursingStudents.guardianRelation,
        guardianPhone: nursingStudents.guardianPhone,
        guardianAadharNo: nursingStudents.guardianAadharNo,
        guardianOccupation: nursingStudents.guardianOccupation,
        guardianOrganization: nursingStudents.guardianOrganization,
        guardianAnnualIncome: nursingStudents.guardianAnnualIncome,
        status: nursingStudents.status,
        admissionDate: nursingStudents.admissionDate,
        photoUrl: nursingStudents.photoUrl,
        createdAt: nursingStudents.createdAt,
        updatedAt: nursingStudents.updatedAt,
        batchYear: nursingBatches.academicYear,
        batchSection: nursingBatches.section,
        courseId: nursingBatches.courseId,
        courseName: nursingCourses.name,
        courseCode: nursingCourses.code,
        applicationNo: nursingApplicants.applicationNo,
        entranceMeritScore: nursingApplicants.entranceMeritScore,
        quotaCategory: nursingApplicants.quotaCategory,
        applicantNotes: nursingApplicants.notes,
        seatBookingAmount: nursingApplicants.seatBookingAmount,
        seatBookingStatus: nursingApplicants.seatBookingStatus,
        seatBookingReceiptNo: nursingApplicants.seatBookingReceiptNo,
        seatBookingDate: nursingApplicants.seatBookingDate,
        seatBookingPaymentMode: nursingApplicants.seatBookingPaymentMode,
        seatBookingNotes: nursingApplicants.seatBookingNotes,
      })
      .from(nursingStudents)
      .leftJoin(nursingBatches, eq(nursingStudents.batchId, nursingBatches.id))
      .leftJoin(nursingCourses, eq(nursingBatches.courseId, nursingCourses.id))
      .leftJoin(nursingApplicants, eq(nursingStudents.applicantId, nursingApplicants.id))
      .leftJoin(nursingReferrers, eq(nursingStudents.referrerId, nursingReferrers.id))
      .where(eq(nursingStudents.id, id))
      .execute();

    if (!student) {
      return c.json({ error: "Student not found" }, 404);
    }

    const documents = await db.select().from(nursingStudentDocuments).where(eq(nursingStudentDocuments.studentId, id)).execute();
    const feeTransactions = await db.select().from(nursingFeeTransactions).where(eq(nursingFeeTransactions.studentId, id)).orderBy(desc(nursingFeeTransactions.id)).execute();
    const attendanceRecords = await db.select().from(nursingAttendanceRecords).where(eq(nursingAttendanceRecords.studentId, id)).orderBy(desc(nursingAttendanceRecords.sessionDate)).execute();

    const totalSessions = attendanceRecords.length;
    const presentSessions = attendanceRecords.filter(r => r.status === "present").length;
    const attendancePercent = totalSessions > 0 ? Math.round((presentSessions / totalSessions) * 100) : 0;

    return c.json({
      ...student,
      documents,
      feeTransactions,
      attendanceRecords,
      attendanceStats: {
        totalSessions,
        presentSessions,
        attendancePercent,
      },
    });
  })

  .patch("/nursing/students/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const input = await jsonBody(
      c,
      z.object({
        name: z.string().min(1).optional(),
        email: z.string().optional().nullable().transform((v) => v?.trim() || ""),
        phone: z.string().min(1).optional(),
        aadharNo: z.string().nullable().optional(),
        gender: z.string().optional(),
        dob: z.string().nullable().optional(),
        bloodGroup: z.string().nullable().optional(),
        address: z.string().nullable().optional(),
        fatherName: z.string().nullable().optional(),
        fatherPhone: z.string().nullable().optional(),
        fatherAadharNo: z.string().nullable().optional(),
        fatherOccupation: z.string().nullable().optional(),
        fatherOrganization: z.string().nullable().optional(),
        fatherAnnualIncome: z.union([z.string(), z.number()]).nullable().optional().transform((v) => v != null && v !== "" ? String(v) : null),
        motherName: z.string().nullable().optional(),
        motherPhone: z.string().nullable().optional(),
        motherAadharNo: z.string().nullable().optional(),
        motherOccupation: z.string().nullable().optional(),
        motherOrganization: z.string().nullable().optional(),
        motherAnnualIncome: z.union([z.string(), z.number()]).nullable().optional().transform((v) => v != null && v !== "" ? String(v) : null),
        presentAddress: z.string().nullable().optional(),
        presentDistrict: z.string().nullable().optional(),
        presentPincode: z.string().nullable().optional(),
        presentState: z.string().nullable().optional(),
        permanentAddress: z.string().nullable().optional(),
        permanentDistrict: z.string().nullable().optional(),
        permanentPincode: z.string().nullable().optional(),
        permanentState: z.string().nullable().optional(),
        academicHistory: z.any().optional(),
        guardianName: z.string().nullable().optional(),
        guardianPhone: z.string().nullable().optional(),
        guardianRelation: z.string().nullable().optional(),
        batchId: z.coerce.number().optional(),
        status: z.enum(["active", "promoted", "graduated", "dropped", "transferred"]).optional(),
        admissionDate: z.string().nullable().optional(),
        enrollmentNo: z.string().min(1).optional(),
        quotaCategory: z.enum(["general", "reserved", "management"]).optional(),
        entranceMeritScore: z.union([z.string(), z.number()]).optional(),
        applicantNotes: z.string().nullable().optional(),
      })
    );

    const [existing] = await db
      .select()
      .from(nursingStudents)
      .where(eq(nursingStudents.id, id))
      .execute();

    if (!existing) {
      return c.json({ error: "Student not found" }, 404);
    }

    if (input.enrollmentNo) {
      const trimmed = input.enrollmentNo.trim();
      const [duplicate] = await db
        .select({ id: nursingStudents.id })
        .from(nursingStudents)
        .where(
          and(
            sql`LOWER(${nursingStudents.enrollmentNo}) = LOWER(${trimmed})`,
            ne(nursingStudents.id, id)
          )
        )
        .execute();

      if (duplicate) {
        return c.json({ error: `Enrollment number "${trimmed}" is already assigned to another student.` }, 400);
      }
      input.enrollmentNo = trimmed;
    }

    const { quotaCategory, entranceMeritScore, applicantNotes, ...studentFields } = input;

    const [updated] = await db
      .update(nursingStudents)
      .set({
        ...studentFields,
        ...(studentFields.bloodGroup !== undefined ? { bloodGroup: studentFields.bloodGroup?.trim() || null } : {}),
        fatherAnnualIncome: studentFields.fatherAnnualIncome ?? null,
        motherAnnualIncome: studentFields.motherAnnualIncome ?? null,
        updatedAt: new Date(),
      })
      .where(eq(nursingStudents.id, id))
      .returning()
      .execute();

    if (existing.applicantId && (quotaCategory !== undefined || entranceMeritScore !== undefined || applicantNotes !== undefined)) {
      const applicantUpdates: any = {};
      if (quotaCategory !== undefined) applicantUpdates.quotaCategory = quotaCategory;
      if (entranceMeritScore !== undefined) applicantUpdates.entranceMeritScore = String(entranceMeritScore);
      if (applicantNotes !== undefined) applicantUpdates.notes = applicantNotes;
      applicantUpdates.updatedAt = new Date();

      await db
        .update(nursingApplicants)
        .set(applicantUpdates)
        .where(eq(nursingApplicants.id, existing.applicantId))
        .execute();
    }

    return c.json(updated);
  })

  // Documents Endpoints (MinIO Powered)
  .post("/nursing/students/:id/documents", async (c) => {
    const studentId = Number(c.req.param("id"));
    const contentType = c.req.header("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const body = await c.req.parseBody();
      const fileEntry = body["file"] || body["document"];
      const documentType = String(body["documentType"] || "certificate");
      let title = String(body["title"] || "").trim();

      if (!fileEntry || !(fileEntry instanceof File) || fileEntry.size === 0) {
        return c.json({ error: "No document file provided" }, 400);
      }

      if (!title) {
        title = fileEntry.name;
      }

      try {
        const fileUrl = await saveStudentDocument(fileEntry, studentId, documentType);
        const [doc] = await db
          .insert(nursingStudentDocuments)
          .values({
            studentId,
            documentType,
            title,
            fileUrl,
            verificationStatus: "pending",
          })
          .returning()
          .execute();

        return c.json(doc, 201);
      } catch (err: any) {
        console.error("[MinIO] Failed to upload student document:", err);
        return c.json({ error: "Failed to upload document to storage" }, 500);
      }
    }

    // JSON fallback
    const input = await jsonBody(
      c,
      z.object({
        documentType: z.string().min(1),
        title: z.string().min(1),
        fileUrl: z.string().min(1),
      })
    );

    const [doc] = await db
      .insert(nursingStudentDocuments)
      .values({
        studentId,
        ...input,
        verificationStatus: "pending",
      })
      .returning()
      .execute();

    return c.json(doc, 201);
  })

  .get("/nursing/documents/:id/file", async (c) => {
    const id = Number(c.req.param("id"));
    const [doc] = await db
      .select()
      .from(nursingStudentDocuments)
      .where(eq(nursingStudentDocuments.id, id))
      .limit(1)
      .execute();

    if (!doc || !doc.fileUrl) {
      return c.json({ error: "Document not found" }, 404);
    }

    if (doc.fileUrl.startsWith("http://") || doc.fileUrl.startsWith("https://")) {
      return c.redirect(doc.fileUrl);
    }

    const docStream = await getDocumentStream(doc.fileUrl);
    if (!docStream) {
      return c.json({ error: "Document file not found in storage" }, 404);
    }

    const isDownload = c.req.query("download") === "1";
    const headers: Record<string, string> = {
      "Content-Type": docStream.mimeType,
      "Content-Disposition": isDownload
        ? `attachment; filename="${docStream.filename}"`
        : `inline; filename="${docStream.filename}"`,
    };

    return new Response(docStream.stream as any, { headers });
  })

  .delete("/nursing/documents/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [doc] = await db
      .select()
      .from(nursingStudentDocuments)
      .where(eq(nursingStudentDocuments.id, id))
      .limit(1)
      .execute();

    if (!doc) {
      return c.json({ error: "Document not found" }, 404);
    }

    if (doc.fileUrl && !doc.fileUrl.startsWith("http://") && !doc.fileUrl.startsWith("https://")) {
      try {
        await deleteDocument(doc.fileUrl);
      } catch (err) {
        console.error("Failed to delete document from MinIO:", err);
      }
    }

    await db
      .delete(nursingStudentDocuments)
      .where(eq(nursingStudentDocuments.id, id))
      .execute();

    return c.json({ success: true });
  })

  .patch("/nursing/documents/:id/verify", async (c) => {
    const id = Number(c.req.param("id"));
    const { verificationStatus } = await jsonBody(
      c,
      z.object({
        verificationStatus: z.enum(["verified", "rejected"]),
      })
    );

    const session = c.get("session");
    const [updated] = await db
      .update(nursingStudentDocuments)
      .set({
        verificationStatus,
        verifiedBy: session?.user?.id,
        verifiedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(nursingStudentDocuments.id, id))
      .returning()
      .execute();

    return c.json(updated);
  })

  // -------------------------------------------------------------------------
  // Fee Structures & Transactions (Simplified Monthly Fee Architecture)
  // -------------------------------------------------------------------------
  .get("/nursing/fees/structures", async (c) => {
    const rows = await db
      .select({
        id: nursingFeeStructures.id,
        courseId: nursingFeeStructures.courseId,
        courseName: nursingCourses.name,
        quotaCategory: nursingFeeStructures.quotaCategory,
        academicYear: nursingFeeStructures.academicYear,
        feeType: nursingFeeStructures.feeType,
        paymentFrequency: nursingFeeStructures.paymentFrequency,
        oneTimeRebatePercent: nursingFeeStructures.oneTimeRebatePercent,
        tuitionFee: nursingFeeStructures.tuitionFee,
        admissionFee: nursingFeeStructures.admissionFee,
        securityDeposit: nursingFeeStructures.securityDeposit,
        uniformFee: nursingFeeStructures.uniformFee,
        hostelFee: nursingFeeStructures.hostelFee,
        hostelMessMonthlyFee: nursingFeeStructures.hostelMessMonthlyFee,
        examFee: nursingFeeStructures.examFee,
        miscFee: nursingFeeStructures.miscFee,
        rebatesConfig: nursingFeeStructures.rebatesConfig,
        surchargesConfig: nursingFeeStructures.surchargesConfig,
        componentsConfig: nursingFeeStructures.componentsConfig,
        totalAmount: nursingFeeStructures.totalAmount,
      })
      .from(nursingFeeStructures)
      .leftJoin(nursingCourses, eq(nursingFeeStructures.courseId, nursingCourses.id))
      .orderBy(desc(nursingFeeStructures.id))
      .execute();

    const enriched = rows.map((r) => {
      const extracted = extractMonthlyTariffs(r);
      return {
        ...r,
        monthlyCourseFee: extracted.monthlyCourseFee,
        monthlyHostelFee: extracted.monthlyHostelFee,
        monthlyMessFee: extracted.monthlyMessFee,
        monthlyTotal: extracted.monthlyTotal,
      };
    });

    return c.json(enriched);
  })

  .get("/nursing/fees/structure-for-student/:studentId", async (c) => {
    const studentId = Number(c.req.param("studentId"));
    if (!studentId || isNaN(studentId)) return c.json({ error: "Invalid student ID" }, 400);

    const [student] = await db
      .select({
        id: nursingStudents.id,
        batchId: nursingStudents.batchId,
        applicantId: nursingStudents.applicantId,
        quotaCategory: nursingApplicants.quotaCategory,
        applicantCourseId: nursingApplicants.courseId,
        applicantAcademicYear: nursingApplicants.academicYear,
      })
      .from(nursingStudents)
      .leftJoin(nursingApplicants, eq(nursingStudents.applicantId, nursingApplicants.id))
      .where(eq(nursingStudents.id, studentId))
      .execute();

    if (!student) return c.json({ error: "Student not found" }, 404);

    let courseId: number | null = student.applicantCourseId || null;
    let academicYear: string | null = (c.req.query("academicYear") || student.applicantAcademicYear || "").trim() || null;
    let courseName = "";

    if (student.batchId) {
      const [batch] = await db
        .select({
          courseId: nursingBatches.courseId,
          academicYear: nursingBatches.academicYear,
          courseName: nursingCourses.name,
        })
        .from(nursingBatches)
        .leftJoin(nursingCourses, eq(nursingBatches.courseId, nursingCourses.id))
        .where(eq(nursingBatches.id, student.batchId))
        .execute();

      if (batch) {
        courseId = batch.courseId || courseId;
        if (!c.req.query("academicYear")) {
          academicYear = batch.academicYear || academicYear;
        }
        courseName = batch.courseName || "";
      }
    }

    if (courseId && !courseName) {
      const [course] = await db
        .select({ name: nursingCourses.name })
        .from(nursingCourses)
        .where(eq(nursingCourses.id, courseId))
        .execute();
      if (course) courseName = course.name;
    }

    // Query fee structures defined in College Fee Master (http://localhost:5173/college/fee-structures)
    let structures: any[] = [];
    if (courseId) {
      structures = await db
        .select({
          id: nursingFeeStructures.id,
          courseId: nursingFeeStructures.courseId,
          academicYear: nursingFeeStructures.academicYear,
          quotaCategory: nursingFeeStructures.quotaCategory,
          tuitionFee: nursingFeeStructures.tuitionFee,
          hostelFee: nursingFeeStructures.hostelFee,
          hostelMessMonthlyFee: nursingFeeStructures.hostelMessMonthlyFee,
          paymentFrequency: nursingFeeStructures.paymentFrequency,
          feeType: nursingFeeStructures.feeType,
          componentsConfig: nursingFeeStructures.componentsConfig,
          totalAmount: nursingFeeStructures.totalAmount,
        })
        .from(nursingFeeStructures)
        .where(eq(nursingFeeStructures.courseId, courseId))
        .orderBy(desc(nursingFeeStructures.id))
        .execute();
    } else {
      structures = await db
        .select({
          id: nursingFeeStructures.id,
          courseId: nursingFeeStructures.courseId,
          academicYear: nursingFeeStructures.academicYear,
          quotaCategory: nursingFeeStructures.quotaCategory,
          tuitionFee: nursingFeeStructures.tuitionFee,
          hostelFee: nursingFeeStructures.hostelFee,
          hostelMessMonthlyFee: nursingFeeStructures.hostelMessMonthlyFee,
          paymentFrequency: nursingFeeStructures.paymentFrequency,
          feeType: nursingFeeStructures.feeType,
          componentsConfig: nursingFeeStructures.componentsConfig,
          totalAmount: nursingFeeStructures.totalAmount,
        })
        .from(nursingFeeStructures)
        .orderBy(desc(nursingFeeStructures.id))
        .execute();
    }

    const studentQuota = (student.quotaCategory || "general").toLowerCase();
    const targetAy = (c.req.query("academicYear") || academicYear || "").trim();

    // Match priority against the Fee Master structures:
    // 1. Target AY + student quota
    // 2. Target AY + "general" quota
    // 3. Target AY (any quota)
    // 4. Student quota (across any AY)
    // 5. "general" quota (across any AY)
    // 6. Most recent structure for this course/college
    const match =
      (targetAy ? structures.find((s) => s.academicYear === targetAy && (s.quotaCategory || "").toLowerCase() === studentQuota) : null) ||
      (targetAy ? structures.find((s) => s.academicYear === targetAy && (s.quotaCategory || "").toLowerCase() === "general") : null) ||
      (targetAy ? structures.find((s) => s.academicYear === targetAy) : null) ||
      structures.find((s) => (s.quotaCategory || "").toLowerCase() === studentQuota) ||
      structures.find((s) => (s.quotaCategory || "").toLowerCase() === "general") ||
      structures[0];

    let monthlyCourseFee = 0;
    let monthlyHostelFee = 0;
    let monthlyMessFee = 0;
    let structureId: number | null = null;
    let structAy: string | null = targetAy || academicYear;
    let structQuota: string = studentQuota;

    if (match) {
      structureId = match.id;
      structAy = match.academicYear;
      structQuota = match.quotaCategory;
      const extracted = extractMonthlyTariffs(match);
      monthlyCourseFee = extracted.monthlyCourseFee;
      monthlyHostelFee = extracted.monthlyHostelFee;
      monthlyMessFee = extracted.monthlyMessFee;
    }

    const monthlyTotal = monthlyCourseFee + monthlyHostelFee + monthlyMessFee;

    return c.json({
      structureId,
      courseId,
      courseName,
      academicYear: structAy,
      quotaCategory: structQuota,
      monthlyCourseFee,
      monthlyHostelFee,
      monthlyMessFee,
      monthlyTotal,
    });
  })

  .post("/nursing/fees/structures", async (c) => {
    const input = await jsonBody(
      c,
      z.object({
        courseId: z.number().int().positive(),
        quotaCategory: z.string().default("general"),
        academicYear: z.string().min(1).default(() => { const y = new Date().getFullYear(); return `${y}-${y + 1}`; }),
        feeType: z.string().min(1).default("Monthly Fee Structure"),
        paymentFrequency: z.string().default("monthly"),
        monthlyCourseFee: z.number().min(0).optional(),
        monthlyHostelFee: z.number().min(0).optional(),
        monthlyMessFee: z.number().min(0).optional(),
        oneTimeRebatePercent: z.number().min(0).max(100).default(0),
        totalAnnualFees: z.number().min(0).optional(),
        tuitionFee: z.number().min(0).default(0),
        admissionFee: z.number().min(0).default(0),
        securityDeposit: z.number().min(0).default(0),
        uniformFee: z.number().min(0).default(0),
        hostelFee: z.number().min(0).default(0),
        hostelMessMonthlyFee: z.number().min(0).default(0),
        examFee: z.number().min(0).default(0),
        miscFee: z.number().min(0).default(0),
        rebatesConfig: z.string().optional(),
        surchargesConfig: z.string().optional(),
        componentsConfig: z.string().optional(),
        totalAmount: z.union([z.number(), z.string()]).optional(),
      })
    );

    // Duplicate check for (courseId, academicYear, quotaCategory)
    const existing = await db
      .select({ id: nursingFeeStructures.id })
      .from(nursingFeeStructures)
      .where(
        and(
          eq(nursingFeeStructures.courseId, input.courseId),
          eq(nursingFeeStructures.academicYear, input.academicYear),
          eq(nursingFeeStructures.quotaCategory, input.quotaCategory)
        )
      )
      .execute();

    if (existing.length > 0) {
      return c.json(
        { error: `A fee structure for this course program, academic batch (${input.academicYear}), and quota category already exists.` },
        400
      );
    }

    const courseFeeMonthly = input.monthlyCourseFee ?? input.tuitionFee ?? 0;
    const hostelFeeMonthly = input.monthlyHostelFee ?? input.hostelFee ?? 0;
    const messFeeMonthly = input.monthlyMessFee ?? input.hostelMessMonthlyFee ?? 0;
    const monthlySum = courseFeeMonthly + hostelFeeMonthly + messFeeMonthly;

    const calculatedAnnualTotal =
      courseFeeMonthly +
      input.admissionFee +
      input.securityDeposit +
      input.uniformFee +
      hostelFeeMonthly +
      (messFeeMonthly * 12) +
      input.examFee +
      input.miscFee;

    const totalVal = input.totalAmount != null
      ? Number(input.totalAmount)
      : monthlySum > 0
        ? monthlySum
        : input.totalAnnualFees && input.totalAnnualFees > 0
          ? input.totalAnnualFees
          : calculatedAnnualTotal;

    const rebatePercent = input.oneTimeRebatePercent ?? 0;

    try {
      const [row] = await db
        .insert(nursingFeeStructures)
        .values({
          courseId: input.courseId,
          quotaCategory: input.quotaCategory,
          academicYear: input.academicYear,
          feeType: input.feeType,
          paymentFrequency: input.paymentFrequency || "monthly",
          oneTimeRebatePercent: rebatePercent.toFixed(2),
          tuitionFee: courseFeeMonthly.toFixed(2),
          admissionFee: input.admissionFee.toFixed(2),
          securityDeposit: input.securityDeposit.toFixed(2),
          uniformFee: input.uniformFee.toFixed(2),
          hostelFee: hostelFeeMonthly.toFixed(2),
          hostelMessMonthlyFee: messFeeMonthly.toFixed(2),
          examFee: input.examFee.toFixed(2),
          miscFee: input.miscFee.toFixed(2),
          rebatesConfig: input.rebatesConfig || null,
          surchargesConfig: input.surchargesConfig || null,
          componentsConfig: input.componentsConfig || null,
          totalAmount: totalVal.toFixed(2),
        })
        .returning()
        .execute();

      return c.json({
        ...row,
        monthlyCourseFee: courseFeeMonthly,
        monthlyHostelFee: hostelFeeMonthly,
        monthlyMessFee: messFeeMonthly,
        monthlyTotal: monthlySum > 0 ? monthlySum : totalVal,
      }, 201);
    } catch (err: any) {
      if (err.code === "23505" || err.message?.includes("unique") || err.message?.includes("duplicate")) {
        return c.json(
          { error: `A fee structure for this course program, academic batch (${input.academicYear}), and quota category already exists.` },
          400
        );
      }
      return c.json({ error: err.message || "Failed to create fee structure" }, 500);
    }
  })

  .put("/nursing/fees/structures/:id", async (c) => {
    const id = parseInt(c.req.param("id"));
    if (!id || isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

    const input = await jsonBody(
      c,
      z.object({
        courseId: z.number().int().positive().optional(),
        quotaCategory: z.string().optional(),
        academicYear: z.string().optional(),
        feeType: z.string().optional(),
        paymentFrequency: z.string().optional(),
        monthlyCourseFee: z.number().min(0).optional(),
        monthlyHostelFee: z.number().min(0).optional(),
        monthlyMessFee: z.number().min(0).optional(),
        oneTimeRebatePercent: z.number().min(0).max(100).optional(),
        totalAnnualFees: z.number().min(0).optional(),
        totalAmount: z.union([z.number(), z.string()]).optional(),
        tuitionFee: z.number().min(0).optional(),
        admissionFee: z.number().min(0).optional(),
        securityDeposit: z.number().min(0).optional(),
        uniformFee: z.number().min(0).optional(),
        hostelFee: z.number().min(0).optional(),
        hostelMessMonthlyFee: z.number().min(0).optional(),
        examFee: z.number().min(0).optional(),
        miscFee: z.number().min(0).optional(),
        rebatesConfig: z.string().optional(),
        surchargesConfig: z.string().optional(),
        componentsConfig: z.string().optional(),
      })
    );

    if (input.courseId || input.academicYear || input.quotaCategory) {
      const current = await db
        .select({
          courseId: nursingFeeStructures.courseId,
          academicYear: nursingFeeStructures.academicYear,
          quotaCategory: nursingFeeStructures.quotaCategory,
        })
        .from(nursingFeeStructures)
        .where(eq(nursingFeeStructures.id, id))
        .execute();

      if (current.length > 0) {
        const cId = input.courseId ?? current[0].courseId;
        const aYear = input.academicYear ?? current[0].academicYear;
        const qCat = input.quotaCategory ?? current[0].quotaCategory;

        const existing = await db
          .select({ id: nursingFeeStructures.id })
          .from(nursingFeeStructures)
          .where(
            and(
              ne(nursingFeeStructures.id, id),
              eq(nursingFeeStructures.courseId, cId),
              eq(nursingFeeStructures.academicYear, aYear),
              eq(nursingFeeStructures.quotaCategory, qCat)
            )
          )
          .execute();

        if (existing.length > 0) {
          return c.json(
            { error: `A fee structure for this course program, academic batch (${aYear}), and quota category already exists.` },
            400
          );
        }
      }
    }

    const courseFeeMonthly = input.monthlyCourseFee ?? input.tuitionFee;
    const hostelFeeMonthly = input.monthlyHostelFee ?? input.hostelFee;
    const messFeeMonthly = input.monthlyMessFee ?? input.hostelMessMonthlyFee;

    const admission = input.admissionFee ?? 0;
    const deposit = input.securityDeposit ?? 0;
    const uniform = input.uniformFee ?? 0;
    const exam = input.examFee ?? 0;
    const misc = input.miscFee ?? 0;

    const updateData: any = {
      ...(input.courseId ? { courseId: input.courseId } : {}),
      ...(input.quotaCategory ? { quotaCategory: input.quotaCategory } : {}),
      ...(input.academicYear ? { academicYear: input.academicYear } : {}),
      ...(input.feeType ? { feeType: input.feeType } : {}),
      ...(input.paymentFrequency ? { paymentFrequency: input.paymentFrequency } : {}),
      ...(input.oneTimeRebatePercent !== undefined ? { oneTimeRebatePercent: input.oneTimeRebatePercent.toFixed(2) } : {}),
      ...(courseFeeMonthly !== undefined ? { tuitionFee: courseFeeMonthly.toFixed(2) } : {}),
      ...(input.admissionFee !== undefined ? { admissionFee: admission.toFixed(2) } : {}),
      ...(input.securityDeposit !== undefined ? { securityDeposit: deposit.toFixed(2) } : {}),
      ...(input.uniformFee !== undefined ? { uniformFee: uniform.toFixed(2) } : {}),
      ...(hostelFeeMonthly !== undefined ? { hostelFee: hostelFeeMonthly.toFixed(2) } : {}),
      ...(messFeeMonthly !== undefined ? { hostelMessMonthlyFee: messFeeMonthly.toFixed(2) } : {}),
      ...(input.examFee !== undefined ? { examFee: exam.toFixed(2) } : {}),
      ...(input.miscFee !== undefined ? { miscFee: misc.toFixed(2) } : {}),
      ...(input.rebatesConfig !== undefined ? { rebatesConfig: input.rebatesConfig } : {}),
      ...(input.surchargesConfig !== undefined ? { surchargesConfig: input.surchargesConfig } : {}),
      ...(input.componentsConfig !== undefined ? { componentsConfig: input.componentsConfig } : {}),
      updatedAt: new Date(),
    };

    if (input.totalAmount != null) {
      updateData.totalAmount = Number(input.totalAmount).toFixed(2);
    } else if (courseFeeMonthly !== undefined || hostelFeeMonthly !== undefined || messFeeMonthly !== undefined) {
      const cM = courseFeeMonthly ?? 0;
      const hM = hostelFeeMonthly ?? 0;
      const mM = messFeeMonthly ?? 0;
      const sum = cM + hM + mM;
      if (sum > 0) {
        updateData.totalAmount = sum.toFixed(2);
      }
    }

    try {
      const [row] = await db
        .update(nursingFeeStructures)
        .set(updateData)
        .where(eq(nursingFeeStructures.id, id))
        .returning()
        .execute();

      if (!row) return c.json({ error: "Fee structure not found" }, 404);

      const mCourse = Number(row.tuitionFee || 0);
      const mHostel = Number(row.hostelFee || 0);
      const mMess = Number(row.hostelMessMonthlyFee || 0);
      const mSum = mCourse + mHostel + mMess;

      return c.json({
        ...row,
        monthlyCourseFee: mCourse,
        monthlyHostelFee: mHostel,
        monthlyMessFee: mMess,
        monthlyTotal: mSum > 0 ? mSum : Number(row.totalAmount || 0),
      });
    } catch (err: any) {
      if (err.code === "23505" || err.message?.includes("unique") || err.message?.includes("duplicate")) {
        return c.json(
          { error: `A fee structure for this course program, academic batch, and quota category already exists.` },
          400
        );
      }
      return c.json({ error: err.message || "Failed to update fee structure" }, 500);
    }
  })

  .delete("/nursing/fees/structures/:id", async (c) => {
    const id = Number(c.req.param("id"));
    if (!id || isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

    const [deleted] = await db
      .delete(nursingFeeStructures)
      .where(eq(nursingFeeStructures.id, id))
      .returning()
      .execute();

    if (!deleted) return c.json({ error: "Fee structure not found" }, 404);
    return c.json({ success: true, id });
  })

  .get("/nursing/students/:id/advance-balance", async (c) => {
    const studentId = Number(c.req.param("id"));
    if (!studentId || isNaN(studentId)) return c.json({ hasAdvance: false, advanceAmount: 0 });

    const [student] = await db
      .select({
        id: nursingStudents.id,
        applicantId: nursingStudents.applicantId,
        seatBookingAmount: nursingApplicants.seatBookingAmount,
        seatBookingStatus: nursingApplicants.seatBookingStatus,
        seatBookingReceiptNo: nursingApplicants.seatBookingReceiptNo,
        seatBookingDate: nursingApplicants.seatBookingDate,
        seatBookingPaymentMode: nursingApplicants.seatBookingPaymentMode,
      })
      .from(nursingStudents)
      .leftJoin(nursingApplicants, eq(nursingStudents.applicantId, nursingApplicants.id))
      .where(eq(nursingStudents.id, studentId))
      .execute();

    if (!student) {
      return c.json({ hasAdvance: false, advanceAmount: 0 }, 404);
    }

    const advanceAmt = toNum(student.seatBookingAmount);
    const isUnadjusted = student.seatBookingStatus === "unadjusted" && advanceAmt > 0;

    return c.json({
      hasAdvance: isUnadjusted,
      advanceAmount: isUnadjusted ? advanceAmt : 0,
      seatBookingStatus: student.seatBookingStatus || "none",
      receiptNumber: student.seatBookingReceiptNo || null,
      paymentDate: student.seatBookingDate || null,
      paymentMode: student.seatBookingPaymentMode || null,
      applicantId: student.applicantId || null,
    });
  })

  .get("/nursing/fees/transactions", async (c) => {
    const studentId = c.req.query("studentId");
    const batchId = c.req.query("batchId");
    const paymentMode = c.req.query("paymentMode");
    const search = c.req.query("search")?.trim().toLowerCase() || "";
    const startDate = c.req.query("startDate");
    const endDate = c.req.query("endDate");
    const pageParam = c.req.query("page");
    const pageSizeParam = c.req.query("pageSize");

    const page = Math.max(1, Number(pageParam) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(pageSizeParam) || 10));

    const rows = await db
      .select({
        id: nursingFeeTransactions.id,
        studentId: nursingFeeTransactions.studentId,
        applicantId: nursingFeeTransactions.applicantId,
        studentName: sql<string>`COALESCE(${nursingStudents.name}, ${nursingApplicants.name})`,
        enrollmentNo: sql<string>`COALESCE(${nursingStudents.enrollmentNo}, ${nursingApplicants.applicationNo})`,
        batchId: sql<number>`COALESCE(${nursingStudents.batchId}, ${nursingApplicants.batchId})`,
        invoiceNo: nursingFeeTransactions.invoiceNo,
        receiptNumber: nursingFeeTransactions.receiptNumber,
        feeType: nursingFeeTransactions.feeType,
        paymentFrequency: nursingFeeTransactions.paymentFrequency,
        amount: nursingFeeTransactions.amount,
        paymentMode: nursingFeeTransactions.paymentMode,
        paymentDate: nursingFeeTransactions.paymentDate,
        status: nursingFeeTransactions.status,
        remarks: nursingFeeTransactions.remarks,
        createdAt: nursingFeeTransactions.createdAt,
      })
      .from(nursingFeeTransactions)
      .leftJoin(nursingStudents, eq(nursingFeeTransactions.studentId, nursingStudents.id))
      .leftJoin(nursingApplicants, eq(nursingFeeTransactions.applicantId, nursingApplicants.id))
      .orderBy(desc(nursingFeeTransactions.id))
      .execute();

    // High-level aggregate metrics across all transactions in system
    const totalTransactions = rows.length;
    const totalCollectedAmount = rows.reduce((sum, tx) => sum + toNum(tx.amount), 0);

    let filtered = rows;
    if (studentId && !isNaN(Number(studentId))) {
      filtered = filtered.filter(r => r.studentId === Number(studentId));
    }
    if (batchId && batchId !== "0" && batchId !== "all") {
      filtered = filtered.filter(r => r.batchId === Number(batchId));
    }
    if (paymentMode && paymentMode !== "all") {
      filtered = filtered.filter(r => (r.paymentMode || "").toLowerCase() === paymentMode.toLowerCase());
    }
    if (startDate) {
      filtered = filtered.filter(r => (r.paymentDate || "") >= startDate);
    }
    if (endDate) {
      filtered = filtered.filter(r => (r.paymentDate || "") <= endDate);
    }
    if (search) {
      filtered = filtered.filter(r => {
        const studentName = (r.studentName || "").toLowerCase();
        const enrollmentNo = (r.enrollmentNo || "").toLowerCase();
        const receiptNo = (r.receiptNumber || "").toLowerCase();
        const invoiceNo = (r.invoiceNo || "").toLowerCase();
        const feeType = (r.feeType || "").toLowerCase();
        let remarksStr = "";
        if (typeof r.remarks === "string") {
          remarksStr = r.remarks.toLowerCase();
        } else if (r.remarks) {
          remarksStr = JSON.stringify(r.remarks).toLowerCase();
        }
        return (
          studentName.includes(search) ||
          enrollmentNo.includes(search) ||
          receiptNo.includes(search) ||
          invoiceNo.includes(search) ||
          feeType.includes(search) ||
          remarksStr.includes(search)
        );
      });
    }

    const sortBy = c.req.query("sortBy");
    const direction = c.req.query("sortDirection") === "desc" ? -1 : 1;
    const sortValues = {
      studentName: (tx: typeof rows[number]) => tx.studentName || "",
      enrollmentNo: (tx: typeof rows[number]) => tx.enrollmentNo || "",
      period: (tx: typeof rows[number]) => {
        const details = parseRemarks(tx.remarks);
        if (details?.isSeatBookingAdvance || tx.feeType?.toLowerCase().includes("seat booking")) return "Provisional Booking";
        return details?.periodLabel || (details?.academicYear ? `AY ${details.academicYear}${details.billingPeriodValue ? ` • ${details.billingPeriodValue}` : ""}` : "");
      },
      feeType: (tx: typeof rows[number]) => parseRemarks(tx.remarks)?.isSeatBookingAdvance || tx.feeType?.toLowerCase().includes("seat booking") ? "Seat Booking Advance" : tx.feeType || "Course Fee",
      discounts: (tx: typeof rows[number]) => {
        const details = parseRemarks(tx.remarks);
        return toNum(details?.discountAmount) + toNum(details?.advanceAdjustedAmount);
      },
      amount: (tx: typeof rows[number]) => toNum(tx.amount),
      paymentMode: (tx: typeof rows[number]) => tx.paymentMode || "",
      paymentDate: (tx: typeof rows[number]) => tx.paymentDate || "",
    };
    if (sortBy && Object.prototype.hasOwnProperty.call(sortValues, sortBy)) {
      const value = sortValues[sortBy as keyof typeof sortValues];
      filtered = [...filtered].sort((a, b) => {
        const left = value(a);
        const right = value(b);
        const comparison = typeof left === "number" && typeof right === "number"
          ? left - right
          : String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: "base" });
        return direction * comparison || b.id - a.id;
      });
    }

    const filteredCollectedAmount = filtered.reduce((sum, tx) => sum + toNum(tx.amount), 0);
    const totalRecords = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * pageSize;
    const paginatedRows = filtered.slice(offset, offset + pageSize);

    return c.json({
      transactions: paginatedRows,
      pagination: {
        page: safePage,
        pageSize,
        totalRecords,
        totalPages,
      },
      metrics: {
        totalTransactions,
        totalCollectedAmount,
        filteredCollectedAmount,
      },
    });
  })

  .get("/nursing/fees/student-frequencies", async (c) => {
    const studentId = c.req.query("studentId");
    const academicYear = c.req.query("academicYear") || getAcademicYear();
    if (!studentId || isNaN(Number(studentId))) return c.json([]);

    const rows = await db
      .select()
      .from(nursingStudentFeeFrequencies)
      .where(
        and(
          eq(nursingStudentFeeFrequencies.studentId, Number(studentId)),
          eq(nursingStudentFeeFrequencies.academicYear, academicYear)
        )
      )
      .execute();

    const sanitizedRows = rows.map((r) => {
      const count = Number(r.installmentCount || (r.frequencyKey === "monthly" ? 12 : r.frequencyKey === "quarterly" ? 4 : r.frequencyKey === "semester" ? 2 : 1));
      const baseAmt = toNum(r.baseAmount);
      const instAmt = toNum(r.installmentAmount);
      let safeInst = instAmt;
      if (count > 1 && baseAmt > 0 && instAmt > (baseAmt / count) * 1.5) {
        safeInst = Math.round((baseAmt / count) * 100) / 100;
      }
      return {
        ...r,
        installmentAmount: safeInst.toFixed(2),
        frequencyLabel: r.frequencyLabel ? r.frequencyLabel.replace(/\s*\(×\d+\)/, "") : r.frequencyLabel,
      };
    });

    return c.json(sanitizedRows);
  })

  .post("/nursing/fees/transactions", async (c) => {
    const input = await jsonBody(
      c,
      z.object({
        studentId: z.number().int().positive(),
        feeStructureId: z.number().int().positive().optional().nullable(),
        feeType: z.string().optional().nullable(),
        paymentFrequency: z.string().optional().nullable(),
        amount: z.number().int("Payment amount must be a whole-rupee amount").min(0, "Payment amount cannot be negative"),
        paymentMode: z.enum(["cash", "bank_transfer", "upi", "upi_bank_transfer_dr_je", "card", "cheque"]).default("cash"),
        paymentDate: z.string().default(() => new Date().toISOString().split("T")[0]),
        remarks: z.string().optional().nullable(),
      })
    );

    // 1. Validate student exists and is active
    const [student] = await db
      .select()
      .from(nursingStudents)
      .where(eq(nursingStudents.id, input.studentId))
      .execute();

    if (!student) {
      return c.json({ error: "Student not found" }, 404);
    }

    if (student.status !== "active") {
      return c.json(
        { error: `Cannot record fee payment for a student with status '${student.status}'. Student must be active.` },
        400
      );
    }

    // 2. Validate payment date is reasonable (not > 7 days in future)
    const paymentDateObj = new Date(input.paymentDate + "T00:00:00");
    if (isNaN(paymentDateObj.getTime())) {
      return c.json({ error: "Invalid payment date format" }, 400);
    }
    const maxFutureDate = new Date();
    maxFutureDate.setDate(maxFutureDate.getDate() + 7);
    if (paymentDateObj.getTime() > maxFutureDate.getTime()) {
      return c.json({ error: "Payment date cannot be more than 7 days in the future." }, 400);
    }

    // 3. Parse remarks and validate discounts/advance adjustments/gross subtotals
    let parsedRemarks: any = null;
    let normalizedRemarks = input.remarks;
    let resolvedCoveredMonths: string[] = [];
    let resolvedScheduleRows: ScheduleRange[] = [];
    if (input.remarks) {
      try {
        parsedRemarks = JSON.parse(input.remarks);
      } catch (e) {
        parsedRemarks = null;
      }
    }

    let advanceAdjustedAmount = 0;
    if (parsedRemarks && typeof parsedRemarks === "object") {
      const gross = Number(parsedRemarks.grossSubtotal || 0);
      const discount = Number(parsedRemarks.discountAmount || 0);
      const discountReason = (parsedRemarks.discountReason || "").trim();
      const surcharge = Number(parsedRemarks.surchargeAmount || 0);
      const surchargeReason = (parsedRemarks.surchargeReason || "").trim();
      advanceAdjustedAmount = Number(parsedRemarks.advanceAdjustedAmount || 0);

      if (discount > 0) {
        if (!discountReason) {
          return c.json({ error: "A valid reason is required whenever a discount or fee concession is applied." }, 400);
        }
        if (gross > 0 && discount > gross) {
          return c.json(
            { error: `Discount amount (₹${discount.toLocaleString()}) cannot exceed the gross fee subtotal (₹${gross.toLocaleString()}).` },
            400
          );
        }
      }

      if (surcharge > 0) {
        if (!surchargeReason) {
          return c.json({ error: "A valid reason is required whenever a fee surcharge is applied." }, 400);
        }
      }

      if (advanceAdjustedAmount > 0) {
        const remainingPayableBeforeAdvance = Math.max(0, gross - discount + surcharge);
        if (gross > 0 && advanceAdjustedAmount > remainingPayableBeforeAdvance) {
          return c.json(
            { error: `Advance adjusted amount (₹${advanceAdjustedAmount.toLocaleString()}) cannot exceed remaining fee subtotal (₹${remainingPayableBeforeAdvance.toLocaleString()}).` },
            400
          );
        }
      }

      if (gross > 0) {
        const expectedNet = Math.max(0, gross - discount + surcharge - advanceAdjustedAmount);
        if (Math.abs(expectedNet - input.amount) > 1) {
          return c.json(
            { error: `Payment amount (₹${input.amount.toLocaleString()}) does not match gross subtotal (₹${gross.toLocaleString()}) minus discount (₹${discount.toLocaleString()}) plus surcharge (₹${surcharge.toLocaleString()}) minus advance adjustment (₹${advanceAdjustedAmount.toLocaleString()}). Expected ₹${expectedNet.toLocaleString()}.` },
            400
          );
        }
      }

      // Allow both single-component and multi-item receipt submissions
      const submittedItems = Array.isArray(parsedRemarks.items)
        ? parsedRemarks.items
        : (Array.isArray(parsedRemarks.breakdown) ? parsedRemarks.breakdown : []);
      // 3.6 Optional period mapping if academic schedule exists
      const targetAy = parsedRemarks.academicYear;
      const targetPeriods: string[] = Array.isArray(parsedRemarks.selectedPeriods)
        ? parsedRemarks.selectedPeriods
        : (parsedRemarks.billingPeriodValue ? [parsedRemarks.billingPeriodValue] : []);
      const targetScheduleRows = targetAy
        ? await db
            .select({
              id: nursingAcademicSchedules.id,
              semester: nursingAcademicSchedules.semester,
              startDate: nursingAcademicSchedules.startDate,
              endDate: nursingAcademicSchedules.endDate,
            })
            .from(nursingAcademicSchedules)
            .where(
              and(
                eq(nursingAcademicSchedules.batchId, student.batchId),
                eq(nursingAcademicSchedules.academicYear, String(targetAy))
              )
            )
            .execute()
        : [];
      resolvedScheduleRows = targetScheduleRows;
      const targetCoveredMonths = targetScheduleRows.length > 0 && targetPeriods.length > 0
        ? expandBillingPeriodsToMonths(
            String(targetAy || ""),
            String(parsedRemarks.billingPeriodType || ""),
            targetPeriods,
            targetScheduleRows
          )
        : [];
      resolvedCoveredMonths = targetCoveredMonths;

      const targetItems = Array.isArray(parsedRemarks.items) ? parsedRemarks.items : (Array.isArray(parsedRemarks.breakdown) ? parsedRemarks.breakdown : []);

      // Helper to identify canonical fee categories for duplicate verification:
      const getFeeCategories = (itemOrFeeType: any): string[] => {
        const cat = typeof itemOrFeeType === "string"
          ? itemOrFeeType
          : (itemOrFeeType?.category || itemOrFeeType?.name || "");
        const s = cat.trim().toLowerCase();
        if (s.includes("hostel & mess") || (s.includes("hostel") && s.includes("mess"))) {
          return ["hostel", "mess"];
        }
        if (s.includes("mess")) return ["mess"];
        if (s.includes("hostel")) return ["hostel"];
        if (s.includes("course") || s.includes("tuition") || s.includes("academic") || s.includes("admission")) return ["academic"];
        return [s || "academic"];
      };

      // Helper to extract canonical YYYY-MM months for an item:
      const getItemMonthsList = (item: any, academicYear: string, schedules: ScheduleRange[]): string[] => {
        const monthNames = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
        const result: string[] = [];

        const rawMonths: string[] = Array.isArray(item?.selectedMonths) && item.selectedMonths.length > 0
          ? item.selectedMonths
          : (Array.isArray(item?.coveredMonths) && item.coveredMonths.length > 0
            ? item.coveredMonths
            : (item?.periodLabel ? [item.periodLabel] : []));

        for (const p of rawMonths) {
          const trimmed = String(p).trim();
          const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})$/);
          if (isoMatch) {
            result.push(`${isoMatch[1]}-${String(Number(isoMatch[2])).padStart(2, "0")}`);
            continue;
          }
          const match = trimmed.match(/^([A-Za-z]+)\s+(\d{4})$/);
          if (match) {
            const mIdx = monthNames.indexOf(match[1].toLowerCase());
            if (mIdx !== -1) {
              result.push(`${match[2]}-${String(mIdx + 1).padStart(2, "0")}`);
              continue;
            }
          }
        }

        if (result.length === 0 && schedules.length > 0 && rawMonths.length > 0) {
          return expandBillingPeriodsToMonths(academicYear, "month", rawMonths, schedules);
        }
        return [...new Set(result)].sort();
      };

      if (targetAy) {
        const studentPastTxs = await db
          .select({
            id: nursingFeeTransactions.id,
            receiptNumber: nursingFeeTransactions.receiptNumber,
            feeType: nursingFeeTransactions.feeType,
            status: nursingFeeTransactions.status,
            remarks: nursingFeeTransactions.remarks,
          })
          .from(nursingFeeTransactions)
          .where(
            and(
              eq(nursingFeeTransactions.studentId, input.studentId),
              ne(nursingFeeTransactions.status, "refunded")
            )
          )
          .execute();

        // 1. Prepare target items with their categories and normalized months
        const normalizedTargetItems = targetItems.length > 0
          ? targetItems.map((ti: any) => ({
              categoryName: ti.category || ti.name || input.feeType || "Fee",
              categories: getFeeCategories(ti),
              months: getItemMonthsList(ti, String(targetAy), targetScheduleRows),
              periods: Array.isArray(ti.selectedMonths) ? ti.selectedMonths : (ti.periodLabel ? [ti.periodLabel] : targetPeriods),
            }))
          : [{
              categoryName: input.feeType || "Course Fee",
              categories: getFeeCategories(input.feeType),
              months: targetCoveredMonths.length > 0 ? targetCoveredMonths : getItemMonthsList(parsedRemarks, String(targetAy), targetScheduleRows),
              periods: targetPeriods,
            }];

        // 2. Check each past transaction strictly per fee category
        for (const pastTx of studentPastTxs) {
          const pastRemarks = parseRemarks(pastTx.remarks);
          if (!pastRemarks) continue;
          if (pastRemarks.academicYear && String(pastRemarks.academicYear) !== String(targetAy)) continue;

          const pastItems = Array.isArray(pastRemarks.items)
            ? pastRemarks.items
            : (Array.isArray(pastRemarks.breakdown) ? pastRemarks.breakdown : []);

          const normalizedPastItems = pastItems.length > 0
            ? pastItems.map((pi: any) => ({
                categoryName: pi.category || pi.name || pastTx.feeType || "Fee",
                categories: getFeeCategories(pi),
                months: getItemMonthsList(pi, String(pastRemarks.academicYear || targetAy), targetScheduleRows),
                periods: Array.isArray(pi.selectedMonths) ? pi.selectedMonths : (pi.periodLabel ? [pi.periodLabel] : []),
              }))
            : [{
                categoryName: pastTx.feeType || "Fee",
                categories: getFeeCategories(pastTx.feeType),
                months: Array.isArray(pastRemarks.coveredMonths) && pastRemarks.coveredMonths.length > 0
                  ? pastRemarks.coveredMonths.map((m: unknown) => String(m))
                  : getItemMonthsList(pastRemarks, String(pastRemarks.academicYear || targetAy), targetScheduleRows),
                periods: Array.isArray(pastRemarks.selectedPeriods)
                  ? pastRemarks.selectedPeriods
                  : (pastRemarks.billingPeriodValue ? [pastRemarks.billingPeriodValue] : []),
              }];

          for (const targetItem of normalizedTargetItems) {
            for (const pastItem of normalizedPastItems) {
              // A duplicate can ONLY occur if they share the exact same fee category (e.g. Mess vs Mess, Course vs Course)
              const sharesCategory = targetItem.categories.some((tc) => pastItem.categories.includes(tc));
              if (!sharesCategory) {
                continue;
              }

              // Check month collisions
              const overlappingMonths = targetItem.months.filter((m) => pastItem.months.includes(m));
              if (overlappingMonths.length > 0) {
                return c.json(
                  {
                    error: `Duplicate payment error: ${targetItem.categoryName} for ${overlappingMonths.join(", ")} is already covered by receipt ${pastTx.receiptNumber}.`,
                  },
                  400
                );
              }

              // Check broad billing period collisions (e.g. "Semester 1", "Full Academic Year") only when months are not specified
              if (targetItem.months.length === 0 && pastItem.months.length === 0) {
                const pastPeriods = pastItem.periods.map((p: any) => String(p).trim().toLowerCase());
                const pastBpVal = String(pastRemarks.billingPeriodValue || "").trim().toLowerCase();
                const pastCoversAll = pastBpVal.startsWith("all 12") || pastBpVal.startsWith("full academic") || pastBpVal.startsWith("all quarters") || pastBpVal.startsWith("all semesters");

                for (const reqPeriod of targetItem.periods) {
                  const reqClean = String(reqPeriod).replace(/\s*\(\d+[^)]*\)/g, "").toLowerCase().trim();
                  if (pastCoversAll || pastPeriods.includes(reqClean)) {
                    return c.json(
                      {
                        error: `Duplicate payment error: '${reqPeriod}' for ${targetItem.categoryName} has already been paid for AY ${targetAy} in receipt ${pastTx.receiptNumber}.`,
                      },
                      400
                    );
                  }
                }
              }
            }
          }
        }
      }

      // 3.7 Validate duplicate one-time fee payments for the student across all time
      const submissionItems = Array.isArray(parsedRemarks.items)
        ? parsedRemarks.items
        : Array.isArray(parsedRemarks.breakdown)
          ? parsedRemarks.breakdown
          : [];

      const oneTimeItemsInSubmission = submissionItems.filter((i: any) => {
        const freq = (i.frequencyKey || i.selectedFrequencyKey || i.frequencyLabel || i.frequency || "").toLowerCase();
        const name = (i.name || "").toLowerCase();
        return freq.includes("one_time") || freq.includes("one-time") || name.includes("security deposit");
      });

      if (oneTimeItemsInSubmission.length > 0 || (input.feeType || "").toLowerCase().includes("security deposit")) {
        const studentPastTxs = await db
          .select({
            id: nursingFeeTransactions.id,
            receiptNumber: nursingFeeTransactions.receiptNumber,
            feeType: nursingFeeTransactions.feeType,
            paymentFrequency: nursingFeeTransactions.paymentFrequency,
            status: nursingFeeTransactions.status,
            remarks: nursingFeeTransactions.remarks,
            paymentDate: nursingFeeTransactions.paymentDate,
          })
          .from(nursingFeeTransactions)
          .where(
            and(
              eq(nursingFeeTransactions.studentId, input.studentId),
              ne(nursingFeeTransactions.status, "refunded")
            )
          )
          .execute();

        for (const targetItem of oneTimeItemsInSubmission) {
          const targetName = (targetItem.name || "").trim().toLowerCase();
          for (const pastTx of studentPastTxs) {
            const pastRemarks = parseRemarks(pastTx.remarks);
            const pastItems = Array.isArray(pastRemarks?.items)
              ? pastRemarks.items
              : Array.isArray(pastRemarks?.breakdown)
                ? pastRemarks.breakdown
                : [];

            let matchingPastItem: any = null;
            if (pastItems.length > 0) {
              matchingPastItem = pastItems.find((pi: any) => {
                const piName = (pi.name || "").trim().toLowerCase();
                const piFreq = (pi.frequencyKey || pi.selectedFrequencyKey || pi.frequencyLabel || pi.frequency || "").toLowerCase();
                const isOneTime = piFreq.includes("one_time") || piFreq.includes("one-time") || piName.includes("security deposit");
                return isOneTime && (piName === targetName || (targetName.includes("security deposit") && piName.includes("security deposit")));
              });
            } else if (pastTx.feeType) {
              const pastFeeType = pastTx.feeType.toLowerCase();
              if (
                pastFeeType.includes(targetName) ||
                (targetName.includes("security deposit") && pastFeeType.includes("security deposit")) ||
                (pastTx.paymentFrequency === "one_time" && pastFeeType.includes(targetName))
              ) {
                matchingPastItem = { name: pastTx.feeType };
              }
            }

            if (matchingPastItem) {
              return c.json(
                {
                  error: `One-time fee '${targetItem.name}' has already been paid for this student in Receipt #${pastTx.receiptNumber} (${pastTx.paymentDate}). Duplicate payment of one-time fees is not allowed.`
                },
                400
              );
            }
          }
        }
      }
    }

    if (parsedRemarks && typeof parsedRemarks === "object") {
      const periods: string[] = Array.isArray(parsedRemarks.selectedPeriods)
        ? parsedRemarks.selectedPeriods
        : (Array.isArray(parsedRemarks.selectedMonths) ? parsedRemarks.selectedMonths : (parsedRemarks.billingPeriodValue ? [parsedRemarks.billingPeriodValue] : []));
      let coveredMonths = resolvedCoveredMonths.length > 0
        ? resolvedCoveredMonths
        : expandBillingPeriodsToMonths(
            String(parsedRemarks.academicYear || getAcademicYear(input.paymentDate)),
            String(parsedRemarks.billingPeriodType || ""),
            periods,
            resolvedScheduleRows
          );

      // Fallback: If expandBillingPeriodsToMonths returned empty, convert any month strings directly to YYYY-MM
      if (coveredMonths.length === 0) {
        const rawMonths = Array.isArray(parsedRemarks.selectedMonths) && parsedRemarks.selectedMonths.length > 0
          ? parsedRemarks.selectedMonths
          : periods;
        const monthNames = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
        for (const p of rawMonths) {
          const match = String(p).trim().match(/^([A-Za-z]+)\s+(\d{4})$/);
          if (match) {
            const mIdx = monthNames.indexOf(match[1].toLowerCase());
            if (mIdx !== -1) {
              coveredMonths.push(`${match[2]}-${String(mIdx + 1).padStart(2, "0")}`);
            }
          }
        }
        coveredMonths = [...new Set(coveredMonths)].sort();
      }

      parsedRemarks.coveredMonths = coveredMonths;
      parsedRemarks.selectedMonths = Array.isArray(parsedRemarks.selectedMonths) ? parsedRemarks.selectedMonths : periods;
      parsedRemarks.selectedPeriods = periods;
      parsedRemarks.scheduleSource = resolvedScheduleRows.length > 0 ? "academic_schedule_master" : "user_selected_period";
      parsedRemarks.scheduleIds = resolvedScheduleRows
        .map((schedule) => schedule.id)
        .filter((id): id is number => typeof id === "number");

      // Build explicit periodDetails object
      const periodDetails = {
        academicYear: String(parsedRemarks.academicYear || getAcademicYear(input.paymentDate)),
        feeType: input.feeType || parsedRemarks.category || "Course Fee",
        paymentFrequency: (parsedRemarks.selectedMonths?.length > 0) ? "monthly" : (input.paymentFrequency ?? "yearly"),
        periodType: (parsedRemarks.selectedMonths?.length > 0 || parsedRemarks.billingPeriodType === "month") ? "month" : (parsedRemarks.billingPeriodType || "academic_year"),
        selectedMonths: parsedRemarks.selectedMonths,
        coveredMonths: coveredMonths,
        billingPeriodValue: parsedRemarks.billingPeriodValue || (Array.isArray(parsedRemarks.selectedMonths) ? parsedRemarks.selectedMonths.join(", ") : ""),
        monthCount: Array.isArray(parsedRemarks.selectedMonths) ? parsedRemarks.selectedMonths.length : coveredMonths.length,
        semester: parsedRemarks.selectedSemester || null,
        periodSummary: Array.isArray(parsedRemarks.selectedMonths) && parsedRemarks.selectedMonths.length > 0
          ? `${parsedRemarks.selectedMonths.join(", ")} (${parsedRemarks.selectedMonths.length} Months)`
          : (parsedRemarks.billingPeriodValue || null),
      };
      parsedRemarks.periodDetails = periodDetails;

      if (Array.isArray(parsedRemarks.items)) {
        const monthNames = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
        parsedRemarks.items = parsedRemarks.items.map((item: any) => {
          let itemCoveredMonths: string[] = [];
          if (Array.isArray(item.selectedMonths) && item.selectedMonths.length > 0) {
            for (const p of item.selectedMonths) {
              const match = String(p).trim().match(/^([A-Za-z]+)\s+(\d{4})$/);
              if (match) {
                const mIdx = monthNames.indexOf(match[1].toLowerCase());
                if (mIdx !== -1) {
                  itemCoveredMonths.push(`${match[2]}-${String(mIdx + 1).padStart(2, "0")}`);
                }
              }
            }
          }
          if (itemCoveredMonths.length === 0) {
            itemCoveredMonths = coveredMonths;
          }
          itemCoveredMonths = [...new Set(itemCoveredMonths)].sort();

          return {
            ...item,
            coveredMonths: itemCoveredMonths,
            monthlyAllocations: splitAmountAcrossMonths(toNum(item.amount), itemCoveredMonths),
          };
        });

        const allItemsCovered = Array.from(
          new Set([
            ...coveredMonths,
            ...parsedRemarks.items.flatMap((i: any) => Array.isArray(i.coveredMonths) ? i.coveredMonths : []),
          ])
        ).sort();
        parsedRemarks.coveredMonths = allItemsCovered;
        if (parsedRemarks.periodDetails) {
          parsedRemarks.periodDetails.coveredMonths = allItemsCovered;
        }
      }
      normalizedRemarks = JSON.stringify(parsedRemarks);
    }

    // 4. Duplicate payment prevention (idempotency check within last 2 minutes)
    const duplicateCutoff = new Date(Date.now() - 2 * 60 * 1000);
    const recentDuplicates = await db
      .select({ id: nursingFeeTransactions.id, receiptNumber: nursingFeeTransactions.receiptNumber })
      .from(nursingFeeTransactions)
      .where(
        and(
          eq(nursingFeeTransactions.studentId, input.studentId),
          eq(nursingFeeTransactions.feeType, input.feeType ?? "Course Fee"),
          ...(input.feeStructureId ? [eq(nursingFeeTransactions.feeStructureId, input.feeStructureId)] : []),
          eq(nursingFeeTransactions.amount, String(input.amount)),
          gte(nursingFeeTransactions.createdAt, duplicateCutoff),
        )
      )
      .execute();

    if (recentDuplicates.length > 0) {
      return c.json(
        {
          error: `Duplicate payment detected. An identical payment of ₹${input.amount.toLocaleString()} was already recorded moments ago (Receipt: ${recentDuplicates[0].receiptNumber}).`
        },
        400
      );
    }

    const currentYear = new Date().getFullYear();
    const invoiceNo = code(`INV-${currentYear}`);
    const receiptNumber = code(`RCP-${currentYear}`);
    const session = c.get("session");

    const creationResult = await db.transaction(async (dbTx) => {
      if (advanceAdjustedAmount > 0) {
        if (!student.applicantId) {
          return { error: "This student has no booking advance available for adjustment." } as const;
        }

        const [priorAdjustment] = await dbTx
          .select({
            id: nursingFeeTransactions.id,
            receiptNumber: nursingFeeTransactions.receiptNumber,
          })
          .from(nursingFeeTransactions)
          .where(
            and(
              eq(nursingFeeTransactions.applicantId, student.applicantId),
              ne(nursingFeeTransactions.status, "refunded"),
              sql`COALESCE(NULLIF(${nursingFeeTransactions.remarks}->>'advanceAdjustedAmount', '')::numeric, 0) > 0`
            )
          )
          .limit(1)
          .execute();
        if (priorAdjustment) {
          return {
            error: `The booking advance was already adjusted in receipt ${priorAdjustment.receiptNumber}. It cannot be adjusted again.`,
          } as const;
        }

        const [adjustedApplicant] = await dbTx
          .update(nursingApplicants)
          .set({
            seatBookingStatus: "adjusted",
            notes: sql`CONCAT(COALESCE(${nursingApplicants.notes}, ''), ' | Seat booking advance of ₹' || ${advanceAdjustedAmount} || ' adjusted against Fee Receipt ' || ${receiptNumber})`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(nursingApplicants.id, student.applicantId),
              eq(nursingApplicants.seatBookingStatus, "unadjusted"),
              gte(nursingApplicants.seatBookingAmount, String(advanceAdjustedAmount))
            )
          )
          .returning({ id: nursingApplicants.id })
          .execute();
        if (!adjustedApplicant) {
          return { error: "The booking advance is no longer available or has already been adjusted." } as const;
        }
      }

      const derivedFeeType =
        input.feeType ||
        (Array.isArray(parsedRemarks?.items) && parsedRemarks.items.length > 0
          ? parsedRemarks.items.map((it: any) => it.category || it.name || it.description).filter(Boolean).slice(0, 3).join(", ")
          : "Course Fee");

      const [createdTransaction] = await dbTx
        .insert(nursingFeeTransactions)
        .values({
          studentId: input.studentId,
          applicantId: student.applicantId ?? null,
          feeStructureId: input.feeStructureId ?? null,
          feeType: derivedFeeType,
          paymentFrequency: (Array.isArray(parsedRemarks?.selectedMonths) && parsedRemarks.selectedMonths.length > 0)
            ? "monthly"
            : (input.paymentFrequency ?? "yearly"),
          invoiceNo,
          receiptNumber,
          amount: String(input.amount),
          paymentMode: input.paymentMode,
          paymentDate: input.paymentDate,
          status: "paid",
          remarks: normalizedRemarks ?? null,
          collectedBy: session?.user?.id,
        })
        .returning()
        .execute();

      return { transaction: createdTransaction } as const;
    });

    if ("error" in creationResult) {
      return c.json({ error: creationResult.error }, 409);
    }
    const tx = creationResult.transaction;

    // Auto-sync ACON Cash Receipt to Daily Closing if payment mode is cash
    if (input.paymentMode.toLowerCase() === "cash") {
      await syncAconCashReceiptToDailyClosing(input.paymentDate);
    }

    // Lock student payment frequencies for each component in this academic year
    let academicYear = getAcademicYear(input.paymentDate);
    if (input.remarks) {
      try {
        const parsed = JSON.parse(input.remarks);
        if (parsed?.academicYear) {
          academicYear = String(parsed.academicYear).trim();
        }
        const items = Array.isArray(parsed) ? parsed : parsed?.items || [];
        for (const item of items) {
          if (item && item.name) {
            const compName = String(item.name).trim();
            const freqKey = String(item.frequencyKey || (typeof item.frequency === "string" ? item.frequency.toLowerCase().replace(/[^a-z0-9_]/g, "_") : "annually"));
            const freqLabel = String(item.frequencyLabel || (typeof item.frequency === "string" ? item.frequency.replace(/\s*\(×\d+\)/, "") : "Annual"));
            const instCount = Number(item.installmentCount || (freqKey === "monthly" ? 12 : freqKey === "quarterly" ? 4 : freqKey === "semester" ? 2 : 1));
            const baseAmt = toNum(item.baseAmount || 0);
            const mult = toNum(item.multiplier || item.quantity || 1) || 1;
            const rawInstAmt = toNum(item.unitAmount || (item.amount && mult > 0 ? item.amount / mult : item.amount) || 0);
            const instAmt = (instCount > 1 && baseAmt > 0 && rawInstAmt > (baseAmt / instCount) * 1.5)
              ? Math.round((baseAmt / instCount) * 100) / 100
              : rawInstAmt;

            const existingLock = await db
              .select()
              .from(nursingStudentFeeFrequencies)
              .where(
                and(
                  eq(nursingStudentFeeFrequencies.studentId, input.studentId),
                  eq(nursingStudentFeeFrequencies.academicYear, academicYear),
                  eq(nursingStudentFeeFrequencies.componentName, compName)
                )
              )
              .execute();

            if (existingLock.length === 0) {
              await db
                .insert(nursingStudentFeeFrequencies)
                .values({
                  studentId: input.studentId,
                  academicYear,
                  componentId: item.componentId ? String(item.componentId) : null,
                  componentName: compName,
                  frequencyKey: freqKey,
                  frequencyLabel: freqLabel,
                  installmentCount: instCount,
                  baseAmount: baseAmt.toFixed(2),
                  installmentAmount: instAmt.toFixed(2),
                })
                .execute();
            } else {
              await db
                .update(nursingStudentFeeFrequencies)
                .set({
                  frequencyKey: freqKey,
                  frequencyLabel: freqLabel,
                  installmentCount: instCount,
                  baseAmount: baseAmt > 0 ? baseAmt.toFixed(2) : existingLock[0].baseAmount,
                  installmentAmount: instAmt > 0 ? instAmt.toFixed(2) : existingLock[0].installmentAmount,
                })
                .where(eq(nursingStudentFeeFrequencies.id, existingLock[0].id))
                .execute();
            }
          }
        }
      } catch (e) {
        console.error("Error locking student fee frequencies:", e);
      }
    }

    await db.insert(nursingAuditLogs).values({
      entity: "nursing_fee_transactions",
      entityId: String(tx.id),
      action: "FEE_PAYMENT",
      changedBy: session?.user?.id,
      diff: tx,
    }).execute();

    return c.json(tx, 201);
  })

  .delete("/nursing/fees/transactions/:id", requireAdmin, async (c) => {
    const id = Number(c.req.param("id"));
    if (!Number.isInteger(id) || id <= 0) {
      return c.json({ error: "Invalid fee receipt ID" }, 400);
    }

    const session = c.get("session");
    const deleted = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(nursingFeeTransactions)
        .where(eq(nursingFeeTransactions.id, id))
        .execute();
      if (!existing) return null;

      await tx.delete(nursingFeeTransactions).where(eq(nursingFeeTransactions.id, id)).execute();

      // Frequency selections are persisted after the first payment so that a
      // student's installment schedule cannot silently change mid-year. When
      // the last receipt for a component is deleted, its lock must be removed
      // as well; otherwise the deleted receipt continues to control the UI.
      if (existing.studentId) {
        const deletedDetails = parseRemarks(existing.remarks);
        const deletedAcademicYear = String(deletedDetails?.academicYear || "").trim();
        const deletedItems = Array.isArray(deletedDetails?.items)
          ? deletedDetails.items
          : Array.isArray(deletedDetails?.breakdown)
            ? deletedDetails.breakdown
            : [];

        if (deletedAcademicYear && deletedItems.length > 0) {
          const remainingStudentReceipts = await tx
            .select({ remarks: nursingFeeTransactions.remarks })
            .from(nursingFeeTransactions)
            .where(
              and(
                eq(nursingFeeTransactions.studentId, existing.studentId),
                ne(nursingFeeTransactions.status, "refunded")
              )
            )
            .execute();
          const existingLocks = await tx
            .select()
            .from(nursingStudentFeeFrequencies)
            .where(
              and(
                eq(nursingStudentFeeFrequencies.studentId, existing.studentId),
                eq(nursingStudentFeeFrequencies.academicYear, deletedAcademicYear)
              )
            )
            .execute();
          const normalizeComponentName = (value: unknown) => String(value || "").trim().toLowerCase();

          for (const deletedItem of deletedItems) {
            const componentId = String(deletedItem?.componentId || "").trim();
            const componentName = normalizeComponentName(deletedItem?.name);
            if (!componentId && !componentName) continue;

            const stillUsed = remainingStudentReceipts.some((receipt) => {
              const details = parseRemarks(receipt.remarks);
              if (String(details?.academicYear || "").trim() !== deletedAcademicYear) return false;
              const items = Array.isArray(details?.items)
                ? details.items
                : Array.isArray(details?.breakdown)
                  ? details.breakdown
                  : [];
              return items.some((item: any) => {
                const remainingId = String(item?.componentId || "").trim();
                const remainingName = normalizeComponentName(item?.name);
                return (componentId && remainingId === componentId) || (componentName && remainingName === componentName);
              });
            });

            if (!stillUsed) {
              const matchingLockIds = existingLocks
                .filter((lock) =>
                  (componentId && lock.componentId === componentId) ||
                  (componentName && normalizeComponentName(lock.componentName) === componentName)
                )
                .map((lock) => lock.id);
              for (const lockId of matchingLockIds) {
                await tx
                  .delete(nursingStudentFeeFrequencies)
                  .where(eq(nursingStudentFeeFrequencies.id, lockId))
                  .execute();
              }
            }
          }
        }
      }

      if (existing.applicantId) {
        const remainingReceipts = await tx
          .select()
          .from(nursingFeeTransactions)
          .where(
            and(
              eq(nursingFeeTransactions.applicantId, existing.applicantId),
              ne(nursingFeeTransactions.status, "refunded")
            )
          )
          .orderBy(desc(nursingFeeTransactions.id))
          .execute();

        const remainingAdvances = remainingReceipts.filter((receipt) => {
          const details = parseRemarks(receipt.remarks);
          return details?.isSeatBookingAdvance || receipt.feeType?.toLowerCase().includes("seat booking");
        });
        const remainingAdvanceTotal = remainingAdvances.reduce((sum, receipt) => sum + toNum(receipt.amount), 0);
        const hasRemainingAdjustment = remainingReceipts.some(
          (receipt) => Number(parseRemarks(receipt.remarks)?.advanceAdjustedAmount || 0) > 0
        );
        const latestAdvance = remainingAdvances[0];

        await tx
          .update(nursingApplicants)
          .set({
            seatBookingAmount: String(Math.round(remainingAdvanceTotal)),
            seatBookingStatus: remainingAdvanceTotal <= 0 ? "none" : hasRemainingAdjustment ? "adjusted" : "unadjusted",
            seatBookingReceiptNo: latestAdvance?.receiptNumber ?? null,
            seatBookingDate: latestAdvance?.paymentDate ?? null,
            seatBookingPaymentMode: latestAdvance?.paymentMode ?? null,
            updatedAt: new Date(),
          })
          .where(eq(nursingApplicants.id, existing.applicantId))
          .execute();
      }

      await tx.insert(nursingAuditLogs).values({
        entity: "nursing_fee_transactions",
        entityId: String(id),
        action: "DELETE_FEE_RECEIPT",
        changedBy: session?.user?.id,
        diff: existing,
      }).execute();

      return existing;
    });

    if (!deleted) return c.json({ error: "Fee receipt not found" }, 404);
    if (deleted.paymentMode.toLowerCase() === "cash") {
      await syncAconCashReceiptToDailyClosing(deleted.paymentDate);
    }

    return c.json({ message: `Receipt ${deleted.receiptNumber} deleted successfully` });
  })

  // -------------------------------------------------------------------------
  // General & Miscellaneous Receipts (Prospectus, Books, Uniform, etc.)
  // -------------------------------------------------------------------------
  .get("/nursing/general-receipts", async (c) => {
    const category = c.req.query("category")?.trim();
    const paymentMode = c.req.query("paymentMode")?.trim();
    const recipientType = c.req.query("recipientType")?.trim();
    const search = c.req.query("search")?.trim().toLowerCase() || "";
    const startDate = c.req.query("startDate")?.trim();
    const endDate = c.req.query("endDate")?.trim();
    const pageParam = c.req.query("page");
    const pageSizeParam = c.req.query("pageSize");

    const page = Math.max(1, Number(pageParam) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(pageSizeParam) || 10));

    // Fetch transactions that are general receipts (either RCP-GEN- prefix or marked in remarks)
    const rows = await db
      .select({
        id: nursingFeeTransactions.id,
        studentId: nursingFeeTransactions.studentId,
        studentName: nursingStudents.name,
        enrollmentNo: nursingStudents.enrollmentNo,
        studentCourse: nursingCourses.name,
        invoiceNo: nursingFeeTransactions.invoiceNo,
        receiptNumber: nursingFeeTransactions.receiptNumber,
        feeType: nursingFeeTransactions.feeType,
        paymentFrequency: nursingFeeTransactions.paymentFrequency,
        amount: nursingFeeTransactions.amount,
        paymentMode: nursingFeeTransactions.paymentMode,
        paymentDate: nursingFeeTransactions.paymentDate,
        status: nursingFeeTransactions.status,
        remarks: nursingFeeTransactions.remarks,
        createdAt: nursingFeeTransactions.createdAt,
      })
      .from(nursingFeeTransactions)
      .leftJoin(nursingStudents, eq(nursingFeeTransactions.studentId, nursingStudents.id))
      .leftJoin(nursingBatches, eq(nursingStudents.batchId, nursingBatches.id))
      .leftJoin(nursingCourses, eq(nursingBatches.courseId, nursingCourses.id))
      .orderBy(desc(nursingFeeTransactions.id))
      .execute();

    // Filter strictly to general receipts
    const generalRows = rows.filter((r) => {
      const isGenNum = (r.receiptNumber || "").startsWith("RCP-GEN-");
      let parsedRemarks: any = null;
      if (typeof r.remarks === "object" && r.remarks !== null) {
        parsedRemarks = r.remarks;
      } else if (typeof r.remarks === "string") {
        try { parsedRemarks = JSON.parse(r.remarks); } catch { }
      }
      const isGenMarked = parsedRemarks?.isGeneralReceipt === true;
      return isGenNum || isGenMarked;
    });

    // Compute category breakdown metrics across all general receipts
    const categoryStats: Record<string, { count: number; totalAmount: number }> = {};
    let totalGeneralRevenue = 0;

    generalRows.forEach((r) => {
      const amt = toNum(r.amount);
      totalGeneralRevenue += amt;
      let cat = r.feeType || "Miscellaneous";
      let parsedRemarks: any = null;
      if (typeof r.remarks === "object" && r.remarks !== null) {
        parsedRemarks = r.remarks;
      } else if (typeof r.remarks === "string") {
        try { parsedRemarks = JSON.parse(r.remarks); } catch { }
      }
      if (parsedRemarks?.category) {
        cat = parsedRemarks.category;
      }
      if (!categoryStats[cat]) {
        categoryStats[cat] = { count: 0, totalAmount: 0 };
      }
      categoryStats[cat].count += 1;
      categoryStats[cat].totalAmount += amt;
    });

    // Apply server-side filtering
    let filtered = generalRows;

    // 1. Recipient Type Filter
    if (recipientType && recipientType !== "all") {
      filtered = filtered.filter((r) => {
        let parsedRemarks: any = null;
        if (typeof r.remarks === "object" && r.remarks !== null) {
          parsedRemarks = r.remarks;
        } else if (typeof r.remarks === "string") {
          try { parsedRemarks = JSON.parse(r.remarks); } catch { }
        }
        const isStudent = Boolean(r.studentId || parsedRemarks?.recipientType === "student");
        if (recipientType === "student") return isStudent;
        if (recipientType === "direct") return !isStudent;
        return true;
      });
    }

    // 2. Category Filter
    if (category && category !== "all") {
      const catLower = category.toLowerCase();
      filtered = filtered.filter((r) => {
        let cat = (r.feeType || "").toLowerCase();
        let parsedRemarks: any = null;
        if (typeof r.remarks === "object" && r.remarks !== null) {
          parsedRemarks = r.remarks;
        } else if (typeof r.remarks === "string") {
          try { parsedRemarks = JSON.parse(r.remarks); } catch { }
        }
        if (parsedRemarks?.category) cat = String(parsedRemarks.category).toLowerCase();
        return cat === catLower || cat.includes(catLower) || catLower.includes(cat);
      });
    }

    // 3. Payment Mode Filter
    if (paymentMode && paymentMode !== "all") {
      filtered = filtered.filter((r) => (r.paymentMode || "").toLowerCase() === paymentMode.toLowerCase());
    }

    // 4. Date Range Filters
    if (startDate) {
      filtered = filtered.filter((r) => (r.paymentDate || "") >= startDate);
    }

    if (endDate) {
      filtered = filtered.filter((r) => (r.paymentDate || "") <= endDate);
    }

    // 5. Search Predicate
    if (search) {
      filtered = filtered.filter((r) => {
        let parsedRemarks: any = null;
        if (typeof r.remarks === "object" && r.remarks !== null) {
          parsedRemarks = r.remarks;
        } else if (typeof r.remarks === "string") {
          try { parsedRemarks = JSON.parse(r.remarks); } catch { }
        }

        const studentName = (r.studentName || "").toLowerCase();
        const enrollmentNo = (r.enrollmentNo || "").toLowerCase();
        const courseName = (r.studentCourse || "").toLowerCase();
        const recipientName = (parsedRemarks?.recipientName || "").toLowerCase();
        const recipientPhone = (parsedRemarks?.recipientPhone || "").toLowerCase();
        const recipientEmail = (parsedRemarks?.recipientEmail || "").toLowerCase();
        const receiptNo = (r.receiptNumber || "").toLowerCase();
        const invoiceNo = (r.invoiceNo || "").toLowerCase();
        const feeType = (r.feeType || "").toLowerCase();
        const narration = (parsedRemarks?.narration || "").toLowerCase();
        const categoryVal = (parsedRemarks?.category || "").toLowerCase();
        const notes = (parsedRemarks?.notes || parsedRemarks?.remarks || "").toLowerCase();

        // Search through item descriptions
        const itemMatches = Array.isArray(parsedRemarks?.items)
          ? parsedRemarks.items.some((it: any) =>
            (it?.description || "").toLowerCase().includes(search)
          )
          : false;

        return (
          studentName.includes(search) ||
          enrollmentNo.includes(search) ||
          courseName.includes(search) ||
          recipientName.includes(search) ||
          recipientPhone.includes(search) ||
          recipientEmail.includes(search) ||
          receiptNo.includes(search) ||
          invoiceNo.includes(search) ||
          feeType.includes(search) ||
          narration.includes(search) ||
          categoryVal.includes(search) ||
          notes.includes(search) ||
          itemMatches
        );
      });
    }

    const sortValues = {
      receiptNumber: (row: typeof rows[number]) => row.receiptNumber || "",
      paymentDate: (row: typeof rows[number]) => row.paymentDate || "",
      recipient: (row: typeof rows[number]) => parseRemarks(row.remarks)?.recipientName || row.studentName || "Direct Recipient",
      category: (row: typeof rows[number]) => parseRemarks(row.remarks)?.category || row.feeType || "Miscellaneous",
      narration: (row: typeof rows[number]) => {
        const details = parseRemarks(row.remarks);
        const items = Array.isArray(details?.items) ? details.items : [];
        return [items.map((item: any) => `${item.description} (${item.quantity})`).join(", "), details?.narration || ""].filter(Boolean).join(" ");
      },
      paymentMode: (row: typeof rows[number]) => row.paymentMode || "",
      amount: (row: typeof rows[number]) => toNum(row.amount),
    };
    const sortBy = c.req.query("sortBy");
    const direction = c.req.query("sortDirection") === "desc" ? -1 : 1;
    if (sortBy && Object.prototype.hasOwnProperty.call(sortValues, sortBy)) {
      const value = sortValues[sortBy as keyof typeof sortValues];
      filtered = [...filtered].sort((a, b) => {
        const left = value(a);
        const right = value(b);
        const comparison = typeof left === "number" && typeof right === "number"
          ? left - right
          : String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: "base" });
        return direction * comparison || b.id - a.id;
      });
    }

    const filteredRevenue = filtered.reduce((sum, tx) => sum + toNum(tx.amount), 0);
    const totalRecords = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * pageSize;
    const pagedData = filtered.slice(offset, offset + pageSize);

    return c.json({
      data: pagedData,
      pagination: {
        page: safePage,
        pageSize,
        totalRecords,
        totalPages,
      },
      summary: {
        totalReceipts: generalRows.length,
        totalCollected: totalGeneralRevenue,
        filteredReceipts: totalRecords,
        filteredCollected: filteredRevenue,
        categoryStats,
      },
    });
  })

  .post("/nursing/general-receipts", async (c) => {
    const input = await jsonBody(
      c,
      z.object({
        recipientType: z.enum(["student", "direct"]).default("direct"),
        studentId: z.number().int().positive().optional().nullable(),
        recipientName: z.string().min(1, "Recipient name is required"),
        recipientPhone: z.string().optional().nullable(),
        recipientEmail: z.string().optional().nullable(),
        category: z.string().min(1, "Receipt category is required"),
        narration: z.string().optional().nullable(),
        items: z
          .array(
            z.object({
              description: z.string(),
              quantity: z.number().min(1).default(1),
              unitPrice: z.number().min(0).default(0),
              amount: z.number().int("Item amount must be a whole-rupee amount").min(0),
            })
          )
          .optional()
          .nullable(),
        amount: z.number().int("Payment amount must be a whole-rupee amount").positive("Payment amount must be greater than zero"),
        paymentMode: z.enum(["cash", "bank_transfer", "upi", "upi_bank_transfer_dr_je", "card", "cheque"]).default("cash"),
        paymentDate: z.string().default(() => new Date().toISOString().split("T")[0]),
        academicYear: z.string().optional().nullable(),
        remarks: z.string().optional().nullable(),
      })
    );

    let verifiedStudent: any = null;
    if (input.recipientType === "student" && input.studentId) {
      const [st] = await db
        .select()
        .from(nursingStudents)
        .where(eq(nursingStudents.id, input.studentId))
        .execute();
      if (st) {
        verifiedStudent = st;
      }
    }

    const currentYear = new Date().getFullYear();
    const invoiceNo = code(`INV-GEN-${currentYear}`);
    const receiptNumber = code(`RCP-GEN-${currentYear}`);
    const session = c.get("session");

    const fullRemarksObject = {
      isGeneralReceipt: true,
      recipientType: input.recipientType,
      recipientName: input.recipientName.trim(),
      recipientPhone: input.recipientPhone ? input.recipientPhone.trim() : null,
      recipientEmail: input.recipientEmail ? input.recipientEmail.trim() : null,
      studentId: verifiedStudent?.id || null,
      studentEnrollmentNo: verifiedStudent?.enrollmentNo || null,
      studentCourse: verifiedStudent?.courseName || null,
      category: input.category.trim(),
      narration: input.narration ? input.narration.trim() : null,
      items: input.items || [],
      academicYear: input.academicYear || getAcademicYear(input.paymentDate),
      notes: input.remarks ? input.remarks.trim() : null,
    };

    const [tx] = await db
      .insert(nursingFeeTransactions)
      .values({
        studentId: verifiedStudent?.id ?? null,
        feeType: input.category.trim(),
        paymentFrequency: "one_time",
        invoiceNo,
        receiptNumber,
        amount: String(input.amount),
        paymentMode: input.paymentMode,
        paymentDate: input.paymentDate,
        status: "paid",
        remarks: fullRemarksObject,
        collectedBy: session?.user?.id,
      })
      .returning()
      .execute();

    await db.insert(nursingAuditLogs).values({
      entity: "nursing_fee_transactions",
      entityId: String(tx.id),
      action: "GENERAL_RECEIPT_ISSUED",
      changedBy: session?.user?.id,
      diff: {
        receiptNumber,
        category: input.category,
        recipientName: input.recipientName,
        amount: input.amount,
        paymentMode: input.paymentMode,
      },
    }).execute();

    // Auto-sync ACON Cash Receipt to Daily Closing if payment mode is cash
    if (input.paymentMode.toLowerCase() === "cash") {
      await syncAconCashReceiptToDailyClosing(input.paymentDate);
    }

    return c.json({
      ...tx,
      studentName: verifiedStudent?.name || input.recipientName,
      enrollmentNo: verifiedStudent?.enrollmentNo || null,
      studentCourse: verifiedStudent?.courseName || null,
    }, 201);
  })

  // -------------------------------------------------------------------------
  // Referrers / Referral Agents Master & Payouts
  // -------------------------------------------------------------------------
  .get("/nursing/referrers", async (c) => {
    const search = c.req.query("search")?.trim().toLowerCase();
    const active = c.req.query("active");

    const allReferrers = await db
      .select({
        id: nursingReferrers.id,
        name: nursingReferrers.name,
        phone: nursingReferrers.phone,
        email: nursingReferrers.email,
        address: nursingReferrers.address,
        comments: nursingReferrers.comments,
        active: nursingReferrers.active,
        createdAt: nursingReferrers.createdAt,
        updatedAt: nursingReferrers.updatedAt,
      })
      .from(nursingReferrers)
      .orderBy(desc(nursingReferrers.id))
      .execute();

    // Fetch linked applicants & students counts
    const allApplicants = await db
      .select({
        id: nursingApplicants.id,
        name: nursingApplicants.name,
        applicationNo: nursingApplicants.applicationNo,
        status: nursingApplicants.status,
        referrerId: nursingApplicants.referrerId,
        referralAmount: nursingApplicants.referralAmount,
        referralComments: nursingApplicants.referralComments,
        createdAt: nursingApplicants.createdAt,
      })
      .from(nursingApplicants)
      .where(sql`${nursingApplicants.referrerId} IS NOT NULL`)
      .execute();

    const allStudents = await db
      .select({
        id: nursingStudents.id,
        name: nursingStudents.name,
        enrollmentNo: nursingStudents.enrollmentNo,
        status: nursingStudents.status,
        // Older converted records can have referral attribution saved only on
        // the applicant. Prefer the student value, then fall back to its source
        // applicant so every mapped student remains visible in this ledger.
        referrerId: sql<number | null>`COALESCE(${nursingStudents.referrerId}, ${nursingApplicants.referrerId})`,
        referralAmount: sql<string | null>`COALESCE(${nursingStudents.referralAmount}, ${nursingApplicants.referralAmount})`,
        referralComments: sql<string | null>`COALESCE(${nursingStudents.referralComments}, ${nursingApplicants.referralComments})`,
        photoUrl: nursingStudents.photoUrl,
        createdAt: nursingStudents.createdAt,
      })
      .from(nursingStudents)
      .leftJoin(nursingApplicants, eq(nursingStudents.applicantId, nursingApplicants.id))
      .where(sql`COALESCE(${nursingStudents.referrerId}, ${nursingApplicants.referrerId}) IS NOT NULL`)
      .execute();

    // Fetch all payments and allocations
    const allPayments = await db
      .select({
        id: nursingReferrerPayments.id,
        referrerId: nursingReferrerPayments.referrerId,
        voucherNo: nursingReferrerPayments.voucherNo,
        paymentDate: nursingReferrerPayments.paymentDate,
        amount: nursingReferrerPayments.amount,
        paymentMode: nursingReferrerPayments.paymentMode,
        referenceNumber: nursingReferrerPayments.referenceNumber,
        notes: nursingReferrerPayments.notes,
        createdAt: nursingReferrerPayments.createdAt,
      })
      .from(nursingReferrerPayments)
      .execute();

    const allAllocations = await db
      .select({
        id: nursingReferrerPaymentAllocations.id,
        paymentId: nursingReferrerPaymentAllocations.paymentId,
        studentId: nursingReferrerPaymentAllocations.studentId,
        applicantId: nursingReferrerPaymentAllocations.applicantId,
        amount: nursingReferrerPaymentAllocations.amount,
      })
      .from(nursingReferrerPaymentAllocations)
      .execute();

    const results = allReferrers.map((ref) => {
      const rawApplicants = allApplicants.filter((a) => a.referrerId === ref.id);
      const rawStudents = allStudents.filter((s) => s.referrerId === ref.id);
      const refPayments = allPayments.filter((p) => p.referrerId === ref.id);

      // Compute student-level payments and balances
      const students = rawStudents.map((st) => {
        const promisedAmount = parseFloat(st.referralAmount || "0") || 0;
        const studentAllocations = allAllocations.filter((al) => al.studentId === st.id);
        const paidAmount = studentAllocations.reduce((sum, al) => sum + (parseFloat(al.amount || "0") || 0), 0);
        const balanceDue = Math.max(0, promisedAmount - paidAmount);
        const paymentStatus = promisedAmount === 0 ? "no_dues" : paidAmount >= promisedAmount ? "paid" : paidAmount > 0 ? "partial" : "unpaid";
        return {
          ...st,
          promisedAmount,
          paidAmount,
          balanceDue,
          paymentStatus,
        };
      });

      // Compute applicant-level payments and balances
      const applicants = rawApplicants.map((ap) => {
        const promisedAmount = parseFloat(ap.referralAmount || "0") || 0;
        const applicantAllocations = allAllocations.filter((al) => al.applicantId === ap.id);
        const paidAmount = applicantAllocations.reduce((sum, al) => sum + (parseFloat(al.amount || "0") || 0), 0);
        const balanceDue = Math.max(0, promisedAmount - paidAmount);
        const paymentStatus = promisedAmount === 0 ? "no_dues" : paidAmount >= promisedAmount ? "paid" : paidAmount > 0 ? "partial" : "unpaid";
        return {
          ...ap,
          promisedAmount,
          paidAmount,
          balanceDue,
          paymentStatus,
        };
      });

      // Total Commission (Promised)
      let totalCommission = 0;
      students.forEach((s) => {
        totalCommission += s.promisedAmount;
      });
      applicants.forEach((a) => {
        if (a.status !== "converted") {
          totalCommission += a.promisedAmount;
        }
      });

      // Total Paid
      const totalPaid = refPayments.reduce((sum, p) => sum + (parseFloat(p.amount || "0") || 0), 0);
      const balanceDue = Math.max(0, totalCommission - totalPaid);
      const paymentStatus = totalCommission === 0 ? "no_dues" : totalPaid >= totalCommission ? "paid" : totalPaid > 0 ? "partial" : "unpaid";

      return {
        ...ref,
        referredApplicantsCount: applicants.length,
        referredStudentsCount: students.length,
        totalReferralAmount: totalCommission, // for backward-compatibility
        totalCommission,
        totalPaid,
        balanceDue,
        paymentStatus,
        paymentCount: refPayments.length,
        applicants,
        students,
      };
    });

    const summary = {
      totalReferrers: results.length,
      activeReferrers: results.filter((r) => r.active).length,
      totalReferredApplicants: results.reduce((sum, r) => sum + (r.referredApplicantsCount || 0), 0),
      totalReferredStudents: results.reduce((sum, r) => sum + (r.referredStudentsCount || 0), 0),
      totalReferralAmount: results.reduce((sum, r) => sum + (r.totalCommission || 0), 0),
      totalPaidAmount: results.reduce((sum, r) => sum + (r.totalPaid || 0), 0),
      totalBalanceDue: results.reduce((sum, r) => sum + (r.balanceDue || 0), 0),
    };

    let filtered = results;
    if (active === "true") filtered = filtered.filter((r) => r.active);
    if (active === "false") filtered = filtered.filter((r) => !r.active);

    if (search) {
      filtered = filtered.filter(
        (r) =>
          (r.name || "").toLowerCase().includes(search) ||
          (r.phone || "").toLowerCase().includes(search) ||
          (r.email || "").toLowerCase().includes(search) ||
          (r.address || "").toLowerCase().includes(search) ||
          (r.comments || "").toLowerCase().includes(search)
      );
    }

    const pageParam = c.req.query("page");
    const pageSizeParam = c.req.query("pageSize");

    if (pageParam !== undefined || pageSizeParam !== undefined) {
      const page = Math.max(1, Number(pageParam) || 1);
      const pageSize = Math.min(100, Math.max(1, Number(pageSizeParam) || 10));
      const totalRecords = filtered.length;
      const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
      const safePage = Math.min(page, totalPages);
      const offset = (safePage - 1) * pageSize;
      const paginatedRows = filtered.slice(offset, offset + pageSize);

      return c.json({
        data: paginatedRows,
        pagination: {
          page: safePage,
          pageSize,
          totalRecords,
          totalPages,
        },
        summary,
      });
    }

    return c.json(filtered);
  })

  .post("/nursing/referrers", async (c) => {
    const input = await jsonBody(
      c,
      z.object({
        name: z.string().min(1, "Name is required"),
        phone: z.string().optional().nullable(),
        email: z.string().optional().nullable(),
        address: z.string().optional().nullable(),
        comments: z.string().optional().nullable(),
        active: z.boolean().default(true),
      })
    );

    const [created] = await db
      .insert(nursingReferrers)
      .values({
        name: input.name.trim(),
        phone: input.phone?.trim() || null,
        email: input.email?.trim() || null,
        address: input.address?.trim() || null,
        comments: input.comments?.trim() || null,
        active: input.active,
      })
      .returning()
      .execute();

    const session = c.get("session" as any);
    await db.insert(nursingAuditLogs).values({
      entity: "nursing_referrers",
      entityId: String(created.id),
      action: "CREATE_REFERRER",
      changedBy: session?.user?.id,
      diff: created,
    }).execute();

    return c.json(created, 201);
  })

  .put("/nursing/referrers/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const input = await jsonBody(
      c,
      z.object({
        name: z.string().min(1, "Name is required"),
        phone: z.string().optional().nullable(),
        email: z.string().optional().nullable(),
        address: z.string().optional().nullable(),
        comments: z.string().optional().nullable(),
        active: z.boolean().default(true),
      })
    );

    const [updated] = await db
      .update(nursingReferrers)
      .set({
        name: input.name.trim(),
        phone: input.phone?.trim() || null,
        email: input.email?.trim() || null,
        address: input.address?.trim() || null,
        comments: input.comments?.trim() || null,
        active: input.active,
        updatedAt: new Date(),
      })
      .where(eq(nursingReferrers.id, id))
      .returning()
      .execute();

    if (!updated) {
      return c.json({ error: "Referrer not found" }, 404);
    }

    return c.json(updated);
  })

  .delete("/nursing/referrers/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const [existing] = await db.select().from(nursingReferrers).where(eq(nursingReferrers.id, id)).execute();
    if (!existing) {
      return c.json({ error: "Referrer not found" }, 404);
    }

    // Check if any applicant, student, or payment references this referrer
    const linkedApplicant = await db.select({ id: nursingApplicants.id }).from(nursingApplicants).where(eq(nursingApplicants.referrerId, id)).limit(1).execute();
    const linkedStudent = await db.select({ id: nursingStudents.id }).from(nursingStudents).where(eq(nursingStudents.referrerId, id)).limit(1).execute();
    const linkedPayment = await db.select({ id: nursingReferrerPayments.id }).from(nursingReferrerPayments).where(eq(nursingReferrerPayments.referrerId, id)).limit(1).execute();

    if (linkedApplicant.length > 0 || linkedStudent.length > 0 || linkedPayment.length > 0) {
      // Soft-deactivate if linked records exist
      await db.update(nursingReferrers).set({ active: false, updatedAt: new Date() }).where(eq(nursingReferrers.id, id)).execute();
      return c.json({ message: "Referrer deactivated because linked records or payment vouchers exist." });
    }

    await db.delete(nursingReferrers).where(eq(nursingReferrers.id, id)).execute();
    return c.json({ message: "Referrer deleted successfully." });
  })

  // -------------------------------------------------------------------------
  // Referrer Payments & Voucher History
  // -------------------------------------------------------------------------
  .get("/nursing/referrers/:id/payments", async (c) => {
    const referrerId = Number(c.req.param("id"));
    const [referrer] = await db.select().from(nursingReferrers).where(eq(nursingReferrers.id, referrerId)).execute();
    if (!referrer) {
      return c.json({ error: "Referrer not found" }, 404);
    }

    const payments = await db
      .select({
        id: nursingReferrerPayments.id,
        referrerId: nursingReferrerPayments.referrerId,
        voucherNo: nursingReferrerPayments.voucherNo,
        paymentDate: nursingReferrerPayments.paymentDate,
        amount: nursingReferrerPayments.amount,
        paymentMode: nursingReferrerPayments.paymentMode,
        referenceNumber: nursingReferrerPayments.referenceNumber,
        notes: nursingReferrerPayments.notes,
        paidBy: nursingReferrerPayments.paidBy,
        paidByName: user.name,
        createdAt: nursingReferrerPayments.createdAt,
      })
      .from(nursingReferrerPayments)
      .leftJoin(user, eq(nursingReferrerPayments.paidBy, user.id))
      .where(eq(nursingReferrerPayments.referrerId, referrerId))
      .orderBy(desc(nursingReferrerPayments.id))
      .execute();

    const paymentIds = payments.map((p) => p.id);
    let allAllocations: any[] = [];
    if (paymentIds.length > 0) {
      allAllocations = await db
        .select({
          id: nursingReferrerPaymentAllocations.id,
          paymentId: nursingReferrerPaymentAllocations.paymentId,
          studentId: nursingReferrerPaymentAllocations.studentId,
          applicantId: nursingReferrerPaymentAllocations.applicantId,
          amount: nursingReferrerPaymentAllocations.amount,
          notes: nursingReferrerPaymentAllocations.notes,
          studentName: nursingStudents.name,
          studentEnrollmentNo: nursingStudents.enrollmentNo,
          applicantName: nursingApplicants.name,
          applicantApplicationNo: nursingApplicants.applicationNo,
        })
        .from(nursingReferrerPaymentAllocations)
        .leftJoin(nursingStudents, eq(nursingReferrerPaymentAllocations.studentId, nursingStudents.id))
        .leftJoin(nursingApplicants, eq(nursingReferrerPaymentAllocations.applicantId, nursingApplicants.id))
        .execute();
    }

    const enrichedPayments = payments.map((p) => ({
      ...p,
      allocations: allAllocations.filter((a) => a.paymentId === p.id),
    }));

    return c.json(enrichedPayments);
  })

  .post("/nursing/referrers/:id/payments", async (c) => {
    const referrerId = Number(c.req.param("id"));
    const [referrer] = await db.select().from(nursingReferrers).where(eq(nursingReferrers.id, referrerId)).execute();
    if (!referrer) {
      return c.json({ error: "Referrer not found" }, 404);
    }

    const input = await jsonBody(
      c,
      z.object({
        paymentDate: z.string().min(1, "Payment date is required"),
        amount: z.coerce.number().positive("Amount must be greater than 0"),
        paymentMode: z.enum(["cash", "bank_transfer", "upi", "upi_bank_transfer_dr_je", "cheque", "card"]).default("cash"),
        referenceNumber: z.string().optional().nullable(),
        notes: z.string().optional().nullable(),
        allocations: z.array(
          z.object({
            studentId: z.number().optional().nullable(),
            applicantId: z.number().optional().nullable(),
            amount: z.coerce.number().min(0),
            notes: z.string().optional().nullable(),
          })
        ).optional(),
      })
    );

    const year = (input.paymentDate.split("-")[0] || String(new Date().getFullYear())).trim();
    const voucherNo = await generateNextReferrerPaymentVoucherNo(year);
    const session = c.get("session" as any);

    const [payment] = await db
      .insert(nursingReferrerPayments)
      .values({
        referrerId,
        voucherNo,
        paymentDate: input.paymentDate,
        amount: String(input.amount),
        paymentMode: input.paymentMode,
        referenceNumber: input.referenceNumber?.trim() || null,
        notes: input.notes?.trim() || null,
        paidBy: session?.user?.id || null,
      })
      .returning()
      .execute();

    const insertedAllocations = [];
    if (input.allocations && input.allocations.length > 0) {
      for (const alloc of input.allocations) {
        if (alloc.amount > 0 && (alloc.studentId || alloc.applicantId)) {
          const [createdAlloc] = await db
            .insert(nursingReferrerPaymentAllocations)
            .values({
              paymentId: payment.id,
              studentId: alloc.studentId || null,
              applicantId: alloc.applicantId || null,
              amount: String(alloc.amount),
              notes: alloc.notes?.trim() || null,
            })
            .returning()
            .execute();
          insertedAllocations.push(createdAlloc);
        }
      }
    }

    await db.insert(nursingAuditLogs).values({
      entity: "nursing_referrer_payments",
      entityId: String(payment.id),
      action: "CREATE_REFERRER_PAYMENT",
      changedBy: session?.user?.id,
      diff: { payment, allocations: insertedAllocations },
    }).execute();

    // -----------------------------------------------------------------------
    // Financial Sync with Accounts Module
    // -----------------------------------------------------------------------
    try {
      const isCash = (input.paymentMode || "").toLowerCase() === "cash";
      if (isCash) {
        // Auto-post cash referrer payout to Daily Closing Expenditures
        let report = await db
          .select()
          .from(dailyClosingReports)
          .where(eq(dailyClosingReports.reportDate, input.paymentDate))
          .limit(1)
          .then((res: any) => res[0]);

        if (!report) {
          const [newReport] = await db
            .insert(dailyClosingReports)
            .values({
              reportDate: input.paymentDate,
              createdBy: session?.user?.id || "system",
              openingBalance: "0",
              status: "draft",
            })
            .returning()
            .execute();
          report = newReport;
        }

        if (report) {
          await db
            .insert(dailyExpenditures)
            .values({
              reportId: report.id,
              category: "ACON",
              details: `Referrer Payout - ${referrer.name} [Voucher: ${voucherNo}]`,
              amount: String(input.amount),
              narration: `Referrer commission settlement voucher ${voucherNo} for ${referrer.name}${input.notes ? ` (${input.notes})` : ""}`,
            })
            .execute();
        }
      } else {
        // Auto-post bank/online/cheque/card referrer payout to Monthly Bank Expenses
        const monthStr = input.paymentDate.slice(0, 7); // YYYY-MM
        const modeLabelMap: Record<string, string> = {
          bank_transfer: "Bank Transfer",
          upi: "UPI",
          upi_bank_transfer_dr_je: "UPI/Bank Transfer - Dr JE",
          cheque: "Cheque",
          card: "Card",
        };
        const modeLabel = modeLabelMap[input.paymentMode] || "Bank Transfer";

        await db
          .insert(monthlyBankExpenses)
          .values({
            month: monthStr,
            category: "REFERRAL",
            label: `Referrer Payout - ${referrer.name} [Voucher: ${voucherNo}]`,
            amount: String(input.amount),
            paymentMode: modeLabel,
            paymentDate: input.paymentDate,
            valueDate: input.paymentDate,
            referenceNo: input.referenceNumber?.trim() || voucherNo,
            narration: `Referrer commission settlement voucher ${voucherNo} for ${referrer.name}${input.notes ? ` (${input.notes})` : ""}`,
            createdBy: session?.user?.id || null,
          })
          .execute();
      }
    } catch (syncErr) {
      console.error("Failed to financial sync referrer payment to Accounts:", syncErr);
    }

    return c.json({
      ...payment,
      allocations: insertedAllocations,
    }, 201);
  })

  .delete("/nursing/referrers/payments/:paymentId", async (c) => {
    const paymentId = Number(c.req.param("paymentId"));
    const [payment] = await db.select().from(nursingReferrerPayments).where(eq(nursingReferrerPayments.id, paymentId)).execute();
    if (!payment) {
      return c.json({ error: "Payment voucher not found" }, 404);
    }

    // Financial Sync Cleanup: remove corresponding entries from Accounts tables
    try {
      if (payment.voucherNo) {
        // 1. Remove from dailyExpenditures
        await db
          .delete(dailyExpenditures)
          .where(sql`${dailyExpenditures.details} LIKE ${`%[Voucher: ${payment.voucherNo}]%`}`)
          .execute();

        // 2. Remove from monthlyBankExpenses
        await db
          .delete(monthlyBankExpenses)
          .where(
            or(
              sql`${monthlyBankExpenses.label} LIKE ${`%[Voucher: ${payment.voucherNo}]%`}`,
              eq(monthlyBankExpenses.referenceNo, payment.voucherNo)
            )
          )
          .execute();
      }
    } catch (syncErr) {
      console.error("Failed to clean up financial sync for referrer payment:", syncErr);
    }

    await db.delete(nursingReferrerPayments).where(eq(nursingReferrerPayments.id, paymentId)).execute();

    const session = c.get("session" as any);
    await db.insert(nursingAuditLogs).values({
      entity: "nursing_referrer_payments",
      entityId: String(paymentId),
      action: "DELETE_REFERRER_PAYMENT",
      changedBy: session?.user?.id,
      diff: payment,
    }).execute();

    return c.json({ message: `Payment voucher ${payment.voucherNo} deleted successfully.` });
  })

  // -------------------------------------------------------------------------
  // Attendance Records
  // -------------------------------------------------------------------------
  .post("/nursing/attendance/bulk", async (c) => {
    const input = await jsonBody(
      c,
      z.object({
        batchId: z.number().int().positive(),
        sessionDate: z.string(),
        subjectName: z.string().optional().nullable(),
        sessionType: z.enum(["theory", "practical"]).default("theory"),
        records: z.array(
          z.object({
            studentId: z.number().int().positive(),
            status: z.enum(["present", "absent", "late", "leave"]),
          })
        ),
      })
    );

    const session = c.get("session");
    const insertedRecords = [];

    for (const rec of input.records) {
      const [inserted] = await db
        .insert(nursingAttendanceRecords)
        .values({
          batchId: input.batchId,
          studentId: rec.studentId,
          sessionDate: input.sessionDate,
          subjectName: input.subjectName ?? "General Session",
          sessionType: input.sessionType,
          status: rec.status,
          markedBy: session?.user?.id,
        })
        .returning()
        .execute();
      insertedRecords.push(inserted);
    }

    await db.insert(nursingAuditLogs).values({
      entity: "nursing_attendance_records",
      entityId: `batch-${input.batchId}-${input.sessionDate}`,
      action: "MARK_ATTENDANCE",
      changedBy: session?.user?.id,
      diff: { count: insertedRecords.length, batchId: input.batchId, date: input.sessionDate },
    }).execute();

    return c.json({ success: true, count: insertedRecords.length }, 201);
  })

  .get("/nursing/attendance/summary", async (c) => {
    const batchId = c.req.query("batchId");
    if (!batchId) {
      return c.json({ error: "batchId parameter required" }, 400);
    }

    const studentsList = await db
      .select()
      .from(nursingStudents)
      .where(eq(nursingStudents.batchId, Number(batchId)))
      .execute();

    const attendanceRecords = await db
      .select()
      .from(nursingAttendanceRecords)
      .where(eq(nursingAttendanceRecords.batchId, Number(batchId)))
      .execute();

    const summary = studentsList.map(s => {
      const studentRecords = attendanceRecords.filter(r => r.studentId === s.id);
      const totalSessions = studentRecords.length;
      const presentCount = studentRecords.filter(r => r.status === "present").length;
      const attendancePercent = totalSessions > 0 ? Math.round((presentCount / totalSessions) * 100) : 0;
      return {
        studentId: s.id,
        studentName: s.name,
        enrollmentNo: s.enrollmentNo,
        totalSessions,
        presentCount,
        attendancePercent,
        eligibleForExam: attendancePercent >= 75,
      };
    });

    return c.json(summary);
  })

  // -------------------------------------------------------------------------
  // Nursing Subjects Master
  // -------------------------------------------------------------------------
  .get("/nursing/subjects", async (c) => {
    const courseId = c.req.query("courseId");
    const semester = c.req.query("semester");
    const year = c.req.query("year");
    const search = c.req.query("search");

    const rows = await db
      .select({
        id: nursingSubjects.id,
        courseId: nursingSubjects.courseId,
        courseName: nursingCourses.name,
        code: nursingSubjects.code,
        name: nursingSubjects.name,
        year: nursingSubjects.year,
        semester: nursingSubjects.semester,
        theoryMaxMarks: nursingSubjects.theoryMaxMarks,
        practicalMaxMarks: nursingSubjects.practicalMaxMarks,
        credits: nursingSubjects.credits,
        active: nursingSubjects.active,
      })
      .from(nursingSubjects)
      .leftJoin(nursingCourses, eq(nursingSubjects.courseId, nursingCourses.id))
      .orderBy(nursingSubjects.semester, nursingSubjects.id)
      .execute();

    let filtered = rows;
    if (courseId && Number(courseId) > 0) {
      const match = rows.filter(r => r.courseId === Number(courseId));
      if (match.length > 0) {
        filtered = match;
      }
    }
    if (semester) filtered = filtered.filter(r => r.semester === Number(semester));
    if (year) filtered = filtered.filter(r => r.year === Number(year));
    if (search) {
      const q = search.toLowerCase();
      filtered = filtered.filter(r => r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q));
    }

    return c.json(filtered);
  })

  .post("/nursing/subjects", async (c) => {
    const input = await jsonBody(
      c,
      z.object({
        courseId: z.number().int().positive(),
        code: z.string().min(1),
        name: z.string().min(1),
        year: z.number().int().min(1).max(4).default(1),
        semester: z.number().int().min(1).max(8).default(1),
        theoryMaxMarks: z.number().int().default(75),
        practicalMaxMarks: z.number().int().default(25),
        credits: z.number().int().default(0),
      })
    );

    const [row] = await db.insert(nursingSubjects).values(input).returning().execute();
    return c.json(row, 201);
  })

  .put("/nursing/subjects/:id", async (c) => {
    const id = Number(c.req.param("id"));
    const input = await jsonBody(
      c,
      z.object({
        courseId: z.number().int().positive().optional(),
        code: z.string().min(1).optional(),
        name: z.string().min(1).optional(),
        year: z.number().int().min(1).max(4).optional(),
        semester: z.number().int().min(1).max(8).optional(),
        theoryMaxMarks: z.number().int().optional(),
        practicalMaxMarks: z.number().int().optional(),
        credits: z.number().int().optional(),
        active: z.boolean().optional(),
      })
    );

    const [updated] = await db
      .update(nursingSubjects)
      .set({
        ...input,
        updatedAt: new Date(),
      })
      .where(eq(nursingSubjects.id, id))
      .returning()
      .execute();

    if (!updated) {
      return c.json({ error: "Subject not found" }, 404);
    }

    const session = c.get("session");
    await db.insert(nursingAuditLogs).values({
      entity: "nursing_subjects",
      entityId: String(id),
      action: "UPDATE",
      changedBy: session?.user?.id,
      diff: updated,
    }).execute();

    return c.json(updated);
  })

  .delete("/nursing/subjects/:id", async (c) => {
    const id = Number(c.req.param("id"));

    const [deleted] = await db
      .delete(nursingSubjects)
      .where(eq(nursingSubjects.id, id))
      .returning()
      .execute();

    if (!deleted) {
      return c.json({ error: "Subject not found" }, 404);
    }

    const session = c.get("session");
    await db.insert(nursingAuditLogs).values({
      entity: "nursing_subjects",
      entityId: String(id),
      action: "DELETE",
      changedBy: session?.user?.id,
      diff: deleted,
    }).execute();

    return c.json({ success: true, message: "Subject deleted successfully" });
  })

  // Seed B.Sc Nursing Syllabus according to INC / Manipur Nursing Council Guidelines
  .post("/nursing/subjects/seed-bsc", async (c) => {
    // Reuse any existing course first (or find BSC_NURSING / BSC-NURS), only create if none exist
    const allCourses = await db.select().from(nursingCourses).execute();
    let bscCourse = allCourses.find(c => c.code === "BSC_NURSING" || c.code === "BSC-NURS") || allCourses[0];

    if (!bscCourse) {
      [bscCourse] = await db
        .insert(nursingCourses)
        .values({
          code: "BSC_NURSING",
          name: "B.Sc Nursing",
          durationYears: 4,
          totalSeats: 30,
          regulatoryBody: "Manipur Nursing Council",
        })
        .returning()
        .execute();
    }

    // Official Manipur Nursing Council / INC Semester-wise B.Sc Nursing Curriculum
    const standardSyllabus = [
      // Semester I (Year 1)
      { code: "NURS-101", name: "Communicative English", year: 1, semester: 1, theoryMaxMarks: 50, practicalMaxMarks: 0, credits: 3 },
      { code: "NURS-102", name: "Applied Anatomy & Applied Physiology", year: 1, semester: 1, theoryMaxMarks: 75, practicalMaxMarks: 25, credits: 6 },
      { code: "NURS-103", name: "Applied Sociology & Applied Psychology", year: 1, semester: 1, theoryMaxMarks: 75, practicalMaxMarks: 25, credits: 6 },
      { code: "NURS-104", name: "Nursing Foundation I (Theory & Practical)", year: 1, semester: 1, theoryMaxMarks: 75, practicalMaxMarks: 100, credits: 10 },

      // Semester II (Year 1)
      { code: "NURS-201", name: "Applied Biochemistry & Applied Nutrition & Dietetics", year: 1, semester: 2, theoryMaxMarks: 75, practicalMaxMarks: 25, credits: 5 },
      { code: "NURS-202", name: "Nursing Foundation II (Theory & Clinical)", year: 1, semester: 2, theoryMaxMarks: 75, practicalMaxMarks: 100, credits: 12 },
      { code: "NURS-203", name: "Health/Nursing Informatics & Technology", year: 1, semester: 2, theoryMaxMarks: 50, practicalMaxMarks: 50, credits: 3 },

      // Semester III (Year 2)
      { code: "NURS-301", name: "Applied Microbiology & Infection Control & Safety", year: 2, semester: 3, theoryMaxMarks: 75, practicalMaxMarks: 25, credits: 4 },
      { code: "NURS-302", name: "Pharmacology I, Pathology I & Genetics", year: 2, semester: 3, theoryMaxMarks: 75, practicalMaxMarks: 25, credits: 5 },
      { code: "NURS-303", name: "Adult Health Nursing I (Medical Surgical Nursing I)", year: 2, semester: 3, theoryMaxMarks: 75, practicalMaxMarks: 100, credits: 12 },

      // Semester IV (Year 2)
      { code: "NURS-401", name: "Pharmacology II & Pathology II", year: 2, semester: 4, theoryMaxMarks: 75, practicalMaxMarks: 25, credits: 5 },
      { code: "NURS-402", name: "Adult Health Nursing II (Medical Surgical Nursing II)", year: 2, semester: 4, theoryMaxMarks: 75, practicalMaxMarks: 100, credits: 12 },
      { code: "NURS-403", name: "Professionalism, Professional Values & Ethics", year: 2, semester: 4, theoryMaxMarks: 50, practicalMaxMarks: 0, credits: 2 },

      // Semester V (Year 3)
      { code: "NURS-501", name: "Child Health Nursing I (Pediatric Nursing I)", year: 3, semester: 5, theoryMaxMarks: 75, practicalMaxMarks: 50, credits: 6 },
      { code: "NURS-502", name: "Mental Health Nursing I (Psychiatric Nursing I)", year: 3, semester: 5, theoryMaxMarks: 75, practicalMaxMarks: 50, credits: 6 },
      { code: "NURS-503", name: "Community Health Nursing I", year: 3, semester: 5, theoryMaxMarks: 75, practicalMaxMarks: 50, credits: 6 },
      { code: "NURS-504", name: "Educational Technology / Nursing Education", year: 3, semester: 5, theoryMaxMarks: 75, practicalMaxMarks: 25, credits: 3 },

      // Semester VI (Year 3)
      { code: "NURS-601", name: "Child Health Nursing II (Pediatric Nursing II)", year: 3, semester: 6, theoryMaxMarks: 75, practicalMaxMarks: 50, credits: 4 },
      { code: "NURS-602", name: "Mental Health Nursing II (Psychiatric Nursing II)", year: 3, semester: 6, theoryMaxMarks: 75, practicalMaxMarks: 50, credits: 4 },
      { code: "NURS-603", name: "Nursing Management & Leadership", year: 3, semester: 6, theoryMaxMarks: 75, practicalMaxMarks: 25, credits: 4 },
      { code: "NURS-604", name: "Midwifery & Obstetrical Nursing I", year: 3, semester: 6, theoryMaxMarks: 75, practicalMaxMarks: 50, credits: 6 },

      // Semester VII (Year 4)
      { code: "NURS-701", name: "Community Health Nursing II", year: 4, semester: 7, theoryMaxMarks: 75, practicalMaxMarks: 50, credits: 6 },
      { code: "NURS-702", name: "Midwifery & Obstetrical Nursing II", year: 4, semester: 7, theoryMaxMarks: 75, practicalMaxMarks: 50, credits: 6 },
      { code: "NURS-703", name: "Nursing Research & Statistics", year: 4, semester: 7, theoryMaxMarks: 75, practicalMaxMarks: 25, credits: 4 },

      // Semester VIII (Year 4)
      { code: "NURS-801", name: "Intensive Clinical Practicum / Internship", year: 4, semester: 8, theoryMaxMarks: 0, practicalMaxMarks: 200, credits: 16 },
    ];

    const inserted = [];
    for (const sub of standardSyllabus) {
      const [existing] = await db.select().from(nursingSubjects).where(eq(nursingSubjects.code, sub.code)).execute();
      if (!existing) {
        const [row] = await db
          .insert(nursingSubjects)
          .values({
            courseId: bscCourse.id,
            ...sub,
          })
          .returning()
          .execute();
        inserted.push(row);
      } else {
        await db
          .update(nursingSubjects)
          .set({
            courseId: bscCourse.id,
            name: sub.name,
            year: sub.year,
            semester: sub.semester,
            theoryMaxMarks: sub.theoryMaxMarks,
            practicalMaxMarks: sub.practicalMaxMarks,
            credits: sub.credits,
          })
          .where(eq(nursingSubjects.id, existing.id))
          .execute();
        inserted.push(existing);
      }
    }

    return c.json({ success: true, count: inserted.length, message: `Seeded ${inserted.length} B.Sc Nursing subjects under Manipur Nursing Council guidelines.` });
  })

  // -------------------------------------------------------------------------
  // Academic Schedules & Term Dates CRUD
  // -------------------------------------------------------------------------
  .get("/nursing/academic-schedules", async (c) => {
    const batchId = c.req.query("batchId");
    const academicYear = c.req.query("academicYear");

    const rows = await db
      .select({
        id: nursingAcademicSchedules.id,
        batchId: nursingAcademicSchedules.batchId,
        courseId: nursingBatches.courseId,
        courseName: nursingCourses.name,
        courseCode: nursingCourses.code,
        batchAcademicYear: nursingBatches.academicYear,
        section: nursingBatches.section,
        academicYear: nursingAcademicSchedules.academicYear,
        semester: nursingAcademicSchedules.semester,
        startDate: nursingAcademicSchedules.startDate,
        endDate: nursingAcademicSchedules.endDate,
        feeDueDate: nursingAcademicSchedules.feeDueDate,
        feeDueOffsetDays: nursingAcademicSchedules.feeDueOffsetDays,
        remarks: nursingAcademicSchedules.remarks,
        createdAt: nursingAcademicSchedules.createdAt,
      })
      .from(nursingAcademicSchedules)
      .leftJoin(nursingBatches, eq(nursingAcademicSchedules.batchId, nursingBatches.id))
      .leftJoin(nursingCourses, eq(nursingBatches.courseId, nursingCourses.id))
      .orderBy(desc(nursingAcademicSchedules.id))
      .execute();

    let filtered = rows;
    if (batchId && Number(batchId) > 0) {
      filtered = filtered.filter((r) => r.batchId === Number(batchId));
    }
    if (academicYear) {
      filtered = filtered.filter((r) => r.academicYear === academicYear);
    }

    return c.json(filtered);
  })

  .post("/nursing/academic-schedules", async (c) => {
    const input = await jsonBody(
      c,
      z.object({
        batchId: z.coerce.number().int().positive("Select a valid batch"),
        academicYear: z.string().min(1, "Academic year is required"),
        semester: z.coerce.number().int().min(1).max(8).default(1),
        startDate: z.string().min(1, "Start date is required"),
        endDate: z.string().min(1, "End date is required"),
        feeDueDate: z.string().optional().nullable(),
        feeDueOffsetDays: z.coerce.number().int().min(0).default(15),
        remarks: z.string().optional().nullable(),
      })
    );

    let feeDueDate = input.feeDueDate;
    if (!feeDueDate && input.startDate) {
      const start = new Date(input.startDate + "T00:00:00");
      if (!isNaN(start.getTime())) {
        start.setDate(start.getDate() + input.feeDueOffsetDays);
        const yyyy = start.getFullYear();
        const mm = String(start.getMonth() + 1).padStart(2, "0");
        const dd = String(start.getDate()).padStart(2, "0");
        feeDueDate = `${yyyy}-${mm}-${dd}`;
      }
    }

    const [row] = await db
      .insert(nursingAcademicSchedules)
      .values({
        batchId: input.batchId,
        academicYear: input.academicYear,
        semester: input.semester,
        startDate: input.startDate,
        endDate: input.endDate,
        feeDueDate: feeDueDate || null,
        feeDueOffsetDays: input.feeDueOffsetDays,
        remarks: input.remarks || null,
      })
      .returning()
      .execute();

    if (input.semester === 1) {
      await db
        .update(nursingBatches)
        .set({ startDate: input.startDate, endDate: input.endDate, updatedAt: new Date() })
        .where(eq(nursingBatches.id, input.batchId))
        .execute();
    }

    const session = c.get("session");
    await db.insert(nursingAuditLogs).values({
      entity: "nursing_academic_schedules",
      entityId: String(row.id),
      action: "CREATE",
      changedBy: session?.user?.id,
      diff: row,
    }).execute();

    return c.json(row, 201);
  })

  .put("/nursing/academic-schedules/:id", async (c) => {
    const id = Number(c.req.param("id"));
    if (!id || isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

    const input = await jsonBody(
      c,
      z.object({
        batchId: z.coerce.number().int().positive("Select a valid batch").optional(),
        academicYear: z.string().min(1, "Academic year is required").optional(),
        semester: z.coerce.number().int().min(1).max(8).optional(),
        startDate: z.string().min(1, "Start date is required").optional(),
        endDate: z.string().min(1, "End date is required").optional(),
        feeDueDate: z.string().optional().nullable(),
        feeDueOffsetDays: z.coerce.number().int().min(0).optional(),
        remarks: z.string().optional().nullable(),
      })
    );

    const [existing] = await db
      .select()
      .from(nursingAcademicSchedules)
      .where(eq(nursingAcademicSchedules.id, id))
      .execute();

    if (!existing) return c.json({ error: "Schedule not found" }, 404);

    const offsetDays = input.feeDueOffsetDays !== undefined ? input.feeDueOffsetDays : existing.feeDueOffsetDays;
    const startDate = input.startDate || existing.startDate;
    let feeDueDate = input.feeDueDate;

    if (!feeDueDate && startDate) {
      const start = new Date(startDate + "T00:00:00");
      if (!isNaN(start.getTime())) {
        start.setDate(start.getDate() + offsetDays);
        const yyyy = start.getFullYear();
        const mm = String(start.getMonth() + 1).padStart(2, "0");
        const dd = String(start.getDate()).padStart(2, "0");
        feeDueDate = `${yyyy}-${mm}-${dd}`;
      }
    }

    const [updated] = await db
      .update(nursingAcademicSchedules)
      .set({
        ...(input.batchId ? { batchId: input.batchId } : {}),
        ...(input.academicYear ? { academicYear: input.academicYear } : {}),
        ...(input.semester !== undefined ? { semester: input.semester } : {}),
        ...(input.startDate ? { startDate: input.startDate } : {}),
        ...(input.endDate ? { endDate: input.endDate } : {}),
        feeDueDate: feeDueDate !== undefined ? feeDueDate : existing.feeDueDate,
        ...(input.feeDueOffsetDays !== undefined ? { feeDueOffsetDays: input.feeDueOffsetDays } : {}),
        ...(input.remarks !== undefined ? { remarks: input.remarks } : {}),
      })
      .where(eq(nursingAcademicSchedules.id, id))
      .returning()
      .execute();

    const session = c.get("session");
    await db.insert(nursingAuditLogs).values({
      entity: "nursing_academic_schedules",
      entityId: String(updated.id),
      action: "UPDATE",
      changedBy: session?.user?.id,
      diff: updated,
    }).execute();

    return c.json(updated);
  })

  .delete("/nursing/academic-schedules/:id", async (c) => {
    const id = Number(c.req.param("id"));
    if (!id || isNaN(id)) return c.json({ error: "Invalid ID" }, 400);

    const [deleted] = await db
      .delete(nursingAcademicSchedules)
      .where(eq(nursingAcademicSchedules.id, id))
      .returning()
      .execute();

    if (!deleted) return c.json({ error: "Schedule not found" }, 404);

    return c.json({ success: true, message: "Academic schedule deleted" });
  })

  // -------------------------------------------------------------------------
  // Fee Due Dates Dashboard (Batch-wise & Student-wise)
  // -------------------------------------------------------------------------
  .get("/nursing/fees/due-dashboard", async (c) => {
    const batchIdParam = c.req.query("batchId");
    const pageParam = c.req.query("page");
    const pageSizeParam = c.req.query("pageSize");
    const searchParam = c.req.query("search")?.trim().toLowerCase() || "";
    const dueStatusParam = c.req.query("dueStatus") || "all";
    const feeHeadParam = c.req.query("feeHead") || "all";
    const agingParam = c.req.query("aging") || "all";

    const page = Math.max(1, Number(pageParam) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(pageSizeParam) || 20));

    const batches = await db
      .select({
        id: nursingBatches.id,
        courseId: nursingBatches.courseId,
        courseName: nursingCourses.name,
        courseCode: nursingCourses.code,
        durationYears: nursingCourses.durationYears,
        academicYear: nursingBatches.academicYear,
        section: nursingBatches.section,
        maxSeats: nursingBatches.maxSeats,
        startDate: nursingBatches.startDate,
        endDate: nursingBatches.endDate,
      })
      .from(nursingBatches)
      .leftJoin(nursingCourses, eq(nursingBatches.courseId, nursingCourses.id))
      .execute();

    const students = await db
      .select({
        id: nursingStudents.id,
        applicantId: nursingStudents.applicantId,
        batchId: nursingStudents.batchId,
        enrollmentNo: nursingStudents.enrollmentNo,
        name: nursingStudents.name,
        email: nursingStudents.email,
        phone: nursingStudents.phone,
        status: nursingStudents.status,
        quotaCategory: nursingApplicants.quotaCategory,
      })
      .from(nursingStudents)
      .leftJoin(nursingApplicants, eq(nursingStudents.applicantId, nursingApplicants.id))
      .execute();

    const feeStructures = await db.select().from(nursingFeeStructures).execute();
    const feeTx = await db.select().from(nursingFeeTransactions).where(eq(nursingFeeTransactions.status, "paid")).execute();
    const schedules = await db.select().from(nursingAcademicSchedules).execute();
    const studentFreqs = await db.select().from(nursingStudentFeeFrequencies).execute();

    const todayStr = new Date().toISOString().split("T")[0];
    const todayTs = new Date(todayStr + "T00:00:00").getTime();
    const currentYear = new Date().getFullYear();

    const studentDues = students
      .filter((s) => s.status === "active" && (!batchIdParam || Number(batchIdParam) === 0 || s.batchId === Number(batchIdParam)))
      .map((st) => {
        const batch = batches.find((b) => b.id === st.batchId);
        const courseId = batch?.courseId;
        const durationYears = batch?.durationYears || 4;

        // Parse initial batch start year (e.g. 2024 from "2024-2025" or "2024-08-01")
        const batchStartYear = batch?.academicYear
          ? parseInt(batch.academicYear.split(/[-/]/)[0].trim(), 10)
          : batch?.startDate
            ? parseInt(batch.startDate.slice(0, 4), 10)
            : currentYear;

        const matchQuota = (fsQuota?: string | null, studentQuota?: string | null) => {
          const q1 = (fsQuota || "general").toLowerCase();
          const q2 = (studentQuota || "general").toLowerCase();
          if (q1 === "none" && (q2 === "none" || q2 === "general")) return true;
          if (q2 === "none" && (q1 === "none" || q1 === "general")) return true;
          return q1 === q2;
        };

        const batchAy = batch?.academicYear || "";

        // Find applicable base fee structure for course & quota
        const baseFeeStruct =
          feeStructures.find((fs) => fs.courseId === courseId && (fs.academicYear === batchAy || !batchAy) && matchQuota(fs.quotaCategory, st.quotaCategory)) ||
          feeStructures.find((fs) => fs.courseId === courseId && matchQuota(fs.quotaCategory, st.quotaCategory)) ||
          feeStructures.find((fs) => fs.courseId === courseId && (fs.academicYear === batchAy || !batchAy) && matchQuota(fs.quotaCategory, "general")) ||
          feeStructures.find((fs) => fs.courseId === courseId && matchQuota(fs.quotaCategory, "general")) ||
          feeStructures.find((fs) => fs.courseId === courseId);

        const baseTariffs = baseFeeStruct ? extractMonthlyTariffs(baseFeeStruct) : null;
        const isBaseMonthly = baseFeeStruct?.paymentFrequency === "monthly" || (baseFeeStruct?.feeType || "").toLowerCase().includes("monthly");
        const annualFeeAmount = baseFeeStruct
          ? (isBaseMonthly ? (baseTariffs?.monthlyTotal || 0) * 12 : toNum(baseFeeStruct.totalAmount))
          : 0;

        // Retrieve all schedules configured for this batch, sorted chronologically by semester / start date
        const batchSchedules = schedules
          .filter((sch) => sch.batchId === st.batchId)
          .sort((a, b) => (a.semester || 1) - (b.semester || 1));

        // Total fees collected and concessions recorded for this student across all transactions
        let paidAmount = 0;
        let totalDiscountConcessions = 0;
        const studentTxList = feeTx.filter((tx) => {
          if (tx.studentId !== st.id) return false;
          const parsed = parseRemarks(tx.remarks);
          const isSeatBookingAdvance =
            parsed?.isSeatBookingAdvance ||
            tx.feeType?.toLowerCase().includes("seat booking");
          if (isSeatBookingAdvance) return false;

          const isGeneralReceipt = parsed?.isGeneralReceipt || tx.receiptNumber?.startsWith("RCP-GEN-");
          if (isGeneralReceipt) {
            const cat = (parsed?.category || tx.feeType || "").toLowerCase();
            const items = Array.isArray(parsed?.items) ? parsed.items : [];
            const hasFeeHead =
              cat.includes("tuition") || cat.includes("course") || cat.includes("hostel") || cat.includes("mess") || cat.includes("admission") || cat.includes("exam") ||
              items.some((it: any) => {
                const n = (it.description || it.name || it.category || "").toLowerCase();
                return n.includes("tuition") || n.includes("course") || n.includes("hostel") || n.includes("mess") || n.includes("admission") || n.includes("exam");
              });
            return hasFeeHead;
          }
          return true;
        });
        for (const tx of studentTxList) {
          const parsed = parseRemarks(tx.remarks);
          paidAmount += toNum(tx.amount) + toNum(parsed?.advanceAdjustedAmount);
          if (tx.remarks) {
            if (parsed && Number(parsed.discountAmount) > 0) {
              totalDiscountConcessions += Number(parsed.discountAmount);
            }
          }
        }

        // Build list of terms from initial batch start
        interface TermItem {
          semester: number;
          academicYear: string;
          startDate: string;
          feeDueDate: string;
          expectedFee: number;
        }

        const terms: TermItem[] = [];

        if (batchSchedules.length > 0) {
          batchSchedules.forEach((sch) => {
            const termFs =
              feeStructures.find(
                (fs) =>
                  fs.courseId === courseId &&
                  fs.academicYear === sch.academicYear &&
                  (fs.quotaCategory === (st.quotaCategory || "general") || fs.quotaCategory === "general")
              ) || baseFeeStruct;

            const termTariffs = termFs ? extractMonthlyTariffs(termFs) : null;
            const isTermMonthly = termFs?.paymentFrequency === "monthly" || (termFs?.feeType || "").toLowerCase().includes("monthly");
            const baseAmount = termFs
              ? (isTermMonthly ? (termTariffs?.monthlyTotal || 0) * 12 : toNum(termFs.totalAmount))
              : annualFeeAmount;
            const termAcademicYear = sch.academicYear || getAcademicYear(sch.startDate);

            // Check if student has locked component frequencies for this academic year
            const lockedFreqsForYear = studentFreqs.filter(
              (f) => f.studentId === st.id && f.academicYear === termAcademicYear
            );

            let termFee = baseAmount / 2;
            if (lockedFreqsForYear.length > 0) {
              const termExpectedFromLocked = lockedFreqsForYear.reduce((sum, f) => {
                const count = Number(f.installmentCount || (f.frequencyKey === "monthly" ? 12 : f.frequencyKey === "quarterly" ? 4 : f.frequencyKey === "semester" ? 2 : 1));
                const baseAmt = toNum(f.baseAmount || 0);
                const rawInst = toNum(f.installmentAmount);
                const instAmt = (count > 1 && baseAmt > 0 && rawInst > (baseAmt / count) * 1.5)
                  ? (baseAmt / count)
                  : (rawInst > 0 ? rawInst : (baseAmt > 0 && count > 0 ? baseAmt / count : 0));

                if (f.frequencyKey === "monthly") return sum + (instAmt * 6);
                if (f.frequencyKey === "quarterly") return sum + (instAmt * 2);
                if (f.frequencyKey === "semester") return sum + instAmt;
                if (f.frequencyKey === "one_time") return (sch.semester || 1) === 1 ? sum + instAmt : sum;
                return sum + (instAmt / 2);
              }, 0);
              termFee = termExpectedFromLocked > 0 ? termExpectedFromLocked : (baseAmount / 2);
            } else {
              const isSemesterFreq = termFs?.paymentFrequency === "semester";
              termFee = isSemesterFreq ? baseAmount : baseAmount / 2;
            }

            const sDate = sch.startDate || batch?.startDate || `${batchStartYear}-08-01`;
            const dDate = sch.feeDueDate || sDate;

            terms.push({
              semester: sch.semester || 1,
              academicYear: sch.academicYear,
              startDate: sDate,
              feeDueDate: dDate,
              expectedFee: termFee,
            });
          });
        } else {
          // If no specific schedules have been added yet, synthesize terms based on elapsed years from initial batch start
          const elapsedYears = Math.min(durationYears, Math.max(1, currentYear - batchStartYear + 1));
          for (let y = 0; y < elapsedYears; y++) {
            const yStart = batchStartYear + y;
            const yEnd = yStart + 1;
            const acadYear = `${yStart}-${yEnd}`;
            const sDate = `${yStart}-08-01`;
            const dDate = `${yStart}-08-15`;

            terms.push({
              semester: (y + 1) * 2 - 1,
              academicYear: acadYear,
              startDate: sDate,
              feeDueDate: dDate,
              expectedFee: annualFeeAmount,
            });
          }
        }

        // Build detailed term schedule with per-term status
        let cumulativeExpected = 0;
        const termDetails = terms.map((t) => {
          const dueTs = new Date(t.feeDueDate + "T00:00:00").getTime();
          const isDue = dueTs <= todayTs;
          cumulativeExpected += t.expectedFee;
          const effectiveCumulativeExpected = Math.max(0, cumulativeExpected - totalDiscountConcessions);

          let termStatus: "paid" | "upcoming" | "overdue" = "upcoming";
          let termDaysDiffText = "Scheduled";
          if (paidAmount >= effectiveCumulativeExpected) {
            termStatus = "paid";
            termDaysDiffText = "Paid";
          } else if (isDue) {
            termStatus = "overdue";
            const diffDays = Math.max(1, Math.round((todayTs - dueTs) / (1000 * 60 * 60 * 24)));
            termDaysDiffText = `Overdue by ${diffDays} day${diffDays === 1 ? "" : "s"}`;
          } else {
            const diffDays = Math.round((dueTs - todayTs) / (1000 * 60 * 60 * 24));
            if (diffDays <= 0) {
              termDaysDiffText = "Due Today";
            } else {
              termDaysDiffText = `Due in ${diffDays} day${diffDays === 1 ? "" : "s"}`;
            }
          }

          return {
            semester: t.semester,
            academicYear: t.academicYear,
            startDate: t.startDate,
            feeDueDate: t.feeDueDate,
            expectedFee: t.expectedFee,
            cumulativeExpected: effectiveCumulativeExpected,
            status: termStatus,
            daysDiffText: termDaysDiffText,
          };
        });

        // Collect distinct academic years in chronological order
        const distinctAcademicYears: string[] = [];
        terms.forEach((t) => {
          if (t.academicYear && !distinctAcademicYears.includes(t.academicYear)) {
            distinctAcademicYears.push(t.academicYear);
          }
        });
        if (distinctAcademicYears.length === 0) {
          distinctAcademicYears.push(`${batchStartYear}-${batchStartYear + 1}`);
        }

        // Build yearly component breakdown per academic year
        const yearlyComponentDues = distinctAcademicYears.map((acadYear, yIdx) => {
          const yearNum = yIdx + 1;
          const isFirstYear = yearNum === 1;
          const yearScheduleRows = batchSchedules.filter((schedule) => schedule.academicYear === acadYear);
          const scheduleMonthPlan = inferScheduleMonthPlan(yearScheduleRows);
          const scheduledMonthKeys = scheduleMonthPlan.months.length > 0
            ? scheduleMonthPlan.months
            : getAcademicYearMonths(acadYear);

          // Find fee structure for this specific academic year or fallback to base
          const yearFs =
            feeStructures.find(
              (fs) =>
                fs.courseId === courseId &&
                fs.academicYear === acadYear &&
                matchQuota(fs.quotaCategory, st.quotaCategory)
            ) ||
            feeStructures.find(
              (fs) =>
                fs.courseId === courseId &&
                fs.academicYear === acadYear &&
                matchQuota(fs.quotaCategory, "general")
            ) ||
            baseFeeStruct;

          let yearMasterComps: Array<{ name: string; amount: number; frequency: string; frequencyKey: string }> = [];
          if (yearFs?.componentsConfig) {
            try {
              const parsed = JSON.parse(yearFs.componentsConfig);
              if (Array.isArray(parsed) && parsed.length > 0) {
                yearMasterComps = parsed.map((c: any) => {
                  let cName = (c.name || "").trim();
                  if (cName.toLowerCase() === "tuition fee" || cName.toLowerCase() === "tuition & composite fee") {
                    cName = "Course Fee";
                  }
                  const freqKey = c.selectedFrequencyKey || "annually";
                  let freqLabel = "Annual";
                  if (freqKey === "monthly") freqLabel = "Monthly";
                  else if (freqKey === "quarterly") freqLabel = "Quarterly";
                  else if (freqKey === "semester") freqLabel = "Per-Semester";
                  else if (freqKey === "one_time") freqLabel = "One-Time";

                  return {
                    name: cName,
                    amount: toNum(c.amount),
                    frequency: freqLabel,
                    frequencyKey: freqKey,
                  };
                });
              }
            } catch (e) { }
          }

          if (yearMasterComps.length === 0 && yearFs) {
            const isYearFsMonthly = yearFs.paymentFrequency === "monthly" || (yearFs.feeType || "").toLowerCase().includes("monthly");
            const extractedTariffs = extractMonthlyTariffs(yearFs);
            const courseMonthly = extractedTariffs.monthlyCourseFee;
            const hostelMonthly = extractedTariffs.monthlyHostelFee;
            const messMonthly = extractedTariffs.monthlyMessFee;

            yearMasterComps = [
              {
                name: "Course Fee",
                amount: isYearFsMonthly ? courseMonthly * 12 : (toNum(yearFs.tuitionFee) > 0 ? toNum(yearFs.tuitionFee) : courseMonthly * 12),
                frequency: isYearFsMonthly ? "Monthly" : "Annual",
                frequencyKey: isYearFsMonthly ? "monthly" : "annually",
              },
              { name: "Admission Fee", amount: isFirstYear ? toNum(yearFs.admissionFee) : 0, frequency: "One-Time", frequencyKey: "one_time" },
              { name: "Uniform & Kit Fee", amount: isFirstYear ? toNum(yearFs.uniformFee) : 0, frequency: "One-Time", frequencyKey: "one_time" },
              {
                name: "Hostel Fee",
                amount: hostelMonthly * 12,
                frequency: "Monthly",
                frequencyKey: "monthly",
              },
              {
                name: "Mess Fee",
                amount: messMonthly * 12,
                frequency: "Monthly",
                frequencyKey: "monthly",
              },
              { name: "Examination Fee", amount: toNum(yearFs.examFee), frequency: "Semester", frequencyKey: "semester" },
              { name: "Security Deposit", amount: isFirstYear ? toNum(yearFs.securityDeposit) : 0, frequency: "One-Time", frequencyKey: "one_time" },
              { name: "Library & Misc Fee", amount: toNum(yearFs.miscFee), frequency: "Annual", frequencyKey: "annually" },
            ].filter((c) => c.amount > 0);
          } else if (!isFirstYear) {
            yearMasterComps = yearMasterComps.filter((c) => c.frequencyKey !== "one_time");
          }

          const comps = yearMasterComps.map((comp) => {
            const locked = studentFreqs.find(
              (f) => f.studentId === st.id && f.academicYear === acadYear && f.componentName.toLowerCase() === comp.name.toLowerCase()
            );

            const freqLabel = locked?.frequencyLabel || comp.frequency;
            const freqKey = locked?.frequencyKey || comp.frequencyKey;
            const baseCompAmount = locked && toNum(locked.baseAmount) > 0 ? toNum(locked.baseAmount) : comp.amount;
            const installmentCount = Number(
              locked?.installmentCount ||
              (freqKey === "monthly" ? 12 : freqKey === "quarterly" ? 4 : freqKey === "semester" ? 2 : 1)
            );
            let installmentAmount = toNum(locked?.installmentAmount);
            if (
              locked &&
              installmentCount > 1 &&
              baseCompAmount > 0 &&
              installmentAmount > (baseCompAmount / installmentCount) * 1.5
            ) {
              installmentAmount = baseCompAmount / installmentCount;
            }
            const expectedCompAmount = locked && installmentAmount > 0
              ? Math.round(installmentAmount * installmentCount)
              : baseCompAmount;

            // Collect individual payment records attributed to this component
            let paidForComp = 0;
            const paidByMonth = new Map<string, number>();
            const compPayments: Array<{
              receiptNumber: string;
              paymentDate: string;
              amount: number;
              paymentMode: string;
              targetPeriod: string | null;
              isProportional: boolean;
            }> = [];

            for (const tx of studentTxList) {
              let txTargetAcadYear = getAcademicYear(tx.paymentDate);
              let txTargetPeriod: string | null = null;
              const parsed = tx.remarks ? parseRemarks(tx.remarks) : null;

              if (parsed) {
                if (parsed.academicYear) {
                  txTargetAcadYear = String(parsed.academicYear).trim();
                }
                txTargetPeriod = parsed.periodLabel || (parsed.academicYear ? `AY ${parsed.academicYear}${parsed.billingPeriodValue ? ` • ${parsed.billingPeriodValue}` : ""}` : null);

                const matchesYear = txTargetAcadYear === acadYear || distinctAcademicYears.length === 1;
                const compCat = classifyFeeCategory(comp.name);

                if (parsed.items && Array.isArray(parsed.items) && parsed.items.length > 0) {
                  const item = parsed.items.find(
                    (i: any) => {
                      const iname = String(i.name || i.category || "").toLowerCase().trim();
                      const itemCat = classifyFeeCategory(iname);
                      if (compCat !== "other" && compCat === itemCat) return true;
                      return iname === comp.name.toLowerCase().trim();
                    }
                  );
                  if (item && matchesYear) {
                    const amt = toNum(item.amount);
                    paidForComp += amt;
                    const rawReceiptPeriods: string[] = (
                      Array.isArray(item.selectedMonths) && item.selectedMonths.length > 0
                        ? item.selectedMonths
                        : (Array.isArray(item.coveredMonths) && item.coveredMonths.length > 0
                          ? item.coveredMonths
                          : (Array.isArray(parsed.selectedPeriods) && parsed.selectedPeriods.length > 0
                            ? parsed.selectedPeriods
                            : (parsed.billingPeriodValue ? [parsed.billingPeriodValue] : [])))
                    );

                    const receiptMonthsIso = rawReceiptPeriods
                      .map(normalizeToIsoMonth)
                      .filter(Boolean);

                    const allocations = Array.isArray(item.monthlyAllocations) && item.monthlyAllocations.length > 0
                      ? item.monthlyAllocations.map((a: any) => ({
                          month: normalizeToIsoMonth(String(a.month || "")),
                          amount: toNum(a.amount),
                        }))
                      : splitAmountAcrossMonths(amt, receiptMonthsIso);

                    for (const allocation of allocations) {
                      const month = String(allocation?.month || "");
                      if (!month) continue;
                      paidByMonth.set(month, (paidByMonth.get(month) || 0) + toNum(allocation?.amount));
                    }

                    compPayments.push({
                      receiptNumber: tx.receiptNumber,
                      paymentDate: tx.paymentDate,
                      amount: amt,
                      paymentMode: tx.paymentMode,
                      targetPeriod: item.periodLabel || txTargetPeriod,
                      isProportional: false,
                    });
                  }
                } else {
                  // Legacy receipt without items array
                  const txCat = classifyFeeCategory(tx.feeType || parsed.category || "");
                  if (txCat === compCat && matchesYear) {
                    const amt = toNum(tx.amount);
                    paidForComp += amt;
                    const receiptPeriods: string[] = Array.isArray(parsed.selectedPeriods)
                      ? parsed.selectedPeriods
                      : (parsed.billingPeriodValue ? [parsed.billingPeriodValue] : []);
                    const rawReceiptMonths = Array.isArray(parsed.coveredMonths)
                      ? parsed.coveredMonths.map((m: unknown) => String(m))
                      : expandBillingPeriodsToMonths(
                          String(parsed.academicYear || txTargetAcadYear),
                          String(parsed.billingPeriodType || ""),
                          receiptPeriods,
                          yearScheduleRows
                        );
                    const receiptMonthsIso = rawReceiptMonths.map(normalizeToIsoMonth).filter(Boolean);
                    const allocations = splitAmountAcrossMonths(amt, receiptMonthsIso);
                    for (const allocation of allocations) {
                      const month = String(allocation?.month || "");
                      if (!month) continue;
                      paidByMonth.set(month, (paidByMonth.get(month) || 0) + toNum(allocation?.amount));
                    }
                    compPayments.push({
                      receiptNumber: tx.receiptNumber,
                      paymentDate: tx.paymentDate,
                      amount: amt,
                      paymentMode: tx.paymentMode,
                      targetPeriod: txTargetPeriod,
                      isProportional: false,
                    });
                  }
                }
              }
            }
            paidForComp = Math.round(paidForComp * 100) / 100;

            interface InstallmentPeriod {
              period: string;
              monthKey?: string;
              dueDate: string | null;
              expectedAmount: number;
              paidAmount: number;
              dueAmount: number;
              scheduledBalance: number;
              status: "paid" | "partial" | "due" | "upcoming";
            }
            const installments: InstallmentPeriod[] = [];

            if (freqKey === "one_time") {
              const oneTimeDueDate = yearScheduleRows
                .map((schedule) => schedule.feeDueDate || schedule.startDate)
                .filter(Boolean)
                .sort()[0] || null;
              const isMatured = !oneTimeDueDate || oneTimeDueDate <= todayStr;
              const remaining = Math.max(0, expectedCompAmount - paidForComp);
              installments.push({
                period: `One-Time (Year ${yearNum})`,
                dueDate: oneTimeDueDate,
                expectedAmount: expectedCompAmount,
                paidAmount: Math.min(expectedCompAmount, paidForComp),
                dueAmount: isMatured ? remaining : 0,
                scheduledBalance: isMatured ? 0 : remaining,
                status: paidForComp >= expectedCompAmount
                  ? "paid"
                  : !isMatured
                    ? "upcoming"
                    : paidForComp > 0 ? "partial" : "due",
              });
            } else {
              const expectedAllocations = splitAmountAcrossMonths(expectedCompAmount, scheduledMonthKeys);
              for (const allocation of expectedAllocations) {
                const monthKey = normalizeToIsoMonth(allocation.month);
                const [year, month] = monthKey.split("-");
                const monthNum = Number(month);
                const monthLabel = !isNaN(monthNum) && monthNum >= 1 && monthNum <= 12
                  ? ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][monthNum - 1]
                  : "MON";
                const paid = Math.min(allocation.amount, Math.round((paidByMonth.get(monthKey) || 0) * 100) / 100);
                const remaining = Math.max(0, Math.round((allocation.amount - paid) * 100) / 100);
                const dueDate = scheduleMonthPlan.monthDueDates.get(monthKey) || `${monthKey}-01`;
                const isMatured = dueDate <= todayStr;
                installments.push({
                  period: `${monthLabel}-${(year || "").slice(-2)}`,
                  monthKey,
                  dueDate,
                  expectedAmount: allocation.amount,
                  paidAmount: paid,
                  dueAmount: isMatured ? remaining : 0,
                  scheduledBalance: isMatured ? 0 : remaining,
                  status: paid >= allocation.amount
                    ? "paid"
                    : !isMatured
                      ? "upcoming"
                      : paid > 0 ? "partial" : "due",
                });
              }
            }

            const remainingBalance = Math.max(0, expectedCompAmount - paidForComp);
            const dueAmount = installments.reduce((sum, installment) => sum + installment.dueAmount, 0);
            const scheduledBalance = installments.reduce((sum, installment) => sum + installment.scheduledBalance, 0);
            let compStatus: "paid" | "partial" | "due" | "upcoming" = "due";
            if (remainingBalance <= 0 && expectedCompAmount > 0) {
              compStatus = "paid";
            } else if (dueAmount <= 0 && scheduledBalance > 0) {
              compStatus = "upcoming";
            } else if (paidForComp > 0) {
              compStatus = "partial";
            }

            return {
              name: comp.name,
              frequency: freqLabel,
              frequencyKey: freqKey,
              expectedAmount: expectedCompAmount,
              paidAmount: paidForComp,
              dueAmount,
              scheduledBalance,
              remainingBalance,
              status: compStatus,
              payments: compPayments.sort((a, b) => (a.paymentDate || "").localeCompare(b.paymentDate || "")),
              installments,
            };
          });

          const yearTotalExpected = comps.reduce((sum, c) => sum + c.expectedAmount, 0);
          const yearTotalPaid = comps.reduce((sum, c) => sum + c.paidAmount, 0);
          const yearTotalDue = comps.reduce((sum, c) => sum + c.dueAmount, 0);
          const yearScheduledBalance = comps.reduce((sum, c) => sum + c.scheduledBalance, 0);

          return {
            academicYear: acadYear,
            yearNumber: yearNum,
            totalExpected: yearTotalExpected,
            totalPaid: yearTotalPaid,
            totalDue: yearTotalDue,
            scheduledBalance: yearScheduledBalance,
            components: comps,
          };
        });

        const allFlatComponentDues = yearlyComponentDues.flatMap((y) => y.components);
        const reconciledGrossFee = yearlyComponentDues.reduce((sum, year) => sum + year.totalExpected, 0);
        const reconciledTotalFee = Math.max(0, reconciledGrossFee - totalDiscountConcessions);
        const reconciledCurrentDue = yearlyComponentDues.reduce((sum, year) => sum + year.totalDue, 0);
        const reconciledScheduledBalance = yearlyComponentDues.reduce(
          (sum, year) => sum + year.scheduledBalance,
          0
        );
        const reconciledRemainingBalance = Math.max(0, reconciledTotalFee - paidAmount);

        // Compute Head summaries (Course, Hostel, Mess, Other)
        const headCategories: FeeHeadCategory[] = ["course", "hostel", "mess", "other"];
        const heads: Record<FeeHeadCategory, {
          expected: number;
          paid: number;
          dueNow: number;
          futureScheduled: number;
          status: "paid" | "partial" | "due" | "upcoming";
          overdueMonthsCount: number;
        }> = {
          course: { expected: 0, paid: 0, dueNow: 0, futureScheduled: 0, status: "paid", overdueMonthsCount: 0 },
          hostel: { expected: 0, paid: 0, dueNow: 0, futureScheduled: 0, status: "paid", overdueMonthsCount: 0 },
          mess: { expected: 0, paid: 0, dueNow: 0, futureScheduled: 0, status: "paid", overdueMonthsCount: 0 },
          other: { expected: 0, paid: 0, dueNow: 0, futureScheduled: 0, status: "paid", overdueMonthsCount: 0 },
        };

        allFlatComponentDues.forEach((comp) => {
          const cat = classifyFeeCategory(comp.name);
          heads[cat].expected += comp.expectedAmount;
          heads[cat].paid += comp.paidAmount;
          heads[cat].dueNow += comp.dueAmount;
          heads[cat].futureScheduled += comp.scheduledBalance;
          const overdueInsts = comp.installments.filter((i) => (i.status === "due" || i.status === "partial") && i.dueAmount > 0);
          heads[cat].overdueMonthsCount += overdueInsts.length;
        });

        for (const cat of headCategories) {
          const h = heads[cat];
          if (h.expected === 0) {
            h.status = "upcoming";
          } else if (h.dueNow <= 0 && h.futureScheduled <= 0) {
            h.status = "paid";
          } else if (h.dueNow > 0) {
            h.status = h.paid > 0 ? "partial" : "due";
          } else {
            h.status = "upcoming";
          }
        }

        const unpaidInstallments = allFlatComponentDues
          .flatMap((component) => component.installments)
          .filter((installment) => installment.status !== "paid" && installment.dueDate)
          .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
        const earliestMaturedInstallment = unpaidInstallments.find(
          (installment) => String(installment.dueDate) <= todayStr
        );
        const nextScheduledInstallment = unpaidInstallments.find(
          (installment) => String(installment.dueDate) > todayStr
        );

        let dueStatus: "paid" | "upcoming" | "overdue" = "upcoming";
        let daysDiffText = "Scheduled";
        let overdueAgingDays = 0;
        let overdueAgingCategory: "current" | "1_30" | "31_60" | "61_90" | "90_plus" = "current";

        if (reconciledRemainingBalance <= 0) {
          dueStatus = "paid";
          daysDiffText = "Fully Paid";
          overdueAgingDays = 0;
          overdueAgingCategory = "current";
        } else if (earliestMaturedInstallment) {
          dueStatus = "overdue";
          const dueTs = new Date(`${earliestMaturedInstallment.dueDate}T00:00:00`).getTime();
          const diffDays = Math.max(1, Math.round((todayTs - dueTs) / 86_400_000));
          daysDiffText = `Overdue by ${diffDays} day${diffDays === 1 ? "" : "s"}`;
          overdueAgingDays = diffDays;
          if (diffDays <= 30) overdueAgingCategory = "1_30";
          else if (diffDays <= 60) overdueAgingCategory = "31_60";
          else if (diffDays <= 90) overdueAgingCategory = "61_90";
          else overdueAgingCategory = "90_plus";
        } else if (nextScheduledInstallment) {
          dueStatus = "upcoming";
          const dueTs = new Date(`${nextScheduledInstallment.dueDate}T00:00:00`).getTime();
          const diffDays = Math.max(0, Math.round((dueTs - todayTs) / 86_400_000));
          daysDiffText = diffDays === 0 ? "Due Today" : `Due in ${diffDays} day${diffDays === 1 ? "" : "s"}`;
          overdueAgingDays = 0;
          overdueAgingCategory = "current";
        } else {
          dueStatus = "upcoming";
          daysDiffText = "Scheduled";
          overdueAgingDays = 0;
          overdueAgingCategory = "current";
        }

        // Build compact payment history for this student
        const paymentHistory = studentTxList
          .sort((a, b) => (a.paymentDate || "").localeCompare(b.paymentDate || ""))
          .map((tx) => {
            let components = "";
            let discountAmt = 0;
            let grossAmt = 0;
            let targetPeriod: string | null = null;
            if (tx.remarks) {
              const parsed = parseRemarks(tx.remarks);
              if (parsed) {
                discountAmt = Number(parsed.discountAmount || 0);
                grossAmt = Number(parsed.grossSubtotal || 0);
                const items = parsed.items || [];
                components = items.map((i: any) => i.name).join(", ");
                targetPeriod = parsed.periodLabel || (parsed.academicYear ? `AY ${parsed.academicYear}${parsed.billingPeriodValue ? ` • ${parsed.billingPeriodValue}` : ""}` : null);
              }
            }
            let feeTypeDisplay = tx.feeType || components || "Course Fee";
            if (feeTypeDisplay.toLowerCase().includes("tuition")) {
              feeTypeDisplay = feeTypeDisplay.replace(/tuition/gi, "Course Fee");
            }

            return {
              id: tx.id,
              receiptNumber: tx.receiptNumber,
              paymentDate: tx.paymentDate,
              amount: toNum(tx.amount),
              grossAmount: grossAmt || toNum(tx.amount),
              discountAmount: discountAmt,
              paymentMode: tx.paymentMode,
              feeType: feeTypeDisplay,
              components,
              targetPeriod,
              remarks: tx.remarks,
            };
          });

        return {
          studentId: st.id,
          name: st.name,
          enrollmentNo: st.enrollmentNo,
          email: st.email,
          phone: st.phone,
          batchId: st.batchId,
          batchName: batch ? `${batch.courseName} (${batch.academicYear})` : "N/A",
          courseName: batch?.courseName || "B.Sc Nursing",
          quotaCategory: st.quotaCategory || "general",
          semester: terms[terms.length - 1]?.semester || 1,
          grossFee: reconciledGrossFee,
          totalFee: reconciledTotalFee,
          paidAmount,
          balanceDue: reconciledCurrentDue,
          remainingBalance: reconciledRemainingBalance,
          scheduledBalance: reconciledScheduledBalance,
          totalDiscountConcessions,
          termStartDate: terms[0]?.startDate || batch?.startDate || null,
          feeDueDate: earliestMaturedInstallment?.dueDate || nextScheduledInstallment?.dueDate || null,
          dueStatus,
          daysDiffText,
          overdueAgingDays,
          overdueAgingCategory,
          heads,
          termDetails,
          componentDues: allFlatComponentDues,
          yearlyComponentDues,
          paymentHistory,
        };
      });

    const batchSummaries = batches.map((b) => {
      const batchStudents = studentDues.filter((s) => s.batchId === b.id);
      const batchSchedules = schedules
        .filter((sch) => sch.batchId === b.id)
        .sort((a, b) => (b.semester || 1) - (a.semester || 1));
      const latestSchedule = batchSchedules[0];

      const totalExpected = batchStudents.reduce((sum, s) => sum + s.totalFee, 0);
      const totalCollected = batchStudents.reduce((sum, s) => sum + s.paidAmount, 0);
      const totalBalanceDue = Math.max(0, totalExpected - totalCollected);
      const overdueCount = batchStudents.filter((s) => s.dueStatus === "overdue").length;

      let status: "on_track" | "due_soon" | "overdue" = "on_track";
      if (overdueCount > 0) status = "overdue";
      else if (totalBalanceDue > 0) status = "due_soon";

      return {
        batchId: b.id,
        batchName: `${b.courseName} (${b.academicYear})`,
        courseName: b.courseName,
        academicYear: b.academicYear,
        section: b.section,
        totalStudents: batchStudents.length,
        termStartDate: latestSchedule?.startDate || b.startDate || null,
        termEndDate: latestSchedule?.endDate || b.endDate || null,
        feeDueDate: latestSchedule?.feeDueDate || null,
        totalExpected,
        totalCollected,
        totalBalanceDue,
        overdueCount,
        status,
      };
    });

    // Compute aggregate metrics from ALL student dues (before filtering/pagination)
    const metrics = {
      totalStudents: studentDues.length,
      totalExpected: studentDues.reduce((sum, s) => sum + s.totalFee, 0),
      totalCollected: studentDues.reduce((sum, s) => sum + s.paidAmount, 0),
      totalBalanceDue: studentDues.reduce((sum, s) => sum + s.balanceDue, 0),
      overdueCount: studentDues.filter((s) => s.dueStatus === "overdue").length,
      byHead: {
        course: {
          expected: studentDues.reduce((sum, s) => sum + s.heads.course.expected, 0),
          collected: studentDues.reduce((sum, s) => sum + s.heads.course.paid, 0),
          due: studentDues.reduce((sum, s) => sum + s.heads.course.dueNow, 0),
          overdueCount: studentDues.filter((s) => s.heads.course.dueNow > 0).length,
        },
        hostel: {
          expected: studentDues.reduce((sum, s) => sum + s.heads.hostel.expected, 0),
          collected: studentDues.reduce((sum, s) => sum + s.heads.hostel.paid, 0),
          due: studentDues.reduce((sum, s) => sum + s.heads.hostel.dueNow, 0),
          overdueCount: studentDues.filter((s) => s.heads.hostel.dueNow > 0).length,
        },
        mess: {
          expected: studentDues.reduce((sum, s) => sum + s.heads.mess.expected, 0),
          collected: studentDues.reduce((sum, s) => sum + s.heads.mess.paid, 0),
          due: studentDues.reduce((sum, s) => sum + s.heads.mess.dueNow, 0),
          overdueCount: studentDues.filter((s) => s.heads.mess.dueNow > 0).length,
        },
        other: {
          expected: studentDues.reduce((sum, s) => sum + s.heads.other.expected, 0),
          collected: studentDues.reduce((sum, s) => sum + s.heads.other.paid, 0),
          due: studentDues.reduce((sum, s) => sum + s.heads.other.dueNow, 0),
          overdueCount: studentDues.filter((s) => s.heads.other.dueNow > 0).length,
        },
      },
    };

    // Apply search, fee head, due-status, and aging filters
    let filteredDues = studentDues;
    if (searchParam) {
      filteredDues = filteredDues.filter((s) =>
        s.name.toLowerCase().includes(searchParam) ||
        s.enrollmentNo.toLowerCase().includes(searchParam) ||
        s.batchName.toLowerCase().includes(searchParam) ||
        s.courseName.toLowerCase().includes(searchParam) ||
        (s.phone && s.phone.includes(searchParam))
      );
    }
    if (dueStatusParam !== "all") {
      filteredDues = filteredDues.filter((s) => s.dueStatus === dueStatusParam);
    }
    if (feeHeadParam !== "all") {
      if (feeHeadParam === "course") {
        filteredDues = filteredDues.filter((s) => s.heads.course.dueNow > 0);
      } else if (feeHeadParam === "hostel") {
        filteredDues = filteredDues.filter((s) => s.heads.hostel.dueNow > 0);
      } else if (feeHeadParam === "mess") {
        filteredDues = filteredDues.filter((s) => s.heads.mess.dueNow > 0);
      } else if (feeHeadParam === "other") {
        filteredDues = filteredDues.filter((s) => s.heads.other.dueNow > 0);
      }
    }
    if (agingParam !== "all") {
      if (agingParam === "overdue_all") {
        filteredDues = filteredDues.filter((s) => s.overdueAgingDays > 0);
      } else if (agingParam === "current") {
        filteredDues = filteredDues.filter((s) => s.overdueAgingDays === 0);
      } else {
        filteredDues = filteredDues.filter((s) => s.overdueAgingCategory === agingParam);
      }
    }

    const sortBy = c.req.query("sortBy");
    const sortColumns = [
      "enrollmentNo",
      "name",
      "batchName",
      "totalFee",
      "paidAmount",
      "balanceDue",
      "feeDueDate",
      "dueStatus",
      "courseDue",
      "hostelDue",
      "messDue",
      "overdueAgingDays",
    ] as const;

    if (sortBy && sortColumns.includes(sortBy as typeof sortColumns[number])) {
      const column = sortBy as typeof sortColumns[number];
      const direction = c.req.query("sortDirection") === "desc" ? -1 : 1;
      filteredDues = [...filteredDues].sort((a, b) => {
        if (column === "feeDueDate") {
          if (!a.feeDueDate && b.feeDueDate) return 1;
          if (a.feeDueDate && !b.feeDueDate) return -1;
        }
        if (column === "courseDue") {
          return direction * (a.heads.course.dueNow - b.heads.course.dueNow) || a.studentId - b.studentId;
        }
        if (column === "hostelDue") {
          return direction * (a.heads.hostel.dueNow - b.heads.hostel.dueNow) || a.studentId - b.studentId;
        }
        if (column === "messDue") {
          return direction * (a.heads.mess.dueNow - b.heads.mess.dueNow) || a.studentId - b.studentId;
        }
        if (column === "overdueAgingDays") {
          return direction * (a.overdueAgingDays - b.overdueAgingDays) || a.studentId - b.studentId;
        }
        const numeric = ["totalFee", "paidAmount", "balanceDue"].includes(column);
        const comparison = numeric
          ? toNum(a[column as keyof typeof a]) - toNum(b[column as keyof typeof b])
          : String(a[column as keyof typeof a] || "").localeCompare(String(b[column as keyof typeof b] || ""), undefined, { numeric: true, sensitivity: "base" });
        const quotaComparison = column === "batchName" && comparison === 0
          ? a.quotaCategory.localeCompare(b.quotaCategory)
          : 0;
        return direction * (comparison || quotaComparison) || a.studentId - b.studentId;
      });
    }

    const totalRecords = filteredDues.length;
    const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
    const safePage = Math.min(page, totalPages);
    const offset = (safePage - 1) * pageSize;
    const paginatedDues = filteredDues.slice(offset, offset + pageSize);

    return c.json({
      batchSummaries,
      studentDues: paginatedDues,
      pagination: {
        page: safePage,
        pageSize,
        totalRecords,
        totalPages,
      },
      metrics,
    });
  })

  // -------------------------------------------------------------------------
  // -------------------------------------------------------------------------
  // Report 1: Daily Income & Expenses Report
  // -------------------------------------------------------------------------
  .get("/nursing/reports/daily-income-expenses", async (c) => {
    try {
      const startDate = c.req.query("startDate") || new Date().toISOString().split("T")[0];
      const endDate = c.req.query("endDate") || startDate;
      const paymentMode = (c.req.query("paymentMode") || "all").toLowerCase();
      const search = (c.req.query("search") || "").trim().toLowerCase();

      // 1. Fetch Income Rows from nursingFeeTransactions
      const feeTxRows = await db
        .select({
          id: nursingFeeTransactions.id,
          invoiceNo: nursingFeeTransactions.invoiceNo,
          receiptNumber: nursingFeeTransactions.receiptNumber,
          feeType: nursingFeeTransactions.feeType,
          paymentFrequency: nursingFeeTransactions.paymentFrequency,
          amount: nursingFeeTransactions.amount,
          paymentMode: nursingFeeTransactions.paymentMode,
          paymentDate: nursingFeeTransactions.paymentDate,
          status: nursingFeeTransactions.status,
          remarks: nursingFeeTransactions.remarks,
          studentName: sql<string>`COALESCE(${nursingStudents.name}, ${nursingApplicants.name}, 'Direct Payee')`,
          enrollmentNo: sql<string>`COALESCE(${nursingStudents.enrollmentNo}, ${nursingApplicants.applicationNo}, '-')`,
        })
        .from(nursingFeeTransactions)
        .leftJoin(nursingStudents, eq(nursingFeeTransactions.studentId, nursingStudents.id))
        .leftJoin(nursingApplicants, eq(nursingFeeTransactions.applicantId, nursingApplicants.id))
        .where(
          and(
            gte(nursingFeeTransactions.paymentDate, startDate),
            lte(nursingFeeTransactions.paymentDate, endDate),
            ne(nursingFeeTransactions.status, "refunded")
          )
        )
        .orderBy(desc(nursingFeeTransactions.id))
        .execute();

      let incomeFiltered = feeTxRows;
      if (paymentMode !== "all") {
        incomeFiltered = incomeFiltered.filter((r) => (r.paymentMode || "").toLowerCase() === paymentMode);
      }
      if (search) {
        incomeFiltered = incomeFiltered.filter(
          (r) =>
            (r.studentName || "").toLowerCase().includes(search) ||
            (r.enrollmentNo || "").toLowerCase().includes(search) ||
            (r.receiptNumber || "").toLowerCase().includes(search) ||
            (r.feeType || "").toLowerCase().includes(search)
        );
      }

      // 2. Fetch Expense Rows from dailyExpenditures where category = 'ACON'
      const aconExpenses = await db
        .select({
          id: dailyExpenditures.id,
          reportId: dailyExpenditures.reportId,
          category: dailyExpenditures.category,
          details: dailyExpenditures.details,
          amount: dailyExpenditures.amount,
          narration: dailyExpenditures.narration,
          reportDate: dailyClosingReports.reportDate,
        })
        .from(dailyExpenditures)
        .innerJoin(dailyClosingReports, eq(dailyExpenditures.reportId, dailyClosingReports.id))
        .where(
          and(
            gte(dailyClosingReports.reportDate, startDate),
            lte(dailyClosingReports.reportDate, endDate),
            sql`UPPER(${dailyExpenditures.category}) = 'ACON'`
          )
        )
        .orderBy(desc(dailyClosingReports.reportDate), desc(dailyExpenditures.id))
        .execute();

      let expenseFiltered = aconExpenses.map((r) => {
        const voucherMatch = (r.details || "").match(/\[Voucher:\s*([^\]]+)\]/i);
        const voucherNo = voucherMatch ? voucherMatch[1] : `EXP-${r.id}`;
        const payee = (r.details || "").replace(/\[Voucher:\s*[^\]]+\]/i, "").trim() || r.details || "ACON Expense";

        return {
          id: `EXP-${r.id}`,
          voucherNo,
          category: r.category || "ACON",
          payee,
          amount: r.amount || "0",
          paymentMode: "cash",
          paymentDate: r.reportDate || "",
          referenceNumber: voucherMatch ? voucherMatch[1] : "",
          notes: r.narration || r.details || "",
        };
      });

      if (paymentMode !== "all") {
        expenseFiltered = expenseFiltered.filter((r) => (r.paymentMode || "").toLowerCase() === paymentMode);
      }
      if (search) {
        expenseFiltered = expenseFiltered.filter(
          (r) =>
            (r.payee || "").toLowerCase().includes(search) ||
            (r.voucherNo || "").toLowerCase().includes(search) ||
            (r.notes || "").toLowerCase().includes(search) ||
            (r.category || "").toLowerCase().includes(search)
        );
      }

      // Aggregate summary metrics
      const totalIncome = incomeFiltered.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);
      const totalExpenses = expenseFiltered.reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);
      const netCashflow = totalIncome - totalExpenses;

      const cashIncome = incomeFiltered.filter((r) => (r.paymentMode || "").toLowerCase() === "cash").reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);
      const bankIncome = totalIncome - cashIncome;
      const cashExpenses = expenseFiltered.filter((r) => (r.paymentMode || "").toLowerCase() === "cash").reduce((sum, r) => sum + (parseFloat(r.amount) || 0), 0);
      const bankExpenses = totalExpenses - cashExpenses;

      return c.json({
        startDate,
        endDate,
        summary: {
          totalIncome,
          totalExpenses,
          netCashflow,
          cashIncome,
          bankIncome,
          cashExpenses,
          bankExpenses,
          incomeCount: incomeFiltered.length,
          expenseCount: expenseFiltered.length,
        },
        incomeRows: incomeFiltered,
        expenseRows: expenseFiltered,
      });
    } catch (err: any) {
      console.error("Error in GET /nursing/reports/daily-income-expenses:", err);
      return c.json({ error: "Failed to generate daily income & expenses report: " + err.message }, 500);
    }
  })

  // -------------------------------------------------------------------------
  // College Expense Vouchers (ACON entries from Daily Closing)
  // -------------------------------------------------------------------------
  .get("/nursing/college-expenses", async (c) => {
    const page = Math.max(1, Number(c.req.query("page")) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(c.req.query("pageSize")) || 20));
    const search = (c.req.query("search") || "").trim().toLowerCase();
    const startDate = c.req.query("startDate") || "";
    const endDate = c.req.query("endDate") || "";

    const rows = await db
      .select({
        id: dailyExpenditures.id,
        reportId: dailyExpenditures.reportId,
        reportDate: dailyClosingReports.reportDate,
        reportStatus: dailyClosingReports.status,
        category: dailyExpenditures.category,
        details: dailyExpenditures.details,
        amount: dailyExpenditures.amount,
        narration: dailyExpenditures.narration,
      })
      .from(dailyExpenditures)
      .innerJoin(dailyClosingReports, eq(dailyExpenditures.reportId, dailyClosingReports.id))
      .where(sql`UPPER(${dailyExpenditures.category}) = 'ACON'`)
      .orderBy(desc(dailyClosingReports.reportDate), desc(dailyExpenditures.id))
      .execute();

    const referralPayments = await db
      .select({
        id: nursingReferrerPayments.id,
        voucherNo: nursingReferrerPayments.voucherNo,
        paymentMode: nursingReferrerPayments.paymentMode,
        referenceNumber: nursingReferrerPayments.referenceNumber,
        referrerName: nursingReferrers.name,
      })
      .from(nursingReferrerPayments)
      .innerJoin(nursingReferrers, eq(nursingReferrerPayments.referrerId, nursingReferrers.id))
      .execute();

    const referralAllocations = await db
      .select({
        id: nursingReferrerPaymentAllocations.id,
        paymentId: nursingReferrerPaymentAllocations.paymentId,
        amount: nursingReferrerPaymentAllocations.amount,
        notes: nursingReferrerPaymentAllocations.notes,
        studentName: nursingStudents.name,
        studentEnrollmentNo: nursingStudents.enrollmentNo,
        applicantName: nursingApplicants.name,
        applicantApplicationNo: nursingApplicants.applicationNo,
      })
      .from(nursingReferrerPaymentAllocations)
      .leftJoin(nursingStudents, eq(nursingReferrerPaymentAllocations.studentId, nursingStudents.id))
      .leftJoin(nursingApplicants, eq(nursingReferrerPaymentAllocations.applicantId, nursingApplicants.id))
      .execute();

    const referralPaymentsByVoucher = new Map(
      referralPayments.map((payment) => [payment.voucherNo.trim().toUpperCase(), payment])
    );

    let filtered = rows.map((row) => {
      const voucherMatch = (row.details || "").match(/\[Voucher:\s*([^\]]+)\]/i);
      const voucherNo = voucherMatch ? voucherMatch[1] : `EXP-${row.id}`;
      const referralPayment = referralPaymentsByVoucher.get(voucherNo.trim().toUpperCase());
      return {
        ...row,
        voucherNo,
        payee: (row.details || "").replace(/\[Voucher:\s*[^\]]+\]/i, "").trim() || "ACON Expense",
        source: referralPayment ? "referrer_payout" as const : "daily_closing" as const,
        status: referralPayment ? "submitted" as const : row.reportStatus,
        referrerPaymentId: referralPayment?.id || null,
        referrerName: referralPayment?.referrerName || null,
        paymentMode: referralPayment?.paymentMode || "cash",
        referenceNumber: referralPayment?.referenceNumber || null,
        allocations: referralPayment
          ? referralAllocations
              .filter((allocation) => allocation.paymentId === referralPayment.id)
              .map((allocation) => ({
                id: allocation.id,
                candidateName: allocation.studentName || allocation.applicantName || "Unknown candidate",
                candidateNo: allocation.studentEnrollmentNo || allocation.applicantApplicationNo || "—",
                candidateType: allocation.studentName ? "student" as const : "applicant" as const,
                amount: allocation.amount,
                notes: allocation.notes,
              }))
          : [],
      };
    });

    if (startDate) filtered = filtered.filter((row) => row.reportDate >= startDate);
    if (endDate) filtered = filtered.filter((row) => row.reportDate <= endDate);
    if (search) {
      filtered = filtered.filter((row) =>
        row.voucherNo.toLowerCase().includes(search) ||
        row.payee.toLowerCase().includes(search) ||
        (row.referrerName || "").toLowerCase().includes(search) ||
        row.allocations.some((allocation) =>
          allocation.candidateName.toLowerCase().includes(search) ||
          allocation.candidateNo.toLowerCase().includes(search)
        ) ||
        (row.narration || "").toLowerCase().includes(search)
      );
    }

    const totalRecords = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
    const safePage = Math.min(page, totalPages);
    const sortBy = c.req.query("sortBy");
    const sortColumns = ["reportDate", "voucherNo", "payee", "narration", "amount", "status"] as const;
    if (sortBy && sortColumns.includes(sortBy as typeof sortColumns[number])) {
      const column = sortBy as typeof sortColumns[number];
      const direction = c.req.query("sortDirection") === "desc" ? -1 : 1;
      filtered.sort((a, b) => {
        const comparison = column === "amount"
          ? toNum(a.amount) - toNum(b.amount)
          : String(a[column] || "").localeCompare(String(b[column] || ""), undefined, { numeric: true, sensitivity: "base" });
        return direction * comparison || b.reportDate.localeCompare(a.reportDate) || b.id - a.id;
      });
    }
    const data = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

    return c.json({
      data,
      pagination: { page: safePage, pageSize, totalRecords, totalPages },
      summary: {
        totalAmount: filtered.reduce((sum, row) => sum + toNum(row.amount), 0),
        voucherCount: totalRecords,
      },
    });
  })

  .put("/nursing/college-expenses/:id", requireAdmin, async (c) => {
    const id = Number(c.req.param("id"));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: "Invalid expense voucher ID" }, 400);

    const input = await jsonBody(c, z.object({
      payee: z.string().trim().min(1, "Payee / details is required"),
      amount: z.coerce.number().positive("Amount must be greater than 0"),
      narration: z.string().trim().optional().nullable(),
    }));
    const session = c.get("session");

    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(dailyExpenditures)
        .where(and(eq(dailyExpenditures.id, id), sql`UPPER(${dailyExpenditures.category}) = 'ACON'`))
        .execute();
      if (!existing) return null;

      const voucherMatch = (existing.details || "").match(/\[Voucher:\s*([^\]]+)\]/i);
      const details = voucherMatch ? `${input.payee} [Voucher: ${voucherMatch[1]}]` : input.payee;
      const amountDelta = input.amount - toNum(existing.amount);

      const [updated] = await tx
        .update(dailyExpenditures)
        .set({ details, amount: input.amount.toFixed(2), narration: input.narration || null })
        .where(eq(dailyExpenditures.id, id))
        .returning()
        .execute();

      if (amountDelta !== 0) {
        await tx
          .update(dailyClosingReports)
          .set({
            totalExpenditure: sql`${dailyClosingReports.totalExpenditure} + ${amountDelta}`,
            closingBalance: sql`${dailyClosingReports.closingBalance} - ${amountDelta}`,
            updatedAt: new Date(),
          })
          .where(eq(dailyClosingReports.id, existing.reportId))
          .execute();
      }

      await tx.insert(nursingAuditLogs).values({
        entity: "daily_expenditures",
        entityId: String(id),
        action: "UPDATE_COLLEGE_EXPENSE_VOUCHER",
        changedBy: session?.user?.id,
        diff: { before: existing, after: updated },
      }).execute();

      return updated;
    });

    if (!result) return c.json({ error: "College expense voucher not found" }, 404);
    return c.json(result);
  })

  .delete("/nursing/college-expenses/:id", requireAdmin, async (c) => {
    const id = Number(c.req.param("id"));
    if (!Number.isInteger(id) || id <= 0) return c.json({ error: "Invalid expense voucher ID" }, 400);
    const session = c.get("session");

    const deleted = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(dailyExpenditures)
        .where(and(eq(dailyExpenditures.id, id), sql`UPPER(${dailyExpenditures.category}) = 'ACON'`))
        .execute();
      if (!existing) return null;

      await tx.delete(dailyExpenditures).where(eq(dailyExpenditures.id, id)).execute();
      const amount = toNum(existing.amount);
      await tx
        .update(dailyClosingReports)
        .set({
          totalExpenditure: sql`${dailyClosingReports.totalExpenditure} - ${amount}`,
          closingBalance: sql`${dailyClosingReports.closingBalance} + ${amount}`,
          updatedAt: new Date(),
        })
        .where(eq(dailyClosingReports.id, existing.reportId))
        .execute();

      await tx.insert(nursingAuditLogs).values({
        entity: "daily_expenditures",
        entityId: String(id),
        action: "DELETE_COLLEGE_EXPENSE_VOUCHER",
        changedBy: session?.user?.id,
        diff: existing,
      }).execute();

      return existing;
    });

    if (!deleted) return c.json({ error: "College expense voucher not found" }, 404);
    return c.json({ message: "College expense voucher deleted successfully" });
  })

  // -------------------------------------------------------------------------
  // Report 2: Due Report Student Wise
  // -------------------------------------------------------------------------
  .get("/nursing/reports/due-student-wise", async (c) => {
    try {
      const courseId = c.req.query("courseId");
      const batchId = c.req.query("batchId");
      const academicYear = c.req.query("academicYear");
      const quotaCategory = c.req.query("quotaCategory");
      const search = (c.req.query("search") || "").trim().toLowerCase();
      const dueStatus = (c.req.query("dueStatus") || "all").toLowerCase();

      // Fetch all active students with course & batch info
      const studentRows = await db
        .select({
          id: nursingStudents.id,
          applicantId: nursingStudents.applicantId,
          enrollmentNo: nursingStudents.enrollmentNo,
          name: nursingStudents.name,
          phone: nursingStudents.phone,
          fatherName: nursingStudents.fatherName,
          status: nursingStudents.status,
          batchId: nursingStudents.batchId,
          section: nursingBatches.section,
          academicYear: nursingBatches.academicYear,
          courseId: nursingBatches.courseId,
          courseName: nursingCourses.name,
          seatBookingAmount: nursingApplicants.seatBookingAmount,
          seatBookingStatus: nursingApplicants.seatBookingStatus,
          quotaCategory: nursingApplicants.quotaCategory,
        })
        .from(nursingStudents)
        .innerJoin(nursingBatches, eq(nursingStudents.batchId, nursingBatches.id))
        .innerJoin(nursingCourses, eq(nursingBatches.courseId, nursingCourses.id))
        .leftJoin(nursingApplicants, eq(nursingStudents.applicantId, nursingApplicants.id))
        .execute();

      // Fetch fee structures & fee transactions
      const feeStructures = await db.select().from(nursingFeeStructures).execute();
      const feeTransactions = await db.select().from(nursingFeeTransactions).where(ne(nursingFeeTransactions.status, "refunded")).execute();

      const result = studentRows.map((st) => {
        const quota = st.quotaCategory || "general";
        const acYear = st.academicYear || "2025-2026";
        const fs =
          feeStructures.find(
            (f) =>
              f.courseId === st.courseId &&
              f.academicYear === acYear &&
              (f.quotaCategory || "general").toLowerCase() === quota.toLowerCase()
          ) ||
          feeStructures.find(
            (f) => f.courseId === st.courseId && f.academicYear === acYear
          ) ||
          feeStructures.find((f) => f.courseId === st.courseId);

        const demandedFee = fs ? (parseFloat(fs.totalAmount) || 0) : 0;
        const txs = feeTransactions.filter((t) => t.studentId === st.id);
        const totalPaid = txs.reduce((sum, t) => sum + (parseFloat(t.amount) || 0), 0);
        const isAdvanceAdjusted = st.seatBookingStatus === "adjusted";
        const advanceAmt = isAdvanceAdjusted ? (parseFloat(st.seatBookingAmount || "0") || 0) : 0;

        const balanceDue = Math.max(0, demandedFee - totalPaid);
        let status: "paid" | "partial" | "unpaid" = "unpaid";
        if (balanceDue <= 0 && demandedFee > 0) status = "paid";
        else if (totalPaid > 0) status = "partial";

        return {
          id: st.id,
          enrollmentNo: st.enrollmentNo || "",
          name: st.name || "",
          phone: st.phone || "",
          fatherName: st.fatherName || "",
          courseId: st.courseId,
          courseName: st.courseName || "",
          batchId: st.batchId,
          batchName: st.section ? `${acYear} (${st.section})` : acYear,
          academicYear: acYear,
          quotaCategory: quota,
          demandedFee,
          totalPaid,
          advanceAmt,
          balanceDue,
          status,
          lastPaymentDate: txs.length > 0 ? txs[0].paymentDate : null,
        };
      });

      let filtered = result;
      if (courseId && !isNaN(Number(courseId))) {
        filtered = filtered.filter((r) => r.courseId === Number(courseId));
      }
      if (batchId && !isNaN(Number(batchId))) {
        filtered = filtered.filter((r) => r.batchId === Number(batchId));
      }
      if (academicYear) {
        filtered = filtered.filter((r) => r.academicYear === academicYear);
      }
      if (quotaCategory && quotaCategory !== "all") {
        filtered = filtered.filter(
          (r) => (r.quotaCategory || "").toLowerCase() === quotaCategory.toLowerCase()
        );
      }
      if (dueStatus !== "all") {
        filtered = filtered.filter((r) => r.status === dueStatus);
      }
      if (search) {
        filtered = filtered.filter(
          (r) =>
            (r.name || "").toLowerCase().includes(search) ||
            (r.enrollmentNo || "").toLowerCase().includes(search) ||
            (r.phone || "").toLowerCase().includes(search)
        );
      }

      const totalStudents = filtered.length;
      const totalDemanded = filtered.reduce((sum, r) => sum + r.demandedFee, 0);
      const totalCollected = filtered.reduce((sum, r) => sum + r.totalPaid, 0);
      const totalOutstandingDues = filtered.reduce((sum, r) => sum + r.balanceDue, 0);
      const paidCount = filtered.filter((r) => r.status === "paid").length;
      const partialCount = filtered.filter((r) => r.status === "partial").length;
      const unpaidCount = filtered.filter((r) => r.status === "unpaid").length;

      return c.json({
        students: filtered,
        summary: {
          totalStudents,
          totalDemanded,
          totalCollected,
          totalOutstandingDues,
          paidCount,
          partialCount,
          unpaidCount,
        },
      });
    } catch (err: any) {
      console.error("Error in GET /nursing/reports/due-student-wise:", err);
      return c.json({ error: "Failed to generate student due report: " + err.message }, 500);
    }
  })

  // -------------------------------------------------------------------------
  // Report 3: Due Report Periodic (Monthly / Quarterly / Annually) with Drill Down
  // -------------------------------------------------------------------------
  .get("/nursing/reports/due-monthly-wise", async (c) => {
    try {
      const academicYear = c.req.query("academicYear") || "2025-2026";
      const courseId = c.req.query("courseId");
      const frequency = (c.req.query("frequency") || "monthly").toLowerCase();

      // Fetch students with batch and course details
      const studentRows = (await db
        .select({
          id: nursingStudents.id,
          name: nursingStudents.name,
          enrollmentNo: nursingStudents.enrollmentNo,
          phone: nursingStudents.phone,
          status: nursingStudents.status,
          batchId: nursingStudents.batchId,
          section: nursingBatches.section,
          courseId: nursingBatches.courseId,
          courseName: nursingCourses.name,
          academicYear: nursingBatches.academicYear,
          quotaCategory: nursingApplicants.quotaCategory,
        })
        .from(nursingStudents)
        .innerJoin(nursingBatches, eq(nursingStudents.batchId, nursingBatches.id))
        .innerJoin(nursingCourses, eq(nursingBatches.courseId, nursingCourses.id))
        .leftJoin(nursingApplicants, eq(nursingStudents.applicantId, nursingApplicants.id))
        .execute()) || [];

      const scheduleRows = (await db
        .select()
        .from(nursingAcademicSchedules)
        .where(eq(nursingAcademicSchedules.academicYear, academicYear))
        .execute()) || [];
      const scheduledBatchIds = new Set(scheduleRows.map((schedule) => schedule.batchId));

      let targetStudents = studentRows.filter((student) =>
        student.batchId !== null && scheduledBatchIds.has(student.batchId)
      );
      if (courseId && !isNaN(Number(courseId))) {
        targetStudents = targetStudents.filter((s) => s && s.courseId === Number(courseId));
      }

      const feeTransactions = (await db
        .select()
        .from(nursingFeeTransactions)
        .where(ne(nursingFeeTransactions.status, "refunded"))
        .execute()) || [];

      const feeStructures = (await db
        .select()
        .from(nursingFeeStructures)
        .where(eq(nursingFeeStructures.academicYear, academicYear))
        .execute()) || [];

      interface PeriodDef {
        key: string;
        name: string;
        monthKeys: string[];
      }

      let periods: PeriodDef[] = [];
      const scheduledMonths = Array.from(new Set(
        Array.from(scheduledBatchIds).flatMap((batchId) =>
          inferScheduleMonthPlan(scheduleRows.filter((schedule) => schedule.batchId === batchId)).months
        )
      )).sort();

      if (frequency === "quarterly") {
        for (let index = 0; index < scheduledMonths.length; index += 3) {
          const monthKeys = scheduledMonths.slice(index, index + 3);
          const first = monthKeys[0];
          const last = monthKeys[monthKeys.length - 1];
          periods.push({
            key: `Q${periods.length + 1}`,
            name: `Q${periods.length + 1} (${first} - ${last})`,
            monthKeys,
          });
        }
      } else if (frequency === "annually") {
        periods = [
          {
            key: "ANNUAL",
            name: scheduledMonths.length > 0
              ? `Annual Schedule (${scheduledMonths[0]} - ${scheduledMonths[scheduledMonths.length - 1]})`
              : `Annual Schedule (${academicYear})`,
            monthKeys: scheduledMonths,
          },
        ];
      } else {
        periods = scheduledMonths.map((monthKey) => {
          const [year, month] = monthKey.split("-").map(Number);
          return {
            key: monthKey,
            name: new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en-US", {
              month: "long",
              year: "numeric",
              timeZone: "UTC",
            }),
            monthKeys: [monthKey],
          };
        });
      }

      // Group target students by batch
      type TargetStudent = typeof targetStudents[number];
      const batchesMap = new Map<number, { batchId: number; batchName: string; courseName: string; students: TargetStudent[] }>();

      for (const st of targetStudents) {
        if (!st) continue;
        const bId = st.batchId || 0;
        if (!batchesMap.has(bId)) {
          batchesMap.set(bId, {
            batchId: bId,
            batchName: st.academicYear ? `${st.academicYear}${st.section ? ` (${st.section})` : ""}` : "Batch",
            courseName: st.courseName || "Course",
            students: [],
          });
        }
        batchesMap.get(bId)!.students.push(st);
      }

      // Calculate total demanded fee for each student for full year
      const studentYearDemanded = new Map<number, number>();
      const studentMonthlyDemanded = new Map<number, Map<string, number>>();
      for (const st of targetStudents) {
        if (!st || !st.id) continue;
        const quota = (st.quotaCategory || "general").toLowerCase();
        const fs =
          feeStructures.find(
            (f) =>
              f &&
              f.courseId === st.courseId &&
              (f.academicYear || "").toLowerCase() === (academicYear || "").toLowerCase() &&
              (f.quotaCategory || "general").toLowerCase() === quota
          ) ||
          feeStructures.find(
            (f) =>
              f &&
              f.courseId === st.courseId &&
              (f.academicYear || "").toLowerCase() === (academicYear || "").toLowerCase()
          ) ||
          feeStructures.find((f) => f && f.courseId === st.courseId);

        const annualDemand = fs ? (parseFloat(fs.totalAmount || "0") || 0) : 0;
        studentYearDemanded.set(st.id, annualDemand);
        const batchScheduleRows = scheduleRows.filter((schedule) => schedule.batchId === st.batchId);
        const batchMonths = inferScheduleMonthPlan(batchScheduleRows).months;
        studentMonthlyDemanded.set(
          st.id,
          new Map(splitAmountAcrossMonths(annualDemand, batchMonths).map((allocation) => [allocation.month, allocation.amount]))
        );
      }

      const targetStudentById = new Map(targetStudents.map((student) => [student.id, student]));
      const studentPaidByMonth = new Map<number, Map<string, number>>();
      const receiptMonthsById = new Map<number, string[]>();
      for (const tx of feeTransactions) {
        if (!tx.studentId) continue;
        const student = targetStudentById.get(tx.studentId);
        if (!student) continue;
        const parsed = parseRemarks(tx.remarks);
        if (parsed?.academicYear && String(parsed.academicYear) !== academicYear) continue;
        const batchScheduleRows = scheduleRows.filter((schedule) => schedule.batchId === student.batchId);
        const selectedPeriods: string[] = Array.isArray(parsed?.selectedPeriods)
          ? parsed.selectedPeriods.map((period: unknown) => String(period))
          : (parsed?.billingPeriodValue ? [String(parsed.billingPeriodValue)] : []);
        let receiptMonths = Array.isArray(parsed?.coveredMonths)
          ? parsed.coveredMonths.map((month: unknown) => String(month)).filter(Boolean)
          : expandBillingPeriodsToMonths(
              academicYear,
              String(parsed?.billingPeriodType || ""),
              selectedPeriods,
              batchScheduleRows
            );
        if (receiptMonths.length === 0) {
          const paymentMonth = String(tx.paymentDate || "").slice(0, 7);
          const scheduledForBatch = inferScheduleMonthPlan(batchScheduleRows).months;
          receiptMonths = scheduledForBatch.includes(paymentMonth) ? [paymentMonth] : [];
        }
        receiptMonthsById.set(tx.id, receiptMonths);
        const monthlyPayments = splitAmountAcrossMonths(toNum(tx.amount), receiptMonths);
        const paidMap = studentPaidByMonth.get(tx.studentId) || new Map<string, number>();
        monthlyPayments.forEach((allocation) => {
          paidMap.set(allocation.month, (paidMap.get(allocation.month) || 0) + allocation.amount);
        });
        studentPaidByMonth.set(tx.studentId, paidMap);
      }

      // Total Academic Year Demand across all target students
      let totalDemanded = 0;
      for (const val of studentYearDemanded.values()) {
        totalDemanded += val || 0;
      }

      const batchesList = Array.from(batchesMap.values());

      // Period Breakdown with Batch -> Student Drill-Down
      const periodsBreakdown = periods.map((p) => {
        const periodTxs = feeTransactions.filter((tx) =>
          (receiptMonthsById.get(tx.id) || []).some((monthKey) => p.monthKeys.includes(monthKey))
        );

        let periodExpectedTarget = 0;
        let periodCollectedAmount = 0;

        const batchBreakdownList = batchesList.map((b) => {
          let batchExpectedTarget = 0;
          let batchCollectedAmount = 0;

          const studentList = b.students.map((st) => {
            const demandedByMonth = studentMonthlyDemanded.get(st.id) || new Map<string, number>();
            const paidByMonth = studentPaidByMonth.get(st.id) || new Map<string, number>();
            const stPeriodTarget = p.monthKeys.reduce((sum, monthKey) => sum + (demandedByMonth.get(monthKey) || 0), 0);
            const stPeriodCollected = p.monthKeys.reduce((sum, monthKey) => sum + (paidByMonth.get(monthKey) || 0), 0);
            const stPeriodBalance = Math.max(0, stPeriodTarget - stPeriodCollected);

            let status: "paid" | "partial" | "unpaid" = "unpaid";
            if (stPeriodBalance <= 0 && stPeriodTarget > 0) status = "paid";
            else if (stPeriodCollected > 0) status = "partial";

            batchExpectedTarget += stPeriodTarget;
            batchCollectedAmount += stPeriodCollected;

            return {
              studentId: st.id,
              enrollmentNo: st.enrollmentNo || "",
              name: st.name || "",
              phone: st.phone || "",
              quotaCategory: st.quotaCategory || "general",
              expectedTarget: stPeriodTarget,
              collectedAmount: stPeriodCollected,
              balanceDue: stPeriodBalance,
              status,
            };
          });

          const batchPendingDues = Math.max(0, batchExpectedTarget - batchCollectedAmount);
          const batchEfficiency =
            batchExpectedTarget > 0 ? Math.min(100, Math.round((batchCollectedAmount / batchExpectedTarget) * 100)) : 0;

          periodExpectedTarget += batchExpectedTarget;
          periodCollectedAmount += batchCollectedAmount;

          return {
            batchId: b.batchId,
            batchName: b.batchName,
            courseName: b.courseName,
            studentCount: b.students.length,
            expectedTarget: batchExpectedTarget,
            collectedAmount: batchCollectedAmount,
            pendingDues: batchPendingDues,
            collectionEfficiency: batchEfficiency,
            students: studentList,
          };
        });

        const periodPendingDues = Math.max(0, periodExpectedTarget - periodCollectedAmount);
        const periodEfficiency =
          periodExpectedTarget > 0 ? Math.min(100, Math.round((periodCollectedAmount / periodExpectedTarget) * 100)) : 0;

        return {
          periodKey: p.key,
          periodName: p.name,
          expectedTarget: periodExpectedTarget,
          collectedAmount: periodCollectedAmount,
          pendingDues: periodPendingDues,
          collectionEfficiency: periodEfficiency,
          transactionsCount: periodTxs.length,
          batches: batchBreakdownList,
        };
      });

      const totalCollected = periodsBreakdown.reduce((sum, p) => sum + (p.collectedAmount || 0), 0);
      const totalPendingDues = Math.max(0, totalDemanded - totalCollected);
      const overallEfficiency = totalDemanded > 0 ? Math.min(100, Math.round((totalCollected / totalDemanded) * 100)) : 0;

      return c.json({
        academicYear,
        frequency,
        summary: {
          totalEnrolledStudents: targetStudents.length,
          totalDemanded,
          totalCollected,
          totalPendingDues,
          overallEfficiency,
        },
        monthlyBreakdown: periodsBreakdown,
        periods: periodsBreakdown,
      });
    } catch (err: any) {
      console.error("Error in GET /nursing/reports/due-monthly-wise:", err.stack || err);
      return c.json({ error: "Failed to generate periodic due report: " + err.message }, 500);
    }
  });
