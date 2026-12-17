import { createFileRoute, redirect, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/college/hr/roster")({
  beforeLoad: () => {
    throw redirect({
      to: "/hr/roster",
      search: { institution: "college" } as any,
    });
  },
  component: () => <Navigate to="/hr/roster" search={{ institution: "college" } as any} replace />,
});
