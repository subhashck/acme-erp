import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Edit2, GraduationCap, Plus } from "lucide-react";
import { toast } from "sonner";
import { ModuleLayout } from "@/components/ModuleLayout";
import { DataTable, type ColumnDef } from "@/components/DataTable";
import { Field } from "@/components/Field";
import { Button } from "@/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/ui/card";
import { Select } from "@/ui/select";
import { Badge } from "@/ui/badge";
import { cn } from "@/utils/cn";

export const Route = createFileRoute("/_authenticated/masters/academic")({
  component: AcademicMastersPage,
});

interface AcademicDepartmentRow {
  id: number;
  code: string;
  name: string;
  description: string | null;
  active: boolean;
}

interface AcademicDesignationRow {
  id: number;
  name: string;
  label: string;
  facultyType: "Teaching" | "Non-Teaching" | "Administrative";
  active: boolean;
}

const deptSchema = z.object({
  code: z.string().trim().min(2, "Code must be at least 2 characters"),
  name: z.string().trim().min(2, "Name must be at least 2 characters"),
  description: z.string().optional(),
  active: z.boolean().default(true),
});

type DeptFormInput = z.input<typeof deptSchema>;
type DeptFormValues = z.output<typeof deptSchema>;

const designationSchema = z.object({
  name: z.string().trim().min(2, "Designation name must be at least 2 characters"),
  label: z.string().trim().optional(),
  facultyType: z.enum(["Teaching", "Non-Teaching", "Administrative"]).default("Teaching"),
  active: z.boolean().default(true),
});

type DesignationFormInput = z.input<typeof designationSchema>;
type DesignationFormValues = z.output<typeof designationSchema>;

function AcademicMastersPage() {
  const [activeTab, setActiveTab] = useState<"departments" | "designations">("departments");

  return (
    <ModuleLayout
      title="Academic Depts & Designations"
      description="Configure Acme College of Nursing (ACON) academic departments and faculty/staff designations."
    >
      <div className="inline-flex items-center rounded-xl border border-border/80 p-1 bg-muted/60 text-xs shadow-2xs mb-2">
        <button
          type="button"
          onClick={() => setActiveTab("departments")}
          className={cn(
            "flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-medium transition-all cursor-pointer",
            activeTab === "departments"
              ? "bg-card text-primary font-semibold shadow-xs border border-border/60"
              : "text-muted-foreground hover:text-foreground hover:bg-card/50"
          )}
        >
          <Building2 className="w-3.5 h-3.5" />
          <span>Academic Departments</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("designations")}
          className={cn(
            "flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-medium transition-all cursor-pointer",
            activeTab === "designations"
              ? "bg-card text-primary font-semibold shadow-xs border border-border/60"
              : "text-muted-foreground hover:text-foreground hover:bg-card/50"
          )}
        >
          <GraduationCap className="w-3.5 h-3.5" />
          <span>Academic Designations</span>
        </button>
      </div>

      {activeTab === "departments" ? <AcademicDepartmentsTab /> : <AcademicDesignationsTab />}
    </ModuleLayout>
  );
}

