import { describe, it, expect } from "vitest";
import { staffTransfers } from "../../server/db/schema";

describe("Staff Inter-Institutional Transfer System", () => {
  // Transfer business logic rules
  function processHospitalToCollegeTransfer({
    hospitalStaff,
    payload,
  }: {
    hospitalStaff: { id: number; name: string; status: string; designation?: string; departmentId?: number };
    payload: {
      designation: string;
      academicRank: string;
      basicSalary?: number;
      academicAllowance?: number;
      dualAppointment?: boolean;
      remarks?: string;
    };
  }) {
    if (!payload.designation || !payload.academicRank) {
      throw new Error("Designation and Academic Rank are required");
    }

    const newHospitalStatus = payload.dualAppointment ? "Active" : "Resigned";
    const collegeRecord = {
      name: hospitalStaff.name,
      designation: payload.designation,
      academicRank: payload.academicRank,
      basicSalary: (payload.basicSalary || 0).toString(),
      academicAllowance: (payload.academicAllowance || 0).toString(),
      status: "Active",
      isClinicalFaculty: true,
      hospitalStaffId: hospitalStaff.id,
    };

    const auditEntry = {
      transferType: "HOSPITAL_TO_COLLEGE" as const,
      hospitalStaffId: hospitalStaff.id,
      collegeStaffId: null as number | null,
      staffName: hospitalStaff.name,
      fromInstitution: "Acme Fertility & Healthcare Center",
      toInstitution: "Acme College of Nursing",
      fromDepartment: "Hospital",
      toDepartment: "Nursing College",
      fromDesignation: hospitalStaff.designation || "Staff",
      toDesignation: payload.designation,
      effectiveDate: new Date().toISOString().slice(0, 10),
      dualAppointment: !!payload.dualAppointment,
      remarks: payload.remarks || null,
    };

    return {
      newHospitalStatus,
      collegeRecord,
      auditEntry,
    };
  }

  function processCollegeToHospitalTransfer({
    collegeStaff,
    payload,
  }: {
    collegeStaff: { id: number; name: string; status: string; designation?: string; academicRank?: string };
    payload: {
      departmentId: number;
      departmentName?: string;
      designation: string;
      basicSalary?: number;
      dualAppointment?: boolean;
      remarks?: string;
    };
  }) {
    if (!payload.departmentId || !payload.designation) {
      throw new Error("Department and Designation are required");
    }

    const newCollegeStatus = payload.dualAppointment ? "Active" : "Resigned";
    const hospitalRecord = {
      name: collegeStaff.name,
      status: "Active",
      designation: payload.designation,
      departmentId: payload.departmentId,
      salary: payload.basicSalary || 0,
    };

    const auditEntry = {
      transferType: "COLLEGE_TO_HOSPITAL" as const,
      hospitalStaffId: null as number | null,
      collegeStaffId: collegeStaff.id,
      staffName: collegeStaff.name,
      fromInstitution: "Acme College of Nursing",
      toInstitution: "Acme Fertility & Healthcare Center",
      fromDepartment: "Nursing College",
      toDepartment: payload.departmentName || "Hospital Department",
      fromDesignation: collegeStaff.designation || "Faculty",
      toDesignation: payload.designation,
      effectiveDate: new Date().toISOString().slice(0, 10),
      dualAppointment: !!payload.dualAppointment,
      remarks: payload.remarks || null,
    };

    return {
      newCollegeStatus,
      hospitalRecord,
      auditEntry,
    };
  }

  describe("Hospital to College Transfer", () => {
    const mockStaff = {
      id: 101,
      name: "Sorokhaibam Rajesh Singh",
      status: "Active",
      designation: "Staff Nurse",
      departmentId: 10,
    };

    it("successfully creates college record and marks hospital staff as Resigned when not dual appointment", () => {
      const result = processHospitalToCollegeTransfer({
        hospitalStaff: mockStaff,
        payload: {
          designation: "Assistant Professor",
          academicRank: "Assistant Professor",
          basicSalary: 35000,
          academicAllowance: 5000,
          dualAppointment: false,
          remarks: "Transferred to Nursing Faculty full time",
        },
      });

      expect(result.newHospitalStatus).toBe("Resigned");
      expect(result.collegeRecord.status).toBe("Active");
      expect(result.collegeRecord.designation).toBe("Assistant Professor");
      expect(result.collegeRecord.academicRank).toBe("Assistant Professor");
      expect(result.collegeRecord.basicSalary).toBe("35000");
      expect(result.collegeRecord.academicAllowance).toBe("5000");
      expect(result.collegeRecord.hospitalStaffId).toBe(101);

      expect(result.auditEntry.transferType).toBe("HOSPITAL_TO_COLLEGE");
      expect(result.auditEntry.fromInstitution).toBe("Acme Fertility & Healthcare Center");
      expect(result.auditEntry.toInstitution).toBe("Acme College of Nursing");
      expect(result.auditEntry.dualAppointment).toBe(false);
    });

    it("preserves hospital status as Active when dual appointment is selected", () => {
      const result = processHospitalToCollegeTransfer({
        hospitalStaff: mockStaff,
        payload: {
          designation: "Clinical Instructor",
          academicRank: "Tutor",
          dualAppointment: true,
          remarks: "Dual appointment for hospital ward and college clinical skills",
        },
      });

      expect(result.newHospitalStatus).toBe("Active");
      expect(result.collegeRecord.status).toBe("Active");
      expect(result.auditEntry.dualAppointment).toBe(true);
    });

    it("successfully handles non-teaching and administrative staff transfer without INC credentials", () => {
      const mockAdminStaff = {
        id: 105,
        name: "Luwangba Meitei",
        status: "Active",
        designation: "Office Clerk",
        departmentId: 1,
      };

      const result = processHospitalToCollegeTransfer({
        hospitalStaff: mockAdminStaff,
        payload: {
          designation: "Office Assistant",
          academicRank: "Administrative",
          basicSalary: 22000,
          academicAllowance: 0,
          dualAppointment: false,
          remarks: "Transferred to College Principal Office",
        },
      });

      expect(result.newHospitalStatus).toBe("Resigned");
      expect(result.collegeRecord.status).toBe("Active");
      expect(result.collegeRecord.designation).toBe("Office Assistant");
      expect(result.collegeRecord.basicSalary).toBe("22000");
      expect(result.collegeRecord.academicAllowance).toBe("0");
      expect(result.auditEntry.toDesignation).toBe("Office Assistant");
    });
  });

  describe("College to Hospital Transfer", () => {
    const mockCollegeStaff = {
      id: 5,
      name: "Oinam Sushila Devi",
      status: "Active",
      designation: "Lecturer",
      academicRank: "Lecturer",
    };

    it("successfully activates hospital staff and marks college faculty as Resigned when not dual appointment", () => {
      const result = processCollegeToHospitalTransfer({
        collegeStaff: mockCollegeStaff,
        payload: {
          departmentId: 12,
          departmentName: "Critical Care Nursing",
          designation: "Nursing Superintendent",
          basicSalary: 42000,
          dualAppointment: false,
          remarks: "Transferred to Hospital Critical Care Unit",
        },
      });

      expect(result.newCollegeStatus).toBe("Resigned");
      expect(result.hospitalRecord.status).toBe("Active");
      expect(result.hospitalRecord.departmentId).toBe(12);
      expect(result.hospitalRecord.designation).toBe("Nursing Superintendent");
      expect(result.hospitalRecord.salary).toBe(42000);

      expect(result.auditEntry.transferType).toBe("COLLEGE_TO_HOSPITAL");
      expect(result.auditEntry.fromInstitution).toBe("Acme College of Nursing");
      expect(result.auditEntry.toInstitution).toBe("Acme Fertility & Healthcare Center");
      expect(result.auditEntry.dualAppointment).toBe(false);
    });

    it("preserves college faculty status as Active when dual appointment is selected", () => {
      const result = processCollegeToHospitalTransfer({
        collegeStaff: mockCollegeStaff,
        payload: {
          departmentId: 12,
          designation: "Ward Incharge",
          dualAppointment: true,
        },
      });

      expect(result.newCollegeStatus).toBe("Active");
      expect(result.hospitalRecord.status).toBe("Active");
      expect(result.auditEntry.dualAppointment).toBe(true);
    });

    it("throws error when mandatory hospital department is missing", () => {
      expect(() => {
        processCollegeToHospitalTransfer({
          collegeStaff: mockCollegeStaff,
          payload: {
            departmentId: 0,
            designation: "Staff",
          },
        });
      }).toThrow("Department and Designation are required");
    });
  });

  describe("Staff Transfers Database Schema Integrity", () => {
    it("exports staffTransfers schema table with expected columns", () => {
      expect(staffTransfers).toBeDefined();
      expect(staffTransfers.id).toBeDefined();
      expect(staffTransfers.transferType).toBeDefined();
      expect(staffTransfers.hospitalStaffId).toBeDefined();
      expect(staffTransfers.collegeStaffId).toBeDefined();
      expect(staffTransfers.staffName).toBeDefined();
      expect(staffTransfers.fromInstitution).toBeDefined();
      expect(staffTransfers.toInstitution).toBeDefined();
      expect(staffTransfers.dualAppointment).toBeDefined();
      expect(staffTransfers.effectiveDate).toBeDefined();
      expect(staffTransfers.createdAt).toBeDefined();
    });
  });
});
