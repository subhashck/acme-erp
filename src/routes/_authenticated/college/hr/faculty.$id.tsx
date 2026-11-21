import { createFileRoute, redirect, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/college/hr/faculty/$id")({
  beforeLoad: ({ params }: { params: { id: string } }) => {
    throw redirect({
      to: "/hr/view-staff",
      search: { staffId: Number(params.id), institution: "college" } as any,
    });
  },
  component: RedirectComponent,
});

function RedirectComponent() {
  const { id } = Route.useParams();
  return <Navigate to="/hr/view-staff" search={{ staffId: Number(id), institution: "college" } as any} replace />;
}