function AcademicDepartmentsTab() {
  const queryClient = useQueryClient();
  const [editingId, setEditingId] = useState<number | null>(null);

  const query = useQuery<AcademicDepartmentRow[]>({
    queryKey: ["masters-academic-departments"],
    queryFn: async () => {
      const res = await fetch("/api/masters/academic-departments");
      if (!res.ok) throw new Error("Failed to load academic departments");
      return res.json();
    },
  });

  const form = useForm<DeptFormInput, unknown, DeptFormValues>({
    resolver: zodResolver(deptSchema),
    defaultValues: { code: "", name: "", description: "", active: true },
  });

  const submit = form.handleSubmit(async (values) => {
    try {
      const url = editingId
        ? `/api/masters/academic-departments/${editingId}`
        : "/api/masters/academic-departments";
      const method = editingId ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as any).error || "Failed to save academic department");
      }

      toast.success(editingId ? "Academic department updated" : "Academic department added");
      form.reset({ code: "", name: "", description: "", active: true });
      setEditingId(null);
      queryClient.invalidateQueries({ queryKey: ["masters-academic-departments"] });
      queryClient.invalidateQueries({ queryKey: ["college-hr", "departments"] });
    } catch (err: any) {
      toast.error(err.message || "Error saving academic department");
    }
  });

  const handleEdit = (row: AcademicDepartmentRow) => {
    setEditingId(row.id);
    form.reset({
      code: row.code,
      name: row.name,
      description: row.description ?? "",
      active: row.active,
    });
  };

  const columns: ColumnDef<AcademicDepartmentRow>[] = [
    {
      id: "code",
      label: "Code",
      render: (row) => <span className="font-mono font-semibold text-xs">{row.code}</span>,
    },
    ["name", "Department Name"],
    {
      id: "description",
      label: "Description",
      render: (row) => (
        <span className="text-xs text-muted-foreground line-clamp-2">{row.description || "—"}</span>
      ),
    },
    {
      id: "active",
      label: "Status",
      render: (row) => (
        <Badge variant={row.active ? "default" : "secondary"}>
          {row.active ? "Active" : "Inactive"}
        </Badge>
      ),
    },
    {
      id: "actions",
      label: "Actions",
      render: (row) => (
        <Button variant="ghost" size="icon" onClick={() => handleEdit(row)} title="Edit">
          <Edit2 size={16} />
        </Button>
      ),
    },
  ];

  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card className="xl:col-span-1">
        <CardHeader>
          <CardTitle>{editingId ? "Edit Academic Department" : "Add Academic Department"}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="relative">
            {form.formState.isSubmitting && (
              <div className="absolute inset-0 z-50 flex items-center justify-center bg-background/50 backdrop-blur-sm rounded-lg">
                <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
              </div>
            )}
            <fieldset disabled={form.formState.isSubmitting} className="grid gap-4">
              <Field
                label="Department Code"
                placeholder="e.g. NUR-FND"
                className="uppercase"
                {...form.register("code")}
                error={form.formState.errors.code?.message}
              />
              <Field
                label="Department Name"
                placeholder="e.g. Department of Nursing Foundations"
                {...form.register("name")}
                error={form.formState.errors.name?.message}
              />
              <Field
                label="Description (Optional)"
                placeholder="Brief academic scope"
                {...form.register("description")}
                error={form.formState.errors.description?.message}
              />
              <div className="flex items-center gap-2">
                <input type="checkbox" id="dept-active" {...form.register("active")} />
                <label htmlFor="dept-active" className="text-sm">Active</label>
              </div>
              <div className="flex gap-2">
                <Button type="submit">
                  <Plus size={16} className="mr-2" /> {editingId ? "Update" : "Add"}
                </Button>
                {editingId && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setEditingId(null);
                      form.reset({ code: "", name: "", description: "", active: true });
                    }}
                  >
                    Cancel
                  </Button>
                )}
              </div>
            </fieldset>
          </form>
        </CardContent>
      </Card>

      <Card className="xl:col-span-2">
        <CardContent className="p-0">
          <DataTable
            rows={query.data ?? []}
            columns={columns}
            isLoading={query.isLoading}
            enablePagination
            enableSorting
            enableFiltering
            filterPlaceholder="Search academic departments..."
          />
        </CardContent>
      </Card>
    </div>
  );
}

