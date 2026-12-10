import * as React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Award,
  BarChart3,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  TrendingUp,
  Users,
} from "lucide-react";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { Card, CardContent } from "@/ui/card";
import { computeAcrAggregates, exportAcrToExcel } from "../../lib/acr-excel-export";
import type { AcrReport, AcrScoreBlendWeights } from "./AcrTypes";

const GRADE_COLORS: Record<string, string> = {
  OUTSTANDING: "#059669",
  VERY_GOOD: "#0d9488",
  GOOD: "#0284c7",
  AVERAGE: "#d97706",
  BELOW_AVERAGE: "#e11d48",
  NA: "#94a3b8",
};

interface AcrAnalyticsDashboardProps {
  reports: AcrReport[];
  cycleCode: string;
  roleLabel: string;
  weightsByEntity?: Record<string, AcrScoreBlendWeights>;
  defaultOpen?: boolean;
}

export function AcrAnalyticsDashboard({
  reports,
  cycleCode,
  roleLabel,
  weightsByEntity,
  defaultOpen = true,
}: AcrAnalyticsDashboardProps) {
  const [expanded, setExpanded] = React.useState(defaultOpen);
  const [exporting, setExporting] = React.useState(false);

  const agg = React.useMemo(
    () => computeAcrAggregates(reports, weightsByEntity),
    [reports, weightsByEntity]
  );

  const trackStats = React.useMemo(() => {
    const clinical = reports.filter((r) => r.workflowTrack === "CLINICAL");
    const general = reports.filter((r) => r.workflowTrack !== "CLINICAL");
    const clinicalDone = clinical.filter((r) => r.status === "COMPLETED").length;
    const generalDone = general.filter((r) => r.status === "COMPLETED").length;
    return [
      {
        track: "Clinical Track",
        total: clinical.length,
        completed: clinicalDone,
        pending: clinical.length - clinicalDone,
      },
      {
        track: "Non-Clinical Track",
        total: general.length,
        completed: generalDone,
        pending: general.length - generalDone,
      },
    ];
  }, [reports]);

  const topDepartments = React.useMemo(
    () =>
      agg.departmentStats.slice(0, 10).map((d) => ({
        ...d,
        shortDept:
          d.department.length > 16 ? `${d.department.slice(0, 15)}…` : d.department,
      })),
    [agg.departmentStats]
  );

  const nonZeroGrades = React.useMemo(
    () => agg.gradeStats.filter((g) => g.count > 0),
    [agg.gradeStats]
  );

  const handleExportExcel = async () => {
    try {
      setExporting(true);
      await exportAcrToExcel(reports, cycleCode, weightsByEntity);
    } finally {
      setExporting(false);
    }
  };

  if (reports.length === 0) return null;

  return (
    <Card className="rounded-2xl shadow-xs overflow-hidden">
      <div className="px-4 sm:px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 bg-muted/20">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-teal-600/10 text-teal-700 dark:text-teal-300 flex items-center justify-center">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-foreground">
                Executive ACR Analytics & Performance Charts
              </h3>
              <Badge variant="secondary" className="text-[10px] font-semibold">
                {roleLabel} View
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Cycle {cycleCode} • {agg.totalStaff} Dossiers • {agg.completionRate}% Completed • Avg GM Score {agg.avgGmScore}%
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={exporting}
            onClick={handleExportExcel}
            className="h-8 text-xs font-semibold border-emerald-300 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800 gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            {exporting ? "Generating..." : "Excel Dashboard"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setExpanded((v) => !v)}
            className="h-8 text-xs font-semibold gap-1"
          >
            {expanded ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" /> Collapse
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" /> Expand Charts
              </>
            )}
          </Button>
        </div>
      </div>

      {expanded && (
        <CardContent className="p-4 sm:p-5 space-y-5">
          {/* Top Executive Mini-KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border bg-muted/30 p-3">
              <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
                <span>Completion Progress</span>
                <Users className="w-3.5 h-3.5 text-teal-600" />
              </div>
              <div className="mt-1 text-xl font-bold text-foreground">
                {agg.completionRate}%
              </div>
              <div className="text-[11px] text-muted-foreground">
                {agg.completedCount} of {agg.totalStaff} locked
              </div>
            </div>

            <div className="rounded-xl border bg-muted/30 p-3">
              <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
                <span>Avg Dept / GM Score</span>
                <TrendingUp className="w-3.5 h-3.5 text-indigo-600" />
              </div>
              <div className="mt-1 text-xl font-bold text-foreground">
                {agg.avgDeptScore}% / {agg.avgGmScore}%
              </div>
              <div className="text-[11px] text-muted-foreground">
                Dept vs. Calibrated
              </div>
            </div>

            <div className="rounded-xl border bg-muted/30 p-3">
              <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
                <span>Biometric Attendance</span>
                <BarChart3 className="w-3.5 h-3.5 text-sky-600" />
              </div>
              <div className="mt-1 text-xl font-bold text-foreground">
                {agg.avgAttendancePct}%
              </div>
              <div className="text-[11px] text-muted-foreground">
                Cycle average presence
              </div>
            </div>

            <div className="rounded-xl border bg-muted/30 p-3">
              <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
                <span>Increment / Promotion</span>
                <Award className="w-3.5 h-3.5 text-amber-600" />
              </div>
              <div className="mt-1 text-xl font-bold text-foreground">
                {agg.incrementCount} / {agg.promotionCount}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Recommended staff
              </div>
            </div>
          </div>

          {/* 4 Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Chart 1: Department Performance (Dept vs GM Score + Headcount) */}
            <div className="rounded-xl border p-4 bg-background">
              <div className="mb-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  Department Performance (Dept vs. GM Score %)
                </h4>
                <p className="text-[11px] text-muted-foreground">
                  Top departments ranked by average calibrated score
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={topDepartments}
                    margin={{ top: 8, right: 12, left: -12, bottom: 24 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis
                      dataKey="shortDept"
                      tick={{ fontSize: 10 }}
                      angle={-20}
                      textAnchor="end"
                      interval={0}
                    />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{ fontSize: "12px", borderRadius: "10px" }}
                    />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    <Bar
                      dataKey="avgDeptScore"
                      name="Avg Dept %"
                      fill="#6366f1"
                      radius={[4, 4, 0, 0]}
                    />
                    <Line
                      type="monotone"
                      dataKey="avgGmScore"
                      name="Avg GM %"
                      stroke="#0d9488"
                      strokeWidth={2.5}
                      dot={{ r: 3 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 2: Grade Distribution Pie / Donut */}
            <div className="rounded-xl border p-4 bg-background">
              <div className="mb-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  ACR Grade Distribution
                </h4>
                <p className="text-[11px] text-muted-foreground">
                  Breakdown by final / latest recommended grade band
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={nonZeroGrades}
                      dataKey="count"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={82}
                      paddingAngle={2}
                      label={({ name, value }) => `${name}: ${value}`}
                      labelLine={false}
                    >
                      {nonZeroGrades.map((entry) => (
                        <Cell
                          key={entry.gradeKey}
                          fill={GRADE_COLORS[entry.gradeKey] || "#64748b"}
                        />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{ fontSize: "12px", borderRadius: "10px" }}
                    />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 3: Workflow Stage Pipeline Funnel */}
            <div className="rounded-xl border p-4 bg-background">
              <div className="mb-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  Workflow Stage Pipeline Funnel
                </h4>
                <p className="text-[11px] text-muted-foreground">
                  Live dossier count across each appraisal stage
                </p>
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={agg.stageStats}
                    margin={{ top: 8, right: 12, left: -16, bottom: 16 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={0} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{ fontSize: "12px", borderRadius: "10px" }}
                    />
                    <Bar
                      dataKey="count"
                      name="Dossiers"
                      fill="#0d9488"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Chart 4: Clinical vs. Non-Clinical Completion Split */}
            <div className="rounded-xl border p-4 bg-background">
              <div className="mb-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  Clinical vs. Non-Clinical Track Progress
                </h4>
                <p className="text-[11px] text-muted-foreground">
                  Completed vs. pending dossiers by workflow track
                </p>
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={trackStats}
                    margin={{ top: 8, right: 12, left: -16, bottom: 12 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="track" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{ fontSize: "12px", borderRadius: "10px" }}
                    />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    <Bar
                      dataKey="completed"
                      name="Completed"
                      stackId="a"
                      fill="#059669"
                      radius={[0, 0, 0, 0]}
                    />
                    <Bar
                      dataKey="pending"
                      name="In Progress"
                      stackId="a"
                      fill="#f59e0b"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </CardContent>
      )}
    </Card>
  );
}
