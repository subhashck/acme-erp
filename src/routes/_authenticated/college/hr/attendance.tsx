import { createFileRoute, redirect, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/college/hr/attendance")({
  beforeLoad: () => {
    throw redirect({
      to: "/hr/attendance",
      search: { institution: "college" } as any,
    });
  },
  component: () => <Navigate to="/hr/attendance" search={{ institution: "college" } as any} replace />,
});
