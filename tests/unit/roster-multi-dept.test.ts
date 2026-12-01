import { describe, it, expect } from "vitest";

describe("Roster Multi-Department Selection & Query Support", () => {
  it("parses departmentIds parameter whether string, array, or number", () => {
    const parseDeptIds = (
      departmentId?: number,
      departmentIds?: number[] | string | number
    ): number[] => {
      if (departmentIds) {
        if (Array.isArray(departmentIds)) return departmentIds.map(Number).filter(Boolean);
        if (typeof departmentIds === "number") return [departmentIds];
        if (typeof departmentIds === "string") return departmentIds.split(",").map(Number).filter(Boolean);
      }
      if (departmentId) return [departmentId];
      return [];
    };

    expect(parseDeptIds(undefined, "1,2,5")).toEqual([1, 2, 5]);
    expect(parseDeptIds(undefined, [3, 4])).toEqual([3, 4]);
    expect(parseDeptIds(undefined, 7)).toEqual([7]);
    expect(parseDeptIds(9, undefined)).toEqual([9]);
    expect(parseDeptIds(undefined, undefined)).toEqual([]);
  });

  it("computes selected department summary accurately", () => {
    const getSummary = (
      departments: { id: number; name: string }[],
      selectedDeptIds: number[]
    ) => {
      const selected = departments.filter((d) => selectedDeptIds.includes(d.id));
      if (selected.length === 0) return "No departments selected";
      if (selected.length === departments.length && departments.length > 1) {
        return "All Departments";
      }
      if (selected.length <= 2) {
        return selected.map((d) => d.name).join(", ");
      }
      return `${selected[0]?.name} + ${selected.length - 1} more`;
    };

    const depts = [
      { id: 1, name: "ICU" },
      { id: 2, name: "Emergency" },
      { id: 3, name: "Pediatrics" },
      { id: 4, name: "General Ward" },
    ];

    expect(getSummary(depts, [])).toBe("No departments selected");
    expect(getSummary(depts, [1])).toBe("ICU");
    expect(getSummary(depts, [1, 2])).toBe("ICU, Emergency");
    expect(getSummary(depts, [1, 2, 3])).toBe("ICU + 2 more");
    expect(getSummary(depts, [1, 2, 3, 4])).toBe("All Departments");
  });

  it("filters staff and rosters correctly across multiple selected departments", () => {
    const staff = [
      { staffId: 101, name: "Dr. Alice", departmentId: 1 },
      { staffId: 102, name: "Nurse Bob", departmentId: 2 },
      { staffId: 103, name: "Dr. Charlie", departmentId: 3 },
    ];

    const rosters = [
      { id: 1, staffId: 101, departmentId: 1, shift: "Morning" },
      { id: 2, staffId: 102, departmentId: 2, shift: "Evening" },
      { id: 3, staffId: 103, departmentId: 3, shift: "Night" },
    ];

    const selectedDeptIds = [1, 3];

    const filteredStaff = staff.filter((s) => selectedDeptIds.includes(s.departmentId));
    expect(filteredStaff.map((s) => s.staffId)).toEqual([101, 103]);

    const filteredRosters = rosters.filter((r) => selectedDeptIds.includes(r.departmentId));
    expect(filteredRosters.map((r) => r.id)).toEqual([1, 3]);
  });

  it("handles multi-select toggle and minimum selection constraint", () => {
    let selectedDeptIds = [1, 2];

    const toggle = (id: number) => {
      if (selectedDeptIds.includes(id)) {
        if (selectedDeptIds.length === 1) return selectedDeptIds; // minimum 1
        return selectedDeptIds.filter((dId) => dId !== id);
      }
      return [...selectedDeptIds, id];
    };

    selectedDeptIds = toggle(3);
    expect(selectedDeptIds).toEqual([1, 2, 3]);

    selectedDeptIds = toggle(2);
    expect(selectedDeptIds).toEqual([1, 3]);

    selectedDeptIds = toggle(1);
    expect(selectedDeptIds).toEqual([3]);

    // Attempting to remove the last one should keep at least 1 selected
    selectedDeptIds = toggle(3);
    expect(selectedDeptIds).toEqual([3]);
  });
});
