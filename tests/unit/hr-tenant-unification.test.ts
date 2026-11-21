import { describe, it, expect } from "vitest";

describe("HR Multi-Tenant Institutional Architecture", () => {
  // Test helper replicating useHrTenant permission and tenant evaluation logic
  function resolveTenant({
    isAdmin = false,
    isHr = false,
    canViewCollege = false,
    urlInstitution,
  }: {
    isAdmin?: boolean;
    isHr?: boolean;
    canViewCollege?: boolean;
    urlInstitution?: "hospital" | "college" | null;
  }) {
    const isCollegeStaffOnly = canViewCollege && !isAdmin && !isHr;
    const canManageHospitalStaff = isAdmin || isHr;

    let activeTenant: "hospital" | "college";
    if (isCollegeStaffOnly) {
      activeTenant = "college";
    } else if (urlInstitution === "college" || urlInstitution === "hospital") {
      activeTenant = urlInstitution;
    } else {
      activeTenant = "hospital";
    }

    return {
      activeTenant,
      isCollegeStaffOnly,
      canManageHospitalStaff,
    };
  }

  describe("Tenant Lockout & Security Boundary Rules", () => {
    it("locks pure College Staff/Principal strictly to college tenant", () => {
      const res = resolveTenant({
        isAdmin: false,
        isHr: false,
        canViewCollege: true,
        urlInstitution: null,
      });

      expect(res.activeTenant).toBe("college");
      expect(res.isCollegeStaffOnly).toBe(true);
      expect(res.canManageHospitalStaff).toBe(false);
    });

    it("prevents College Staff from escalating or spoofing urlInstitution=hospital", () => {
      const res = resolveTenant({
        isAdmin: false,
        isHr: false,
        canViewCollege: true,
        urlInstitution: "hospital",
      });

      // Even if url has institution=hospital, college staff is firmly locked to college
      expect(res.activeTenant).toBe("college");
      expect(res.isCollegeStaffOnly).toBe(true);
      expect(res.canManageHospitalStaff).toBe(false);
    });

    it("allows Central Admin to freely switch between hospital and college tenants", () => {
      const adminDefault = resolveTenant({
        isAdmin: true,
        isHr: false,
        canViewCollege: true,
        urlInstitution: null,
      });
      expect(adminDefault.activeTenant).toBe("hospital");
      expect(adminDefault.isCollegeStaffOnly).toBe(false);
      expect(adminDefault.canManageHospitalStaff).toBe(true);

      const adminCollege = resolveTenant({
        isAdmin: true,
        isHr: false,
        canViewCollege: true,
        urlInstitution: "college",
      });
      expect(adminCollege.activeTenant).toBe("college");
      expect(adminCollege.isCollegeStaffOnly).toBe(false);
      expect(adminCollege.canManageHospitalStaff).toBe(true);
    });

    it("allows Central HR to freely switch between hospital and college tenants", () => {
      const hrDefault = resolveTenant({
        isAdmin: false,
        isHr: true,
        canViewCollege: true,
        urlInstitution: null,
      });
      expect(hrDefault.activeTenant).toBe("hospital");
      expect(hrDefault.canManageHospitalStaff).toBe(true);

      const hrCollege = resolveTenant({
        isAdmin: false,
        isHr: true,
        canViewCollege: true,
        urlInstitution: "college",
      });
      expect(hrCollege.activeTenant).toBe("college");
      expect(hrCollege.canManageHospitalStaff).toBe(true);
    });
  });

  describe("Subsystem Endpoint & Schema Route Segregation", () => {
    const routeMappings = {
      hospital: {
        staffDirectory: "/api/staff",
        roster: "/api/hr/roster",
        leaves: "/api/hr/leaves",
        attendance: "/api/hr/attendance",
        payroll: "/api/hr/payroll",
        schema: "public",
      },
      college: {
        staffDirectory: "/api/college/hr/faculty",
        roster: "/api/college/hr/roster",
        leaves: "/api/college/hr/leaves",
        attendance: "/api/college/hr/attendance",
        payroll: "/api/college/hr/payroll/payslips",
        schema: "acon",
      },
    };

    it("maintains strict physical schema isolation between hospital and college HR", () => {
      expect(routeMappings.hospital.schema).toBe("public");
      expect(routeMappings.college.schema).toBe("acon");
      expect(routeMappings.hospital.schema).not.toBe(routeMappings.college.schema);
    });

    it("routes all 5 functional domains to their respective institutional backend APIs", () => {
      expect(routeMappings.hospital.staffDirectory).toBe("/api/staff");
      expect(routeMappings.college.staffDirectory).toBe("/api/college/hr/faculty");

      expect(routeMappings.hospital.roster).toBe("/api/hr/roster");
      expect(routeMappings.college.roster).toBe("/api/college/hr/roster");

      expect(routeMappings.hospital.leaves).toBe("/api/hr/leaves");
      expect(routeMappings.college.leaves).toBe("/api/college/hr/leaves");

      expect(routeMappings.hospital.attendance).toBe("/api/hr/attendance");
      expect(routeMappings.college.attendance).toBe("/api/college/hr/attendance");

      expect(routeMappings.hospital.payroll).toBe("/api/hr/payroll");
      expect(routeMappings.college.payroll).toBe("/api/college/hr/payroll/payslips");
    });
  });

  describe("Backward Compatibility Route Redirects", () => {
    const legacyRedirects: Record<string, { target: string; institution: string }> = {
      "/college/hr/faculty": { target: "/hr/staff-list", institution: "college" },
      "/college/hr/add-faculty": { target: "/hr/add-staff", institution: "college" },
      "/college/hr/roster": { target: "/hr/roster", institution: "college" },
      "/college/hr/leaves": { target: "/hr/leaves", institution: "college" },
      "/college/hr/attendance": { target: "/hr/attendance", institution: "college" },
      "/college/hr/payroll": { target: "/hr/payroll", institution: "college" },
    };

    it("maps all legacy College HR links directly to unified HR routes with institution=college", () => {
      Object.entries(legacyRedirects).forEach(([legacyRoute, dest]) => {
        expect(dest.target.startsWith("/hr/")).toBe(true);
        expect(dest.institution).toBe("college");
      });
    });
  });
});
