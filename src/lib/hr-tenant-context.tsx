import React, { createContext, useContext, useState, useEffect } from "react";
import { useUserPermissions } from "./permissions";

export type HrTenant = "hospital" | "college";

interface HrTenantContextType {
  activeTenant: HrTenant;
  setTenant: (tenant: HrTenant) => void;
  canSwitchTenant: boolean;
  isCollegeStaffOnly: boolean;
  canManageHospitalStaff: boolean;
}

const HrTenantContext = createContext<HrTenantContextType | null>(null);

export function HrTenantProvider({
  children,
  defaultTenant,
}: {
  children: React.ReactNode;
  defaultTenant?: HrTenant;
}) {
  const permissions = useUserPermissions();
  const canManageHospitalStaff = permissions.isAdmin || permissions.isHr;
  const isCollegeStaffOnly = permissions.isAcon && !canManageHospitalStaff && !permissions.isAccounts;
  const canSwitchTenant = !isCollegeStaffOnly;

  // Initialize from URL search param or props, defaulting to 'hospital'
  const [activeTenant, setActiveTenantState] = useState<HrTenant>(() => {
    if (typeof window !== "undefined") {
      const urlParams = new URLSearchParams(window.location.search);
      const instParam = urlParams.get("institution")?.toLowerCase();
      if (instParam === "college" || instParam === "acon") return "college";
      if (instParam === "hospital") return "hospital";
    }
    return defaultTenant || "hospital";
  });

  // Always force college staff to college tenant
  useEffect(() => {
    if (isCollegeStaffOnly && activeTenant !== "college") {
      setActiveTenantState("college");
    }
  }, [isCollegeStaffOnly, activeTenant]);

  // Sync with URL query parameter changes
  useEffect(() => {
    if (typeof window !== "undefined") {
      const handlePopState = () => {
        const urlParams = new URLSearchParams(window.location.search);
        const instParam = urlParams.get("institution")?.toLowerCase();
        if ((instParam === "college" || instParam === "acon") && !isCollegeStaffOnly) {
          setActiveTenantState("college");
        } else if (instParam === "hospital" && !isCollegeStaffOnly) {
          setActiveTenantState("hospital");
        }
      };
      window.addEventListener("popstate", handlePopState);
      return () => window.removeEventListener("popstate", handlePopState);
    }
  }, [isCollegeStaffOnly, canManageHospitalStaff]);

  const setTenant = (tenant: HrTenant) => {
    if (isCollegeStaffOnly && tenant === "hospital") {
      return; // Denied for college-only staff
    }
    setActiveTenantState(tenant);

    // Update URL query parameter without full reload
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("institution", tenant);
      window.history.replaceState({}, "", url.toString());
    }
  };

  return (
    <HrTenantContext.Provider
      value={{
        activeTenant: isCollegeStaffOnly ? "college" : activeTenant,
        setTenant,
        canSwitchTenant,
        isCollegeStaffOnly,
        canManageHospitalStaff,
      }}
    >
      {children}
    </HrTenantContext.Provider>
  );
}

export function useHrTenant(): HrTenantContextType {
  const context = useContext(HrTenantContext);
  if (!context) {
    // Graceful fallback if rendered outside provider
    return {
      activeTenant: "hospital",
      setTenant: () => {},
      canSwitchTenant: false,
      isCollegeStaffOnly: false,
      canManageHospitalStaff: false,
    };
  }
  return context;
}
