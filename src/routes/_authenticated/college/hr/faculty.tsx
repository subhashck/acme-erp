import { createFileRoute, redirect, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/college/hr/faculty")({
  beforeLoad: () => {
    throw redirect({
      to: "/hr/staff-list",
      search: { institution: "college" } as any,
    });
  },
  component: () => <Navigate to="/hr/staff-list" search={{ institution: "college" } as any} replace />,
});
