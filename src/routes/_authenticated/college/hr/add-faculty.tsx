import { createFileRoute, redirect, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/college/hr/add-faculty")({
  beforeLoad: () => {
    throw redirect({
      to: "/hr/add-staff",
      search: { institution: "college" } as any,
    });
  },
  component: () => <Navigate to="/hr/add-staff" search={{ institution: "college" } as any} replace />,
});