function AcademicDesignationsTab() {
  const queryClient = useQueryClient();
  const [editingId, setEditingId] = useState<number | null>(null);

  const query = useQuery<AcademicDesignationRow[]>({
    queryKey: ["masters-academic-designations"],
    queryFn: async () => {
      const res = await fetch("/api/masters/academic-designations");
      if (!res.ok) throw new Error("Failed to load academic designations");
      return res.json();
    },
  });

  const form = useForm<DesignationFormInput, unknown, DesignationFormValues>({
    resolver: zodResolver(designationSchema),
    defaultValues: { name: "", label: "", facultyType: "Teaching", active: true },
  });

  const submit = form.handleSubmit(async (values) => {
    try {
      const url = editingId
        ? `/api/masters/academic-designations/${editingId}`
        : "/api/masters/academic-designations";
      const method = editingId ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
          label: values.label?.trim() || values.name.trim(),
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as any).error || "Failed to save academic designation");
      }

      toast.success(editingId ? "Academic designation updated" : "Academic designation added");
      form.reset({ name: "", label: "", facultyType: "Teaching", active: true });
      setEditingId(null);
      queryClient.invalidateQueries({ queryKey: ["masters-academic-designations"] });
    } catch (err: any) {
      toast.error(err.message || "Error saving academic designation");
    }
  });

  const handleEdit = (row: AcademicDesignationRow) => {
    setEditingId(row.id);
    form.reset({
      name: row.name,
      label: row.label,
      facultyType: row.facultyType,
      active: row.active,
    });
  };

  const columns: ColumnDef<AcademicDesignationRow>[] = [
    ["name", "Designation Key"],
    ["label", "Display Label"],
    {
      id: "facultyType",
      label: "Classification",
      render: (row) => <Badge variant="outline">{row.facultyType}</Badge>,
    },
    {
      id: "active",
      label: "Status",
      render: (row) => (
        <Badge variant={row.active ? "default" : "secondary"}>
          {row.active ? "Active" : "Inactive"}
        </Badge>
      ),
    },
    {
      id: "actions",
      label: "Actions",
      render: (row) => (
        <Button variant="ghost" size="icon" onClick={() => handleEdit(row)} title="Edit">
          <Edit2 size={16} />
        </Button>
      ),
    },
  ];

  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card className="xl:col-span-1">
        <CardHeader>
          <CardTitle>{editingId ? "Edit Academic Designation" : "Add Academic Designation"}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="relative">
            {form.formState.isSubmitting && (
              <div className="absolute inset-0 z-50 flex items-center justify-center bg-background/50 backdrop-blur-sm rounded-lg">
                <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
              </div>
            )}
            <fieldset disabled={form.formState.isSubmitting} className="grid gap-4">
              <Field
                label="Designation Name"
                placeholder="e.g. Assistant Professor"
                {...form.register("name")}
                error={form.formState.errors.name?.message}
              />
              <Field
                label="Display Label (Optional)"
                placeholder="e.g. Tutor / Lecturer (defaults to Name)"
                {...form.register("label")}
                error={form.formState.errors.label?.message}
              />
              <Select
                label="Faculty Classification"
                {...form.register("facultyType")}
                options={[
                  ["Teaching", "Teaching Faculty"],
                  ["Non-Teaching", "Non-Teaching Staff"],
                  ["Administrative", "Administrative Staff"],
                ]}
                error={form.formState.errors.facultyType?.message}
              />
              <div className="flex items-center gap-2">
                <input type="checkbox" id="desig-active" {...form.register("active")} />
                <label htmlFor="desig-active" className="text-sm">Active</label>
              </div>
              <div className="flex gap-2">
                <Button type="submit">
                  <Plus size={16} className="mr-2" /> {editingId ? "Update" : "Add"}
                </Button>
                {editingId && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setEditingId(null);
                      form.reset({ name: "", label: "", facultyType: "Teaching", active: true });
                    }}
                  >
                    Cancel
                  </Button>
                )}
              </div>
            </fieldset>
          </form>
        </CardContent>
      </Card>

      <Card className="xl:col-span-2">
        <CardContent className="p-0">
          <DataTable
            rows={query.data ?? []}
            columns={columns}
            isLoading={query.isLoading}
            enablePagination
            enableSorting
            enableFiltering
            filterPlaceholder="Search academic designations..."
          />
        </CardContent>
      </Card>
    </div>
  );
}
