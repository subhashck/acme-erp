import React from "react";
import { Users, GraduationCap, Lock } from "lucide-react";
import { Badge } from "@/ui/badge";
import { useHrTenant } from "../../lib/hr-tenant-context";

interface HrTenantToggleProps {
  className?: string;
  size?: "sm" | "default";
}

export function HrTenantToggle({ className = "", size = "default" }: HrTenantToggleProps) {
  const { activeTenant, setTenant, canSwitchTenant } = useHrTenant();

  const isSmall = size === "sm";

  return (
    <div
      className={`inline-flex items-center rounded-xl border border-border/80 p-1 bg-muted/60 text-xs shadow-2xs ${className}`}
      role="group"
      aria-label="Institutional Entity Selector"
    >
      {/* 1. Hospital Staff Button */}
      <button
        type="button"
        disabled={!canSwitchTenant}
        onClick={() => {
          if (canSwitchTenant) setTenant("hospital");
        }}
        className={`flex items-center gap-1.5 rounded-lg font-medium transition-all ${
          isSmall ? "px-2.5 py-1 text-[11px]" : "px-3.5 py-1.5 text-xs"
        } ${
          !canSwitchTenant
            ? "opacity-50 cursor-not-allowed text-muted-foreground"
            : activeTenant === "hospital"
            ? "bg-card text-primary font-semibold shadow-xs border border-border/60"
            : "text-muted-foreground hover:text-foreground hover:bg-card/50 cursor-pointer"
        }`}
        title={
          !canSwitchTenant
            ? "Access restricted: College staff cannot access or edit Hospital staff records"
            : "Switch to Hospital Staff HR"
        }
      >
        <Users className={isSmall ? "w-3 h-3" : "w-3.5 h-3.5"} />
        <span>Hospital Staff</span>
        {!canSwitchTenant && (
          <Badge
            variant="outline"
            className="text-[9px] px-1 py-0 border-muted-foreground/30 text-muted-foreground font-mono flex items-center gap-0.5"
          >
            <Lock className="w-2.5 h-2.5" /> HR
          </Badge>
        )}
      </button>

      {/* 2. Nursing College Faculty Button */}
      <button
        type="button"
        onClick={() => setTenant("college")}
        className={`flex items-center gap-1.5 rounded-lg font-medium transition-all ${
          isSmall ? "px-2.5 py-1 text-[11px]" : "px-3.5 py-1.5 text-xs"
        } ${
          activeTenant === "college"
            ? "bg-card text-emerald-600 dark:text-emerald-400 font-semibold shadow-xs border border-border/60"
            : "text-muted-foreground hover:text-foreground hover:bg-card/50 cursor-pointer"
        }`}
        title="Switch to Apex College of Nursing (ACON) Faculty & Staff"
      >
        <GraduationCap className={isSmall ? "w-3 h-3" : "w-3.5 h-3.5"} />
        <span>Nursing College</span>
      </button>
    </div>
  );
}
