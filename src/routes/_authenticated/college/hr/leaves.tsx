import { createFileRoute, redirect, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/college/hr/leaves")({
  beforeLoad: () => {
    throw redirect({
      to: "/hr/leaves",
      search: { institution: "college" } as any,
    });
  },
  component: () => <Navigate to="/hr/leaves" search={{ institution: "college" } as any} replace />,
});
