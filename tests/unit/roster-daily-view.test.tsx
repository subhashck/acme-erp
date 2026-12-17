import { describe, it, expect, vi } from "vitest";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DailyGanttView, MonthlyTableView } from "../../src/components/RosterComponents";
import { today } from "../../src/lib/roster-utils";
import type { RosterRow, ShiftRow, StaffRow } from "../../src/types";

const mockStaff: StaffRow[] = [
  { staffId: 1, name: "Alice Johnson", role: "Staff Nurse" } as StaffRow,
  { staffId: 2, name: "Bob Smith", role: "Senior Nurse" } as StaffRow,
  { staffId: 3, name: "Charlie Davis", role: "Nursing Assistant" } as StaffRow,
];

const mockShifts: ShiftRow[] = [
  { id: 101, name: "Morning", startTime: "07:00:00", endTime: "15:00:00", active: true } as ShiftRow,
  { id: 102, name: "Night", startTime: "20:00:00", endTime: "08:00:00", active: true } as ShiftRow,
];

const mockRosters: RosterRow[] = [
  {
    id: 501,
    staffId: 1,
    staffName: "Alice Johnson",
    shiftId: 101,
    shift: "Morning",
    date: today(),
    departmentId: 1,
    notes: "Assigned to ICU",
  } as RosterRow,
];

describe("DailyGanttView Mobile & Responsive", () => {
  it("renders Cards view with readable staff cards, badges, and shift times", () => {
    const isOffDay = (staffId: number, dateStr: string) => staffId === 2;

    const html = renderToStaticMarkup(
      <DailyGanttView
        date={today()}
        rosters={mockRosters}
        shifts={mockShifts}
        allStaff={mockStaff}
        isOffDay={isOffDay}
        onEditRoster={vi.fn()}
        onDeleteRoster={vi.fn()}
        onAssignShift={vi.fn()}
        canAssign={true}
      />
    );

    // Cards view elements should be present
    expect(html).toContain("Alice Johnson");
    expect(html).toContain("Bob Smith");
    expect(html).toContain("Charlie Davis");

    // Alice has Morning shift with timing
    expect(html).toContain("Morning");
    expect(html).toContain("07:00 – 15:00");
    expect(html).toContain("Assigned to ICU");

    // Bob is scheduled off
    expect(html).toContain("Off Day");
    expect(html).toContain("Scheduled weekly off day");

    // Charlie is unassigned
    expect(html).toContain("Unassigned");
    expect(html).toContain("No shift assigned for this date");

    // Mode switcher buttons
    expect(html).toContain("Cards");
    expect(html).toContain("Timeline");

    // Filter pills
    expect(html).toContain("All (3)");
    expect(html).toContain("On Duty (1)");
    expect(html).toContain("Off (1)");
    expect(html).toContain("Unassigned (1)");

    // Touch-friendly action buttons
    expect(html).toContain("Change Shift");
    expect(html).toContain("Override &amp; Assign Shift");
    expect(html).toContain("Assign Shift");
  });

  it("renders empty state gracefully when no staff are found", () => {
    const html = renderToStaticMarkup(
      <DailyGanttView
        date={today()}
        rosters={[]}
        shifts={mockShifts}
        allStaff={[]}
        onEditRoster={vi.fn()}
        onDeleteRoster={vi.fn()}
        onAssignShift={vi.fn()}
        canAssign={true}
      />
    );

    expect(html).toContain("No staff members found in this department.");
  });
});

describe("MonthlyTableView Today Focus", () => {
  it("highlights today in header and cells, and provides Focus Today action", () => {
    const currentMonth = today().slice(0, 7);
    const dayNum = parseInt(today().slice(8, 10), 10);

    const html = renderToStaticMarkup(
      <MonthlyTableView
        exportMonth={currentMonth}
        rosters={mockRosters}
        shifts={mockShifts}
        allStaff={mockStaff}
        onDropShift={vi.fn()}
        onDeleteRoster={vi.fn()}
        canAssign={true}
      />
    );

    // Should contain "TODAY" marker in the header
    expect(html).toContain("TODAY");

    // Should render the Focus Today button
    expect(html).toContain(`Focus Today (${dayNum})`);

    // Staff names are rendered
    expect(html).toContain("Alice Johnson");
    expect(html).toContain("Bob Smith");
  });
});
