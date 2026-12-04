import { createFileRoute, redirect, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/college/hr/payroll")({
  beforeLoad: () => {
    throw redirect({
      to: "/hr/payroll",
      search: { institution: "college" } as any,
    });
  },
  component: () => <Navigate to="/hr/payroll" search={{ institution: "college" } as any} replace />,
});
