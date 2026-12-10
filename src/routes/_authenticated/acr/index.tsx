import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { Badge } from "@/ui/badge";
import { Button } from "@/ui/button";
import { Card, CardContent } from "@/ui/card";
import { Input } from "@/ui/input";
import { Label } from "@/ui/label";
import { Textarea } from "@/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Activity,
  ArrowRight,
  Award,
  Bell,
  Building2,
  Calendar,
  ChevronRight,
  CircleCheck,
  ClipboardCheck,
  Clock,
  Download,
  FastForward,
  FileText,
  History,
  ListChecks,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  UserCog,
  UserX,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  CATEGORY_LABELS,
  DEFAULT_ACR_SCORE_BLEND_WEIGHTS,
  DEFAULT_HR_ACR_KPIS,
  GRADE_STYLES,
  ROLE_META,
  WORKFLOW_STAGES,
  computeCompositeAcrScoreClient,
  computeHrKpiWeightedScoreClient,
  computeWeightedScoreClient,
  getGradeFromScoreClient,
  rebalanceWeightsTo100,
  type AcrActorRole,
  type AcrCycle,
  type AcrExemptionRow,
  type AcrGrade,
  type AcrHrKpiItem,
  type AcrMeResponse,
  type AcrReport,
  type AcrScoreBlendWeights,
} from "../../../components/acr/AcrTypes";
import {
  AcrSettingsModal,
  AddSingleAcrDialog,
  AuditTrailDrawer,
  DepartmentKpiModal,
  InitializeCycleDialog,
  ReassignOfficerModal,
  ReturnReasonModal,
  SkipStageModal,
  StaffExemptionsModal,
  StaffKpiModal,
} from "../../../components/acr/AcrModals";
import { AcrAnalyticsDashboard } from "../../../components/acr/AcrAnalyticsDashboard";
import { exportAcrToExcel } from "../../../lib/acr-excel-export";
import { exportAcrDossierPdf } from "../../../lib/acr-pdf";

export const Route = createFileRoute("/_authenticated/acr/")({
  component: AcrGovernancePage,
});

function AcrGovernancePage() {
  const queryClient = useQueryClient();

  const [selectedEntity, setSelectedEntity] = React.useState<string>("ALL");
  const [selectedCycleId, setSelectedCycleId] = React.useState<number | null>(null);
  const [activeRole, setActiveRole] = React.useState<AcrActorRole | null>(null);
  const [hrInspectingForm, setHrInspectingForm] = React.useState(false);
  const [selectedRecordId, setSelectedRecordId] = React.useState<number | null>(null);
  const [stageFilter, setStageFilter] = React.useState<string>("ALL");
  const [categoryFilter, setCategoryFilter] = React.useState<string>("ALL");
  const [searchQuery, setSearchQuery] = React.useState("");

  // Modals & Drawers
  const [showAuditDrawer, setShowAuditDrawer] = React.useState(false);
  const [showInitDialog, setShowInitDialog] = React.useState(false);
  const [showAddSingleDialog, setShowAddSingleDialog] = React.useState(false);
  const [showSettingsModal, setShowSettingsModal] = React.useState(false);
  const [showReassignModal, setShowReassignModal] = React.useState(false);
  const [showReturnModal, setShowReturnModal] = React.useState(false);
  const [skipTargetReport, setSkipTargetReport] = React.useState<AcrReport | null>(null);
  const [showExemptionsModal, setShowExemptionsModal] = React.useState(false);
  const [showDeptKpiModal, setShowDeptKpiModal] = React.useState(false);
  const [kpiTargetReport, setKpiTargetReport] = React.useState<AcrReport | null>(null);
  const [editingKpis, setEditingKpis] = React.useState(false);
  const [exemptTargetStaff, setExemptTargetStaff] = React.useState<{
    staffSource: "hospital" | "acon";
    staffId: number;
    employeeName: string;
  } | null>(null);

  // Local editable draft state for current dossier
  const [draftReport, setDraftReport] = React.useState<AcrReport | null>(null);

  // 1. Load actor permissions & role queues
  const meQuery = useQuery({
    queryKey: ["acr-me"],
    queryFn: async () => {
      const res = await fetch("/api/acr/me");
      if (!res.ok) throw new Error("Failed to load ACR profile");
      return res.json() as Promise<AcrMeResponse>;
    },
  });

  // 2. Load cycles
  const cyclesQuery = useQuery({
    queryKey: ["acr-cycles"],
    queryFn: async () => {
      const res = await fetch("/api/acr/cycles");
      if (!res.ok) throw new Error("Failed to load ACR cycles");
      return res.json() as Promise<AcrCycle[]>;
    },
  });

  const exemptionsQuery = useQuery({
    queryKey: ["acr-exemptions"],
    enabled: Boolean(meQuery.data?.isHr),
    queryFn: async () => {
      const res = await fetch("/api/acr/exemptions");
      if (!res.ok) throw new Error("Failed to load ACR exemptions");
      return res.json() as Promise<AcrExemptionRow[]>;
    },
  });

  const cycles = cyclesQuery.data ?? [];
  const activeCycle = React.useMemo(() => {
    if (selectedCycleId) {
      return cycles.find((c) => c.id === selectedCycleId) || cycles[0] || null;
    }
    return cycles.find((c) => c.status === "active") || cycles[0] || null;
  }, [cycles, selectedCycleId]);

  React.useEffect(() => {
    if (!activeRole && meQuery.data?.availableRoles?.length) {
      // Prefer HR_ADMIN if available, else first actionable queue role
      const roles = meQuery.data.availableRoles;
      const counts = meQuery.data.pendingCounts;
      if (roles.includes("HR_ADMIN")) setActiveRole("HR_ADMIN");
      else if (roles.includes("MD") && counts.mdApproval > 0) setActiveRole("MD");
      else if (roles.includes("MS") && counts.msReview > 0) setActiveRole("MS");
      else if (roles.includes("GM") && counts.gmReview > 0) setActiveRole("GM");
      else if (roles.includes("AGM") && counts.agmReview > 0) setActiveRole("AGM");
      else if (roles.includes("NURSING_SUPER") && counts.nursingSuperReview > 0)
        setActiveRole("NURSING_SUPER");
      else if (roles.includes("DEPT_INCHARGE") && counts.deptReview > 0)
        setActiveRole("DEPT_INCHARGE");
      else if (roles.includes("EMPLOYEE")) setActiveRole("EMPLOYEE");
      else setActiveRole(roles[0]);
    }
  }, [meQuery.data, activeRole]);

  // 3. Load reports for selected cycle + entity
  const scopeParam =
    activeRole === "EMPLOYEE"
      ? "mine"
      : activeRole === "DEPT_INCHARGE"
        ? "team"
        : activeRole === "NURSING_SUPER"
          ? "nursing_super"
          : "all";

  const reportsQuery = useQuery({
    queryKey: ["acr-reports", activeCycle?.id, selectedEntity, scopeParam],
    enabled: Boolean(activeCycle?.id) && Boolean(activeRole),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (activeCycle?.id) params.set("cycleId", String(activeCycle.id));
      if (selectedEntity) params.set("entity", selectedEntity);
      if (scopeParam) params.set("scope", scopeParam);
      const res = await fetch(`/api/acr/reports?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to load ACR dossiers");
      return res.json() as Promise<{
        cycleId: number | null;
        stageCounts: Record<string, number>;
        reports: AcrReport[];
      }>;
    },
  });

  const allReports = reportsQuery.data?.reports ?? [];
  const stageCounts = reportsQuery.data?.stageCounts ?? {};

  const filteredReports = React.useMemo(() => {
    return allReports.filter((r) => {
      if (stageFilter !== "ALL" && r.status !== stageFilter) return false;
      if (categoryFilter !== "ALL" && r.staffCategory !== categoryFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hay = `${r.acrNumber} ${r.employeeName} ${r.employeeCode} ${r.departmentName} ${r.designation} ${r.reportingOfficerName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allReports, stageFilter, categoryFilter, searchQuery]);

  const selectedReport = React.useMemo(() => {
    if (selectedRecordId) {
      const found =
        filteredReports.find((r) => r.id === selectedRecordId) ||
        allReports.find((r) => r.id === selectedRecordId);
      if (found) return found;
    }
    return filteredReports[0] || allReports[0] || null;
  }, [filteredReports, allReports, selectedRecordId]);

  React.useEffect(() => {
    if (selectedReport) {
      setDraftReport(JSON.parse(JSON.stringify(selectedReport)));
    } else {
      setDraftReport(null);
    }
    setEditingKpis(false);
  }, [selectedReport]);

  const invalidateAcr = () => {
    queryClient.invalidateQueries({ queryKey: ["acr-reports"] });
    queryClient.invalidateQueries({ queryKey: ["acr-me"] });
  };

  // Mutations
  const releaseAllMutation = useMutation({
    mutationFn: async () => {
      if (!activeCycle?.id) return;
      const res = await fetch(`/api/acr/cycles/${activeCycle.id}/release-all`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to release drafts");
      return data;
    },
    onSuccess: (data) => {
      toast.success(`Released ${data?.releasedCount ?? 0} draft dossiers to staff.`);
      invalidateAcr();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const syncAllBioMutation = useMutation({
    mutationFn: async () => {
      if (!activeCycle?.id) return;
      const res = await fetch(`/api/acr/cycles/${activeCycle.id}/sync-biometrics`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to sync biometric data");
      return data;
    },
    onSuccess: (data) => {
      toast.success(`Synced biometric & CBT data for ${data?.syncedCount ?? 0} dossiers.`);
      invalidateAcr();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const syncSingleBioMutation = useMutation({
    mutationFn: async (reportId: number) => {
      const res = await fetch(`/api/acr/reports/${reportId}/sync-biometric`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to sync biometric stats");
      return data as AcrReport;
    },
    onSuccess: (updated) => {
      toast.success(`Biometric stats refreshed for ${updated.employeeName}.`);
      invalidateAcr();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const nudgeMutation = useMutation({
    mutationFn: async (reportId: number) => {
      const res = await fetch(`/api/acr/reports/${reportId}/nudge`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send reminder");
      return data;
    },
    onSuccess: (data) => {
      toast.success(
        `Reminder logged${data.notified ? " & ERP notification dispatched" : ""} to ${data.targetName}.`
      );
      invalidateAcr();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const releaseSingleMutation = useMutation({
    mutationFn: async (reportId: number) => {
      const res = await fetch(`/api/acr/reports/${reportId}/release`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to release dossier");
      return data as AcrReport;
    },
    onSuccess: (updated) => {
      toast.success(`Released ${updated.acrNumber} to ${updated.employeeName}.`);
      invalidateAcr();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const selfAppraisalMutation = useMutation({
    mutationFn: async ({ report, submit }: { report: AcrReport; submit: boolean }) => {
      const res = await fetch(`/api/acr/reports/${report.id}/self-appraisal`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keyAchievements: report.keyAchievements,
          nabhTrainingAttended: report.nabhTrainingAttended,
          challengesFaced: report.challengesFaced,
          scores: report.scores.map((s) => ({
            criterionCode: s.criterionCode,
            selfScore:
              s.selfScore !== null && s.selfScore !== undefined && s.selfScore !== ""
                ? Number(s.selfScore)
                : null,
          })),
          submit,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save self-appraisal");
      return { data: data as AcrReport, submit };
    },
    onSuccess: ({ data, submit }) => {
      toast.success(
        submit
          ? `Self-appraisal submitted to ${data.reportingOfficerName}.`
          : "Self-appraisal draft saved."
      );
      invalidateAcr();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const deptReviewMutation = useMutation({
    mutationFn: async ({ report, submit }: { report: AcrReport; submit: boolean }) => {
      const res = await fetch(`/api/acr/reports/${report.id}/dept-review`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportingRemarks: report.reportingRemarks,
          integrity: report.integrity || "Beyond Doubt",
          scores: report.scores.map((s) => ({
            criterionCode: s.criterionCode,
            reportingScore:
              s.reportingScore !== null &&
                s.reportingScore !== undefined &&
                s.reportingScore !== ""
                ? Number(s.reportingScore)
                : null,
            evaluatorComment: s.evaluatorComment || "",
          })),
          submit,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save Dept. In-Charge review");
      return { data: data as AcrReport, submit };
    },
    onSuccess: ({ data, submit }) => {
      toast.success(
        submit
          ? data.workflowTrack === "CLINICAL"
            ? `Department review submitted and forwarded to ${data.nursingSuperOfficerName || "Nursing Supervisors"}.`
            : "Department review submitted and forwarded to HR / AGM / GM (Parallel Review)."
          : "Department review draft saved."
      );
      invalidateAcr();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const nursingSuperMutation = useMutation({
    mutationFn: async ({ report, submit }: { report: AcrReport; submit: boolean }) => {
      const res = await fetch(`/api/acr/reports/${report.id}/nursing-super-review`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nursingSuperRemarks: report.nursingSuperRemarks,
          nursingSuperDecision: report.nursingSuperDecision || "Verified Competent",
          nursingSuperScore:
            report.nursingSuperScore !== null && report.nursingSuperScore !== undefined
              ? Number(report.nursingSuperScore)
              : null,
          scores: report.scores.map((s) => ({
            criterionCode: s.criterionCode,
            nursingSuperScore:
              s.nursingSuperScore !== null &&
                s.nursingSuperScore !== undefined &&
                s.nursingSuperScore !== ""
                ? Number(s.nursingSuperScore)
                : null,
          })),
          submit,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save Nursing Supervisor review");
      return { data: data as AcrReport, submit };
    },
    onSuccess: ({ submit }) => {
      toast.success(
        submit
          ? "Nursing Supervisor verification completed and forwarded to HR / AGM / GM (Parallel Review)."
          : "Nursing Supervisor review saved."
      );
      invalidateAcr();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const hrReviewMutation = useMutation({
    mutationFn: async ({ report, submit }: { report: AcrReport; submit: boolean }) => {
      const hrKpis =
        report.hrKpiScores && report.hrKpiScores.length > 0
          ? report.hrKpiScores
          : DEFAULT_HR_ACR_KPIS;
      const res = await fetch(`/api/acr/reports/${report.id}/hr-review`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hrRemarks: report.hrRemarks,
          hrBiometricVerified: report.hrBiometricVerified,
          hrKpis: hrKpis.map((k) => ({
            code: k.code,
            section: k.section,
            title: k.title,
            description: k.description,
            weightage: Number(k.weightage),
            score:
              k.score !== null && k.score !== undefined && Number.isFinite(Number(k.score))
                ? Number(k.score)
                : null,
            comment: k.comment || "",
          })),
          submit,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save HR review");
      return { data: data as AcrReport, submit };
    },
    onSuccess: ({ data, submit }) => {
      toast.success(
        submit
          ? data.status === "MS_REVIEW_PENDING"
            ? `HR verification saved and forwarded to ${data.msOfficerName || "MS / COO"}.`
            : "HR verification submitted (awaiting AGM / GM parallel sign-offs)."
          : "HR verification notes saved."
      );
      invalidateAcr();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const agmReviewMutation = useMutation({
    mutationFn: async ({ report, submit }: { report: AcrReport; submit: boolean }) => {
      const res = await fetch(`/api/acr/reports/${report.id}/agm-review`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agmRemarks: report.agmRemarks,
          agmRecommendedGrade: report.agmRecommendedGrade || "NA",
          submit,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save AGM review");
      return { data: data as AcrReport, submit };
    },
    onSuccess: ({ data, submit }) => {
      toast.success(
        submit
          ? data.status === "MS_REVIEW_PENDING"
            ? `AGM review submitted and forwarded to ${data.msOfficerName || "MS / COO"}.`
            : "AGM review submitted (awaiting HR / GM parallel sign-offs)."
          : "AGM review saved."
      );
      invalidateAcr();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const gmReviewMutation = useMutation({
    mutationFn: async ({ report, submit }: { report: AcrReport; submit: boolean }) => {
      const res = await fetch(`/api/acr/reports/${report.id}/gm-review`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gmRemarks: report.gmRemarks,
          gmAdjustedScore:
            report.gmAdjustedScore !== null &&
              report.gmAdjustedScore !== undefined &&
              report.gmAdjustedScore !== ""
              ? Number(report.gmAdjustedScore)
              : null,
          gmRecommendedGrade: report.gmRecommendedGrade,
          recommendIncrement: report.recommendIncrement,
          recommendPromotion: report.recommendPromotion,
          submit,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save GM calibration");
      return { data: data as AcrReport, submit };
    },
    onSuccess: ({ data, submit }) => {
      toast.success(
        submit
          ? data.status === "MS_REVIEW_PENDING"
            ? `Endorsed by GM and forwarded to ${data.msOfficerName || "MS / COO"}.`
            : "GM review submitted (awaiting HR / AGM parallel sign-offs)."
          : "GM review draft saved."
      );
      invalidateAcr();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const msReviewMutation = useMutation({
    mutationFn: async ({ report, submit }: { report: AcrReport; submit: boolean }) => {
      const res = await fetch(`/api/acr/reports/${report.id}/ms-review`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          msRemarks: report.msRemarks,
          msAdjustedScore:
            report.msAdjustedScore !== null && report.msAdjustedScore !== undefined
              ? Number(report.msAdjustedScore)
              : null,
          msClinicalEndorsement: report.msClinicalEndorsement || "NA",
          msRecommendedGrade: report.msRecommendedGrade || "NA",
          submit,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save MS review");
      return { data: data as AcrReport, submit };
    },
    onSuccess: ({ data, submit }) => {
      toast.success(
        submit
          ? `Medical Superintendent endorsement completed and forwarded to ${data.acceptingOfficerName}.`
          : "MS review saved."
      );
      invalidateAcr();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const mdApprovalMutation = useMutation({
    mutationFn: async ({ report, submit }: { report: AcrReport; submit: boolean }) => {
      const res = await fetch(`/api/acr/reports/${report.id}/md-approval`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mdFinalRemarks: report.mdFinalRemarks,
          mdFinalGrade: report.mdFinalGrade,
          submit,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to complete MD countersignature");
      return { data: data as AcrReport, submit };
    },
    onSuccess: ({ data, submit }) => {
      toast.success(
        submit
          ? `${data.acrNumber} countersigned by Managing Director & locked.`
          : "MD remarks saved."
      );
      invalidateAcr();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const returnMutation = useMutation({
    mutationFn: async ({ reportId, reason }: { reportId: number; reason: string }) => {
      const res = await fetch(`/api/acr/reports/${reportId}/return`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to return ACR");
      return data as AcrReport;
    },
    onSuccess: (data) => {
      toast.success(`Returned ${data.acrNumber} to ${data.status.replaceAll("_", " ")}.`);
      setShowReturnModal(false);
      invalidateAcr();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const skipStageMutation = useMutation({
    mutationFn: async ({ reportId, reason }: { reportId: number; reason: string }) => {
      const res = await fetch(`/api/acr/reports/${reportId}/skip-stage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to skip stage");
      return data as AcrReport;
    },
    onSuccess: (data) => {
      toast.success(
        `Skipped stage on ${data.acrNumber}; advanced to ${data.status.replaceAll("_", " ")}.`
      );
      setSkipTargetReport(null);
      invalidateAcr();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const saveKpisMutation = useMutation({
    mutationFn: async (report: AcrReport) => {
      const res = await fetch(`/api/acr/reports/${report.id}/kpis`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kpis: report.scores.map((s) => ({
            criterionCode: s.criterionCode,
            criterionSection: s.criterionSection,
            criterionTitle: s.criterionTitle,
            criterionDescription: s.criterionDescription,
            weightage: Number(s.weightage || 0),
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save KPIs");
      return data as AcrReport;
    },
    onSuccess: (updated) => {
      toast.success(`Saved ${updated.scores.length} KPI(s) for ${updated.employeeName}.`);
      setEditingKpis(false);
      invalidateAcr();
    },
    onError: (err: any) => toast.error(err.message),
  });

  // Draft mutators
  const updateDraftField = <K extends keyof AcrReport>(field: K, value: AcrReport[K]) => {
    setDraftReport((prev) => (prev ? { ...prev, [field]: value } : prev));
  };

  const updateDraftHrKpi = (
    code: string,
    field: "score" | "comment",
    value: string
  ) => {
    setDraftReport((prev) => {
      if (!prev) return prev;
      const currentList: AcrHrKpiItem[] =
        prev.hrKpiScores && prev.hrKpiScores.length > 0
          ? prev.hrKpiScores
          : DEFAULT_HR_ACR_KPIS.map((d) => ({ ...d }));
      const nextList = currentList.map((item) => {
        if (item.code !== code) return item;
        if (field === "comment") {
          return { ...item, comment: value };
        }
        if (value.trim() === "") {
          return { ...item, score: null };
        }
        const parsed = parseFloat(value);
        if (!Number.isFinite(parsed)) return item;
        return { ...item, score: Math.max(0, Math.min(10, parsed)) };
      });
      return { ...prev, hrKpiScores: nextList };
    });
  };

  const updateDraftScore = (
    criterionCode: string,
    field: "selfScore" | "reportingScore" | "nursingSuperScore" | "evaluatorComment",
    value: string
  ) => {
    setDraftReport((prev) => {
      if (!prev) return prev;
      const nextScores = prev.scores.map((s) => {
        if (s.criterionCode !== criterionCode) return s;
        if (field === "evaluatorComment") {
          return { ...s, evaluatorComment: value };
        }
        if (value.trim() === "") {
          return { ...s, [field]: null };
        }
        const parsed = parseFloat(value);
        if (!Number.isFinite(parsed)) return s;
        const num = Math.max(0, Math.min(10, parsed));
        return { ...s, [field]: num };
      });
      if (field === "nursingSuperScore") {
        const hasAny = nextScores.some(
          (s) => s.nursingSuperScore !== null && s.nursingSuperScore !== undefined && s.nursingSuperScore !== ""
        );
        return {
          ...prev,
          scores: nextScores,
          nursingSuperScore: hasAny
            ? computeWeightedScoreClient(nextScores, "nursingSuper")
            : null,
        };
      }
      return { ...prev, scores: nextScores };
    });
  };

  const handleInspectRecord = (rec: AcrReport) => {
    setSelectedRecordId(rec.id);
    const stageObj = WORKFLOW_STAGES.find((s) => s.id === rec.status);
    const roles = meQuery.data?.availableRoles ?? [];
    if (stageObj && stageObj.role === "HR_ADMIN" && roles.includes("HR_ADMIN")) {
      setActiveRole("HR_ADMIN");
      setHrInspectingForm(true);
      return;
    }
    if (
      stageObj &&
      stageObj.role !== "LOCKED" &&
      roles.includes(stageObj.role)
    ) {
      setHrInspectingForm(false);
      setActiveRole(stageObj.role);
    } else if (roles.includes("HR_ADMIN")) {
      setActiveRole("HR_ADMIN");
      setHrInspectingForm(true);
    } else if (roles.includes("MD")) {
      setActiveRole("MD");
    } else if (roles.includes("MS")) {
      setActiveRole("MS");
    } else if (roles.includes("GM")) {
      setActiveRole("GM");
    } else if (roles.includes("AGM")) {
      setActiveRole("AGM");
    } else if (roles.includes("NURSING_SUPER")) {
      setActiveRole("NURSING_SUPER");
    } else if (roles.includes("DEPT_INCHARGE")) {
      setActiveRole("DEPT_INCHARGE");
    } else {
      setActiveRole("EMPLOYEE");
    }
  };

  const me = meQuery.data;

  const settingsQuery = useQuery({
    queryKey: ["acr-settings"],
    queryFn: async () => {
      const res = await fetch("/api/acr/settings");
      if (!res.ok) return [];
      return res.json() as Promise<
        Array<{
          entity: string;
          deptWeightPct?: number | null;
          nursingSuperWeightPct?: number | null;
          hrWeightPct?: number | null;
        }>
      >;
    },
  });

  const weightsByEntity = React.useMemo(() => {
    const map: Record<string, AcrScoreBlendWeights> = {};
    for (const row of settingsQuery.data ?? []) {
      map[row.entity] = {
        deptWeightPct: row.deptWeightPct ?? 40,
        nursingSuperWeightPct: row.nursingSuperWeightPct ?? 40,
        hrWeightPct: row.hrWeightPct ?? 20,
      };
    }
    return map;
  }, [settingsQuery.data]);

  const activeDraftWeights = draftReport
    ? weightsByEntity[draftReport.entity] ?? DEFAULT_ACR_SCORE_BLEND_WEIGHTS
    : DEFAULT_ACR_SCORE_BLEND_WEIGHTS;

  const availableRoles = me?.availableRoles ?? ["EMPLOYEE"];
  const currentSelfWeighted = draftReport
    ? computeWeightedScoreClient(draftReport.scores, "self")
    : 0;
  const currentReportingWeighted = draftReport
    ? computeWeightedScoreClient(draftReport.scores, "reporting")
    : 0;
  const currentNursingSuperWeighted = draftReport
    ? computeWeightedScoreClient(draftReport.scores, "nursingSuper")
    : 0;
  const currentCompositeScore = draftReport
    ? computeCompositeAcrScoreClient(draftReport, activeDraftWeights)
    : 0;
  const currentStageIdx = draftReport
    ? WORKFLOW_STAGES.findIndex((s) => s.id === draftReport.status)
    : 0;

  const isOwnRecord = (rec: AcrReport | null) =>
    Boolean(
      me?.staffId &&
      me?.staffSource &&
      rec &&
      Number(me.staffId) === Number(rec.staffId) &&
      me.staffSource === rec.staffSource
    );

  const isOwnDraftReport = isOwnRecord(draftReport);
  const hideHigherScoresFromEmployee =
    activeRole === "EMPLOYEE" && draftReport?.status !== "COMPLETED";
  const hideInchargeScoreFromViewer =
    hideHigherScoresFromEmployee || activeRole === "NURSING_SUPER";
  const isLocked = Boolean(draftReport?.isLocked || draftReport?.status === "COMPLETED");
  const canEditSelf =
    !isLocked &&
    activeRole === "EMPLOYEE" &&
    (draftReport?.status === "SELF_APPRAISAL_PENDING" || Boolean(me?.isHr));
  const canEditDept =
    !isLocked &&
    !isOwnDraftReport &&
    activeRole === "DEPT_INCHARGE" &&
    (draftReport?.status === "DEPT_REVIEW_PENDING" || Boolean(me?.isHr));
  const canEditNursingSuper =
    !isLocked &&
    !isOwnDraftReport &&
    activeRole === "NURSING_SUPER" &&
    (draftReport?.status === "NURSING_SUPER_REVIEW_PENDING" || Boolean(me?.isAdmin));
  const canEditHrReview =
    !isLocked &&
    !isOwnDraftReport &&
    activeRole === "HR_ADMIN" &&
    (draftReport?.status === "HR_AGM_GM_REVIEW_PENDING" || Boolean(me?.isAdmin));
  const canEditAgm =
    !isLocked &&
    !isOwnDraftReport &&
    activeRole === "AGM" &&
    (draftReport?.status === "HR_AGM_GM_REVIEW_PENDING" || Boolean(me?.isAdmin));
  const canEditGm =
    !isLocked &&
    !isOwnDraftReport &&
    activeRole === "GM" &&
    (draftReport?.status === "HR_AGM_GM_REVIEW_PENDING" || Boolean(me?.isAdmin));
  const canEditMs =
    !isLocked &&
    !isOwnDraftReport &&
    activeRole === "MS" &&
    (draftReport?.status === "MS_REVIEW_PENDING" || Boolean(me?.isAdmin));
  const canEditMd =
    !isLocked &&
    !isOwnDraftReport &&
    activeRole === "MD" &&
    (draftReport?.status === "MD_APPROVAL_PENDING" || Boolean(me?.isAdmin));
  const canHrSkipDraftReport =
    activeRole === "HR_ADMIN" &&
    Boolean(me?.isHr) &&
    !isLocked &&
    !isOwnDraftReport &&
    Boolean(draftReport && draftReport.status !== "DRAFT");
  const canEditKpiDefinitions = !isLocked && Boolean(me?.isHr);

  return (
    <div className="space-y-6">
      {/* Top Governance Banner */}
      <header className="rounded-2xl bg-slate-900 text-white border border-slate-800 shadow-sm overflow-hidden">
        <div className="px-4 sm:px-6 py-4 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-linear-to-br from-teal-500 to-emerald-600 flex items-center justify-center shadow-lg shrink-0">
              <ShieldCheck className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-bold tracking-tight text-base sm:text-lg text-white">
                  HR & ACR Governance Module
                </h1>
                <Badge variant="outline" className="text-[11px] font-semibold bg-teal-500/20 text-teal-300 border-teal-500/30">
                  NABH 5th Edition
                </Badge>
              </div>
              <p className="text-xs text-slate-400">
                Annual Confidential Report & Multi-Tier Performance Appraisal • ACME Hospital & Nursing College
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {/* Cycle Selector */}
            <div className="flex items-center gap-2 bg-slate-800/90 border border-slate-700 px-3 py-1 rounded-lg text-xs">
              <Calendar className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-slate-300">Cycle:</span>
              <Select
                value={activeCycle?.id ? String(activeCycle.id) : ""}
                onValueChange={(v) => setSelectedCycleId(Number(v))}
              >
                <SelectTrigger className="h-6 border-0 bg-transparent px-1 font-semibold text-white text-xs shadow-none focus:ring-0">
                  <SelectValue placeholder="Select cycle" />
                </SelectTrigger>
                <SelectContent>
                  {cycles.map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.code} ({c.status})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Entity Switcher */}
            <div className="flex bg-slate-800 p-1 rounded-lg border border-slate-700">
              {[
                { id: "ALL", label: "All Entities", short: "All" },
                {
                  id: "ACME Fertility & HealthCare Centre",
                  label: "ACME Fertility & HealthCare Centre",
                  short: "Hospital",
                },
                {
                  id: "Acme College of Nursing",
                  label: "Acme College of Nursing",
                  short: "Nursing College",
                },
              ].map((ent) => {
                const active = selectedEntity === ent.id;
                return (
                  <button
                    key={ent.id}
                    type="button"
                    onClick={() => {
                      setSelectedEntity(ent.id);
                      setStageFilter("ALL");
                    }}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all flex items-center gap-1.5 ${active
                        ? "bg-teal-600 text-white shadow-sm"
                        : "text-slate-300 hover:text-white"
                      }`}
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    <span className="hidden md:inline">{ent.label}</span>
                    <span className="md:hidden">{ent.short}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Role Perspective Switcher */}
        <div className="bg-slate-800/80 border-t border-slate-700/80 px-4 sm:px-6 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <UserCheck className="w-4 h-4 text-teal-400 shrink-0" />
            <span className="font-semibold uppercase tracking-wider text-slate-400">
              Active Workspace Role:
            </span>
            <span className="text-slate-200 font-medium">{me?.displayName}</span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {availableRoles.map((roleId) => {
              const meta = ROLE_META[roleId];
              const isSelected = activeRole === roleId;
              const badgeCount =
                roleId === "HR_ADMIN"
                  ? me?.pendingCounts.hrReview ?? 0
                  : roleId === "EMPLOYEE"
                    ? me?.pendingCounts.selfAppraisal ?? 0
                    : roleId === "DEPT_INCHARGE"
                      ? me?.pendingCounts.deptReview ?? 0
                      : roleId === "NURSING_SUPER"
                        ? me?.pendingCounts.nursingSuperReview ?? 0
                        : roleId === "AGM"
                          ? me?.pendingCounts.agmReview ?? 0
                          : roleId === "GM"
                            ? me?.pendingCounts.gmReview ?? 0
                            : roleId === "MS"
                              ? me?.pendingCounts.msReview ?? 0
                              : roleId === "MD"
                                ? me?.pendingCounts.mdApproval ?? 0
                                : 0;

              return (
                <button
                  key={roleId}
                  type="button"
                  onClick={() => {
                    setActiveRole(roleId);
                    if (roleId === "HR_ADMIN") setHrInspectingForm(false);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-2 border ${isSelected
                      ? "bg-white text-slate-900 border-white shadow-sm"
                      : "bg-slate-900/60 text-slate-300 border-slate-700 hover:bg-slate-700/60 hover:text-white"
                    }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${isSelected ? "bg-teal-600" : "bg-slate-500"
                      }`}
                  />
                  <span className="font-semibold">{meta.title}</span>
                  {badgeCount > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${isSelected
                          ? "bg-teal-600 text-white"
                          : "bg-amber-500/20 text-amber-300"
                        }`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Governance Pipeline */}
      <Card className="rounded-2xl shadow-xs">
        <CardContent className="p-4 sm:p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
                <Activity className="w-4 h-4 text-teal-600" />
                ACR Governance Pipeline ({selectedEntity === "ALL" ? "All Entities" : selectedEntity})
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Clinical (Dept Master): Staff → Dept In-Charge → Nursing Super → HR / AGM / GM (Parallel) → MS/COO → MD  •  Non-Clinical: Staff → Dept In-Charge → HR / AGM / GM (Parallel) → MS/COO → MD
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {stageFilter !== "ALL" && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setStageFilter("ALL")}
                  className="text-xs h-8 gap-1"
                >
                  <RotateCcw className="w-3 h-3" /> Reset Filter
                </Button>
              )}
              {draftReport && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setShowAuditDrawer(true)}
                  className="text-xs h-8 bg-slate-900 text-white hover:bg-slate-800 gap-1.5"
                >
                  <History className="w-3.5 h-3.5 text-teal-400" />
                  Confidential Audit Trail ({draftReport.auditLogs?.length || 0})
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
            {WORKFLOW_STAGES.map((stage, idx) => {
              const count = stageCounts[stage.id] || 0;
              const isFiltered = stageFilter === stage.id;
              const isCurrentRecordStage =
                draftReport?.status === stage.id &&
                !(activeRole === "HR_ADMIN" && !hrInspectingForm);
              const isCompleted = stage.id === "COMPLETED";

              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => setStageFilter(isFiltered ? "ALL" : stage.id)}
                  className={`relative text-left p-2.5 rounded-xl border transition-all group ${isFiltered
                      ? "bg-teal-50/90 dark:bg-teal-950/40 border-teal-500 ring-2 ring-teal-500/20"
                      : isCurrentRecordStage
                        ? "bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-400"
                        : "bg-muted/40 border-border hover:border-teal-400 hover:bg-card"
                    }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] font-bold text-muted-foreground">
                      {stage.trackTag || "ALL"}
                    </span>
                    <span
                      className={`text-[11px] font-bold px-1.5 py-0.5 rounded-full ${isCompleted
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300"
                          : count > 0
                            ? "bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-300"
                            : "bg-muted text-muted-foreground"
                        }`}
                    >
                      {count}
                    </span>
                  </div>
                  <div className="font-semibold text-xs text-foreground leading-snug">
                    {stage.short}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground">
                    <span className="truncate">{stage.subtitle}</span>
                    {idx < WORKFLOW_STAGES.length - 1 && (
                      <ChevronRight className="w-3 h-3 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* =================================================================== */}
      {/* VIEW 1: HR ADMIN TRACKING & OPERATIONS DASHBOARD                   */}
      {/* =================================================================== */}
      {activeRole === "HR_ADMIN" && !hrInspectingForm ? (
        <div className="space-y-6">
          {/* 4 KPI Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="rounded-2xl shadow-xs">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Total Staff in Cycle
                  </span>
                  <Users className="w-4 h-4 text-teal-600" />
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-2xl font-bold">{allReports.length}</span>
                  <span className="text-xs text-emerald-600 font-medium">Enrolled</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {activeCycle?.title || "Active Cycle"}
                </p>
              </CardContent>
            </Card>

            <Card className="rounded-2xl shadow-xs">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Dept & Nursing Super Queue
                  </span>
                  <ClipboardCheck className="w-4 h-4 text-indigo-600" />
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-2xl font-bold">
                    {(stageCounts["DEPT_REVIEW_PENDING"] || 0) +
                      (stageCounts["NURSING_SUPER_REVIEW_PENDING"] || 0)}
                  </span>
                  <span className="text-xs text-indigo-600 font-medium">Level 1 & Clinical</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Dept ({stageCounts["DEPT_REVIEW_PENDING"] || 0}) • NS ({stageCounts["NURSING_SUPER_REVIEW_PENDING"] || 0})
                </p>
              </CardContent>
            </Card>

            <Card className="rounded-2xl shadow-xs">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    HR/AGM/GM, MS & MD Queue
                  </span>
                  <Award className="w-4 h-4 text-amber-600" />
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-2xl font-bold">
                    {(stageCounts["HR_AGM_GM_REVIEW_PENDING"] || 0) +
                      (stageCounts["MS_REVIEW_PENDING"] || 0) +
                      (stageCounts["MD_APPROVAL_PENDING"] || 0)}
                  </span>
                  <span className="text-xs text-amber-600 font-medium">Executive Queue</span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  HR/AGM/GM ({stageCounts["HR_AGM_GM_REVIEW_PENDING"] || 0}) • MS/COO ({stageCounts["MS_REVIEW_PENDING"] || 0}) • MD ({stageCounts["MD_APPROVAL_PENDING"] || 0})
                </p>
              </CardContent>
            </Card>

            <Card className="rounded-2xl shadow-xs">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Finalized & Locked
                  </span>
                  <Lock className="w-4 h-4 text-emerald-600" />
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-2xl font-bold">{stageCounts["COMPLETED"] || 0}</span>
                  <span className="text-xs text-emerald-600 font-medium">
                    Ready for Increment
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Synced for ACME Payroll Increment Review
                </p>
              </CardContent>
            </Card>
          </div>

          <AcrAnalyticsDashboard
            reports={allReports}
            cycleCode={activeCycle?.code || "ACR"}
            roleLabel="HR / Admin"
            weightsByEntity={weightsByEntity}
            defaultOpen={true}
          />

          {/* HR Operations Bar + Tracking Table */}
          <Card className="rounded-2xl shadow-xs overflow-hidden">
            <div className="p-4 sm:p-5 border-b flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold">
                  Department-Wise ACR Tracking & Reporting Hierarchy
                </h3>
                <p className="text-xs text-muted-foreground">
                  Enroll active staff, sync biometric discipline, dispatch reminders, or open any staff dossier
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setShowInitDialog(true)}
                  className="h-8 text-xs font-semibold bg-teal-600 text-white hover:bg-teal-700 gap-1.5"
                >
                  <Users className="w-3.5 h-3.5" /> Enroll / New Cycle
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowAddSingleDialog(true)}
                  className="h-8 text-xs font-semibold gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Staff ACR
                </Button>
                {(stageCounts["DRAFT"] || 0) > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={releaseAllMutation.isPending}
                    onClick={() => releaseAllMutation.mutate()}
                    className="h-8 text-xs font-semibold bg-sky-600 text-white hover:bg-sky-700 gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" /> Release Drafts ({stageCounts["DRAFT"]})
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={syncAllBioMutation.isPending}
                  onClick={() => syncAllBioMutation.mutate()}
                  className="h-8 text-xs font-semibold gap-1.5"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${syncAllBioMutation.isPending ? "animate-spin" : ""}`}
                  />
                  Sync Biometrics
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowSettingsModal(true)}
                  className="h-8 text-xs font-semibold gap-1.5"
                >
                  <Settings2 className="w-3.5 h-3.5" /> Officer Chain Settings
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowDeptKpiModal(true)}
                  className="h-8 text-xs font-semibold gap-1.5"
                >
                  <ListChecks className="w-3.5 h-3.5 text-teal-600" /> Dept & Category KPIs
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setExemptTargetStaff(null);
                    setShowExemptionsModal(true);
                  }}
                  className="h-8 text-xs font-semibold border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 hover:bg-rose-100/80 gap-1.5"
                >
                  <UserX className="w-3.5 h-3.5" />
                  Exempted Staff ({exemptionsQuery.data?.length ?? 0})
                </Button>
                {filteredReports.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      exportAcrToExcel(
                        filteredReports,
                        activeCycle?.code || "ACR",
                        weightsByEntity
                      )
                    }
                    className="h-8 text-xs font-semibold border-emerald-300 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800 gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> Excel Report
                  </Button>
                )}
              </div>
            </div>

            {/* Search & Category Filter */}
            <div className="px-4 sm:px-5 py-3 bg-muted/30 border-b flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search staff, ACR ID, department, or in-charge..."
                  className="h-8 pl-9 pr-3 text-xs bg-background"
                />
              </div>
              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger className="h-8 w-[220px] text-xs bg-background">
                  <SelectValue placeholder="All Staff Categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Staff Categories</SelectItem>
                  {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                    <SelectItem key={k} value={k}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {reportsQuery.isLoading ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                Loading ACR dossiers...
              </div>
            ) : filteredReports.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <ShieldCheck className="w-10 h-10 text-teal-600 mx-auto opacity-80" />
                <div className="font-semibold text-sm">No ACR dossiers match this filter</div>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  {allReports.length === 0
                    ? "Initialize this appraisal cycle to automatically enroll active ACME Hospital & Nursing College staff, resolve their Reporting Officers, and sync biometric attendance."
                    : "Try clearing your stage, category, or search filters."}
                </p>
                {allReports.length === 0 && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setShowInitDialog(true)}
                    className="bg-teal-600 text-white text-xs font-bold hover:bg-teal-700"
                  >
                    Enroll Active Staff Now
                  </Button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-muted/50 border-b text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      <th className="py-3 px-4">Employee & ACR ID</th>
                      <th className="py-3 px-4">Department & Category</th>
                      <th className="py-3 px-4">Dept. In-Charge (Reporting)</th>
                      <th className="py-3 px-4">Biometric Discipline</th>
                      <th className="py-3 px-4">Weighted Score</th>
                      <th className="py-3 px-4">Current Stage</th>
                      <th className="py-3 px-4 text-right">HR Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y text-sm">
                    {filteredReports.map((rec) => {
                      const score = computeCompositeAcrScoreClient(
                        rec,
                        weightsByEntity[rec.entity] ?? DEFAULT_ACR_SCORE_BLEND_WEIGHTS
                      );
                      const stageMeta = WORKFLOW_STAGES.find((s) => s.id === rec.status);
                      return (
                        <tr key={rec.id} className="hover:bg-muted/30 transition-colors">
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-foreground">{rec.employeeName}</div>
                            <div className="text-xs text-muted-foreground">
                              <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                                {rec.acrNumber}
                              </span>{" "}
                              • {rec.employeeCode} • {rec.designation}
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <Badge variant="secondary" className="rounded-md font-medium">
                                {rec.departmentName}
                              </Badge>
                              <Badge
                                variant="secondary"
                                className={`rounded text-[10px] font-bold ${rec.workflowTrack === "CLINICAL"
                                    ? "bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300"
                                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                  }`}
                              >
                                {rec.workflowTrack === "CLINICAL" ? "Clinical" : "Non-Clinical"}
                              </Badge>
                            </div>
                            <div className="text-[11px] text-muted-foreground mt-0.5">
                              {CATEGORY_LABELS[rec.staffCategory] || rec.staffCategory}
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-medium text-xs">{rec.reportingOfficerName}</div>
                            <div className="text-[11px] text-muted-foreground">
                              {rec.reportingTitle}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-xs">
                            <div className="font-medium">
                              {rec.daysPresent}/{rec.totalWorkingDays} Days
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {rec.unapprovedAbsences} Unapproved • {rec.lateMarksCount} Late
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-bold">{score}%</div>
                            {rec.gmAdjustedScore !== null && rec.gmAdjustedScore !== undefined && (
                              <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                GM: {rec.gmAdjustedScore}%
                              </div>
                            )}
                            {rec.msAdjustedScore !== null && rec.msAdjustedScore !== undefined && (
                              <div className="text-[11px] font-semibold text-purple-700 dark:text-purple-300">
                                MS: {rec.msAdjustedScore}%
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            <Badge
                              variant="secondary"
                              className={`gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${rec.status === "COMPLETED"
                                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                  : rec.status === "MD_APPROVAL_PENDING"
                                    ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                                    : rec.status === "HR_AGM_GM_REVIEW_PENDING"
                                      ? "bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300"
                                      : rec.status === "DEPT_REVIEW_PENDING"
                                        ? "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
                                        : "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                                }`}
                            >
                              {rec.status === "COMPLETED" ? (
                                <Lock className="w-3 h-3" />
                              ) : (
                                <Clock className="w-3 h-3" />
                              )}
                              {stageMeta?.label}
                            </Badge>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {rec.status === "DRAFT" && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="xs"
                                  onClick={() => releaseSingleMutation.mutate(rec.id)}
                                  className="h-7 px-2.5 text-xs font-medium bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100"
                                >
                                  Release
                                </Button>
                              )}
                              {rec.status !== "COMPLETED" && rec.status !== "DRAFT" && (
                                <>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="xs"
                                    disabled={nudgeMutation.isPending}
                                    onClick={() => nudgeMutation.mutate(rec.id)}
                                    title="Send ERP Nudge"
                                    className="h-7 px-2.5 text-xs font-medium bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100 gap-1"
                                  >
                                    <Bell className="w-3.5 h-3.5" /> Nudge
                                  </Button>
                                  {Boolean(me?.isHr) && !isOwnRecord(rec) && (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="xs"
                                      onClick={() => setSkipTargetReport(rec)}
                                      title="Skip current workflow stage"
                                      className="h-7 px-2.5 text-xs font-medium bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100 gap-1"
                                    >
                                      <FastForward className="w-3.5 h-3.5" /> Skip
                                    </Button>
                                  )}
                                </>
                              )}
                              {!rec.isLocked && rec.status !== "COMPLETED" && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="xs"
                                  onClick={() => setKpiTargetReport(rec)}
                                  title="Add or customize KPIs for this staff member"
                                  className="h-7 px-2.5 text-xs font-medium bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100 gap-1"
                                >
                                  <ListChecks className="w-3.5 h-3.5" /> KPIs
                                </Button>
                              )}
                              {rec.status !== "COMPLETED" && !isOwnRecord(rec) && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="xs"
                                  onClick={() => {
                                    setExemptTargetStaff({
                                      staffSource: rec.staffSource,
                                      staffId: rec.staffId,
                                      employeeName: rec.employeeName,
                                    });
                                    setShowExemptionsModal(true);
                                  }}
                                  title="Exempt staff from entire ACR process"
                                  className="h-7 px-2.5 text-xs font-medium bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100 gap-1"
                                >
                                  <UserX className="w-3.5 h-3.5" /> Exempt
                                </Button>
                              )}
                              <Button
                                type="button"
                                size="xs"
                                onClick={() => handleInspectRecord(rec)}
                                className="h-7 px-3 text-xs font-semibold bg-teal-600 text-white hover:bg-teal-700 gap-1"
                              >
                                Open Form <ArrowRight className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      ) : (
        /* ================================================================= */
        /* VIEW 2: APPRAISAL FORM & REVIEW WORKSPACE                         */
        /* ================================================================= */
        <div className="space-y-4">
          {(activeRole === "MS" || activeRole === "MD") && (
            <AcrAnalyticsDashboard
              reports={allReports}
              cycleCode={activeCycle?.code || "ACR"}
              roleLabel={ROLE_META[activeRole].title}
              weightsByEntity={weightsByEntity}
              defaultOpen={true}
            />
          )}
          {activeRole === "HR_ADMIN" && hrInspectingForm && (
            <div className="flex items-center justify-between bg-card border rounded-xl px-4 py-2.5">
              <span className="text-xs text-muted-foreground">
                Inspecting Dossier in HR Mode • {draftReport?.acrNumber}
              </span>
              <Button
                type="button"
                variant="link"
                size="xs"
                onClick={() => setHrInspectingForm(false)}
                className="text-xs font-semibold text-teal-700 h-auto p-0 gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Back to HR Tracking Table
              </Button>
            </div>
          )}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Sidebar: Dossier Selector + Approval Chain */}
            <aside className="lg:col-span-4 space-y-4">
              <Card className="rounded-2xl shadow-xs">
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      Staff Appraisal Files
                    </h3>
                    <Badge variant="secondary" className="text-xs font-semibold text-teal-700 bg-teal-50 dark:bg-teal-950/50 dark:text-teal-300 rounded-md">
                      {filteredReports.length} Records
                    </Badge>
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <Input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter staff or ACR ID..."
                      className="h-8 pl-8 pr-2.5 text-xs bg-background"
                    />
                  </div>

                  <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                    {filteredReports.length === 0 ? (
                      <div className="text-xs text-muted-foreground py-6 text-center">
                        No appraisal dossiers found in this view.
                      </div>
                    ) : (
                      filteredReports.map((rec) => {
                        const isSelected = rec.id === draftReport?.id;
                        const stageObj = WORKFLOW_STAGES.find((s) => s.id === rec.status);
                        return (
                          <button
                            key={rec.id}
                            type="button"
                            onClick={() => setSelectedRecordId(rec.id)}
                            className={`w-full text-left p-3 rounded-xl border transition-all ${isSelected
                                ? "bg-teal-50/80 dark:bg-teal-950/40 border-teal-500 shadow-xs"
                                : "bg-card border-border hover:border-teal-300"
                              }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-sm truncate">{rec.employeeName}</span>
                              <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                                {rec.acrNumber}
                              </span>
                            </div>
                            <div className="text-xs text-muted-foreground mt-0.5">
                              {rec.designation} • {rec.departmentName}
                            </div>
                            <div className="mt-2 flex items-center justify-between text-[11px]">
                              <span className="text-muted-foreground truncate max-w-[165px]">
                                In-Charge: <strong>{rec.reportingOfficerName}</strong>
                              </span>
                              <Badge
                                variant="secondary"
                                className={`px-2 py-0.5 rounded-full font-semibold ${rec.status === "COMPLETED"
                                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                    : "bg-muted text-muted-foreground"
                                  }`}
                              >
                                {stageObj?.short}
                              </Badge>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </CardContent>
              </Card>

              {draftReport && (
                <Card className="rounded-2xl shadow-xs">
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Designated Approval Chain
                      </h4>
                      {me?.isHr && !isLocked && (
                        <Button
                          type="button"
                          variant="link"
                          size="xs"
                          onClick={() => setShowReassignModal(true)}
                          className="text-[11px] font-semibold text-teal-600 h-auto p-0 gap-1"
                        >
                          <UserCog className="w-3 h-3" /> Edit
                        </Button>
                      )}
                    </div>

                    <div className="space-y-2 text-xs">
                      {(draftReport.workflowTrack === "CLINICAL"
                        ? [
                          {
                            step: 1,
                            name: draftReport.employeeName,
                            role: "Staff (Self-Appraisal)",
                            stage: "SELF_APPRAISAL_PENDING",
                          },
                          {
                            step: 2,
                            name: draftReport.reportingOfficerName,
                            role: `Dept. In-Charge (${draftReport.reportingTitle})`,
                            stage: "DEPT_REVIEW_PENDING",
                          },
                          {
                            step: 3,
                            name: draftReport.nursingSuperOfficerName || "Nursing Supervisors",
                            role: "Nursing Supervisors",
                            stage: "NURSING_SUPER_REVIEW_PENDING",
                          },
                          {
                            step: 4,
                            name: "HR / AGM / GM",
                            role: "Parallel Verification & Calibration",
                            stage: "HR_AGM_GM_REVIEW_PENDING",
                          },
                          {
                            step: 5,
                            name: draftReport.msOfficerName || "MS / COO",
                            role: "MS / COO",
                            stage: "MS_REVIEW_PENDING",
                          },
                          {
                            step: 6,
                            name: draftReport.acceptingOfficerName,
                            role: "Managing Director (MD)",
                            stage: "MD_APPROVAL_PENDING",
                          },
                        ]
                        : [
                          {
                            step: 1,
                            name: draftReport.employeeName,
                            role: "Staff (Self-Appraisal)",
                            stage: "SELF_APPRAISAL_PENDING",
                          },
                          {
                            step: 2,
                            name: draftReport.reportingOfficerName,
                            role: `Dept. In-Charge (${draftReport.reportingTitle})`,
                            stage: "DEPT_REVIEW_PENDING",
                          },
                          {
                            step: 3,
                            name: "HR / AGM / GM",
                            role: "Parallel Verification & Calibration",
                            stage: "HR_AGM_GM_REVIEW_PENDING",
                          },
                          {
                            step: 4,
                            name: draftReport.msOfficerName || "MS / COO",
                            role: "MS / COO",
                            stage: "MS_REVIEW_PENDING",
                          },
                          {
                            step: 5,
                            name: draftReport.acceptingOfficerName,
                            role: "Managing Director (MD)",
                            stage: "MD_APPROVAL_PENDING",
                          },
                        ]
                      ).map((node) => {
                        const isActive = draftReport.status === node.stage;
                        return (
                          <div
                            key={node.step}
                            className={`flex items-start gap-2.5 p-1.5 rounded-lg ${isActive ? "bg-teal-50/90 dark:bg-teal-950/40 ring-1 ring-teal-400" : ""
                              }`}
                          >
                            <div
                              className={`w-6 h-6 rounded-full font-bold flex items-center justify-center shrink-0 ${isActive
                                  ? "bg-teal-600 text-white"
                                  : "bg-muted text-muted-foreground"
                                }`}
                            >
                              {node.step}
                            </div>
                            <div className="min-w-0">
                              <div className="font-semibold truncate">{node.name}</div>
                              <div className="text-muted-foreground text-[11px]">{node.role}</div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              )}
            </aside>

            {/* Right Workspace: Detailed ACR Dossier */}
            {draftReport ? (
              <div className="lg:col-span-8 space-y-5">
                {isOwnDraftReport && activeRole !== "EMPLOYEE" && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50/80 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
                    <span>
                      <strong>Self-Evaluation Restricted:</strong> Staff members cannot evaluate, skip, or approve their own ACR dossier.
                    </span>
                    <Button
                      type="button"
                      size="xs"
                      onClick={() => setActiveRole("EMPLOYEE")}
                      className="bg-amber-600 hover:bg-amber-700 text-white font-semibold shrink-0"
                    >
                      Switch to Employee View
                    </Button>
                  </div>
                )}
                {/* Employee Summary & Auto-Synced Biometric Panel */}
                <Card className="rounded-2xl shadow-xs">
                  <CardContent className="p-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="secondary" className="font-mono font-bold rounded">
                            {draftReport.acrNumber}
                          </Badge>
                          <span className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                            {draftReport.departmentName}
                          </span>
                          <Badge variant="outline" className="text-[11px] bg-muted/50">
                            {CATEGORY_LABELS[draftReport.staffCategory] || draftReport.staffCategory}
                          </Badge>
                          <Badge
                            variant="secondary"
                            className={`text-[11px] font-semibold ${draftReport.workflowTrack === "CLINICAL"
                                ? "bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300"
                                : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                              }`}
                          >
                            {draftReport.workflowTrack === "CLINICAL"
                              ? "Clinical (Dept Master • 8-Step)"
                              : "Non-Clinical (Dept Master • 7-Step)"}
                          </Badge>
                        </div>
                        <h2 className="text-xl font-bold mt-1">{draftReport.employeeName}</h2>
                        <p className="text-xs text-muted-foreground">
                          {draftReport.designation} • ID: {draftReport.employeeCode} •{" "}
                          {draftReport.entity}
                        </p>
                      </div>

                      <div className="flex items-center gap-4">
                        {!hideHigherScoresFromEmployee &&
                          activeRole !== "NURSING_SUPER" &&
                          draftReport.msAdjustedScore !== null &&
                          draftReport.msAdjustedScore !== undefined && (
                            <div className="text-right pr-4 border-r">
                              <div className="text-[11px] uppercase tracking-wider text-purple-700 dark:text-purple-400 font-bold">
                                MS Calibrated Score
                              </div>
                              <div className="text-2xl font-extrabold text-purple-600 dark:text-purple-400">
                                {draftReport.msAdjustedScore}%
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                {draftReport.msRecommendedGrade && draftReport.msRecommendedGrade !== "NA"
                                  ? GRADE_STYLES[draftReport.msRecommendedGrade]?.shortLabel ||
                                    draftReport.msRecommendedGrade
                                  : "Calibrated"}
                              </div>
                            </div>
                          )}
                        {!hideHigherScoresFromEmployee &&
                          activeRole !== "NURSING_SUPER" &&
                          draftReport.gmAdjustedScore !== null &&
                          draftReport.gmAdjustedScore !== undefined && (
                            <div className="text-right pr-4 border-r">
                              <div className="text-[11px] uppercase tracking-wider text-amber-700 dark:text-amber-400 font-bold">
                                GM Calibrated Score
                              </div>
                              <div className="text-2xl font-extrabold text-amber-600 dark:text-amber-400">
                                {draftReport.gmAdjustedScore}%
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                {draftReport.gmRecommendedGrade && draftReport.gmRecommendedGrade !== "NA"
                                  ? GRADE_STYLES[draftReport.gmRecommendedGrade]?.shortLabel ||
                                    draftReport.gmRecommendedGrade
                                  : "Calibrated"}
                              </div>
                            </div>
                          )}
                        <div className="text-right">
                          <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-bold">
                            {hideHigherScoresFromEmployee
                              ? "Self Weighted Score"
                              : activeRole === "NURSING_SUPER"
                                ? "Nursing Super Score"
                                : "Composite Blended Score"}
                          </div>
                          <div className="text-2xl font-extrabold text-teal-700 dark:text-teal-400">
                            {hideHigherScoresFromEmployee
                              ? `${currentSelfWeighted}%`
                              : activeRole === "NURSING_SUPER"
                                ? `${currentNursingSuperWeighted}%`
                                : `${currentCompositeScore}%`}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {hideHigherScoresFromEmployee
                              ? "Evaluator Rating Pending Completion"
                              : activeRole === "NURSING_SUPER"
                                ? "Nursing Supervisor Evaluation"
                                : draftReport.workflowTrack === "CLINICAL"
                                  ? `Blend ${activeDraftWeights.deptWeightPct}/${activeDraftWeights.nursingSuperWeightPct}/${activeDraftWeights.hrWeightPct} (Dept/NS/HR)`
                                  : `Blend ${activeDraftWeights.deptWeightPct}/${activeDraftWeights.hrWeightPct} (Dept/HR)`}
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            exportAcrDossierPdf(
                              draftReport,
                              activeCycle?.title || "Annual Appraisal",
                              activeDraftWeights
                            )
                          }
                          className="rounded-xl text-xs font-semibold gap-1.5"
                        >
                          <FileText className="w-4 h-4 text-teal-600" /> PDF
                        </Button>
                      </div>
                    </div>

                    {/* Biometric Discipline Grid */}
                    <div className="mt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-teal-600" />
                          Auto-Synced Biometric & Leave Discipline ({activeCycle?.code})
                        </span>
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary" className="text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 rounded font-medium">
                            Verified by HR Biometric Sync
                          </Badge>
                          {(me?.isHr || me?.isGm) && !isLocked && (
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              disabled={syncSingleBioMutation.isPending}
                              onClick={() => syncSingleBioMutation.mutate(draftReport.id)}
                              className="h-6 text-[11px] px-2 gap-1"
                            >
                              <RefreshCw
                                className={`w-3 h-3 ${syncSingleBioMutation.isPending ? "animate-spin" : ""
                                  }`}
                              />
                              Re-sync
                            </Button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="bg-muted/40 p-3 rounded-xl border">
                          <div className="text-[11px] text-muted-foreground">Working Days</div>
                          <div className="text-lg font-bold">{draftReport.totalWorkingDays}</div>
                        </div>
                        <div className="bg-emerald-50/60 dark:bg-emerald-950/30 p-3 rounded-xl border border-emerald-200/80 dark:border-emerald-800/50">
                          <div className="text-[11px] text-emerald-700 dark:text-emerald-300">
                            Days Present
                          </div>
                          <div className="text-lg font-bold text-emerald-900 dark:text-emerald-200">
                            {draftReport.daysPresent} (
                            {draftReport.totalWorkingDays > 0
                              ? Math.round(
                                (draftReport.daysPresent / draftReport.totalWorkingDays) * 100
                              )
                              : 0}
                            %)
                          </div>
                        </div>
                        <div
                          className={`p-3 rounded-xl border ${draftReport.unapprovedAbsences > 0
                              ? "bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/50"
                              : "bg-muted/40"
                            }`}
                        >
                          <div className="text-[11px] text-muted-foreground">
                            Unapproved Absences
                          </div>
                          <div
                            className={`text-lg font-bold ${draftReport.unapprovedAbsences > 0
                                ? "text-rose-700 dark:text-rose-300"
                                : ""
                              }`}
                          >
                            {draftReport.unapprovedAbsences}
                          </div>
                        </div>
                        <div className="bg-muted/40 p-3 rounded-xl border">
                          <div className="text-[11px] text-muted-foreground">Late Marks</div>
                          <div className="text-lg font-bold">{draftReport.lateMarksCount}</div>
                        </div>
                      </div>

                      {draftReport.cbtAvgScore !== null && draftReport.cbtAvgScore !== undefined && (
                        <div className="mt-2 text-xs text-muted-foreground">
                          Linked NABH Online CBT Theoretical Average:{" "}
                          <strong className="text-teal-700 dark:text-teal-400">
                            {draftReport.cbtAvgScore}%
                          </strong>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* Part I: Self-Appraisal */}
                <Card className="rounded-2xl shadow-xs">
                  <CardContent className="p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold flex items-center gap-2">
                        <span className="w-6 h-6 rounded-md bg-sky-100 text-sky-700 text-xs font-bold flex items-center justify-center">
                          I
                        </span>
                        Part I: Employee Self-Appraisal
                      </h3>
                      {draftReport.selfSubmittedAt && (
                        <span className="text-xs text-muted-foreground">
                          Submitted:{" "}
                          {new Date(draftReport.selfSubmittedAt).toLocaleString("en-IN")}
                        </span>
                      )}
                    </div>

                    <div className="space-y-3 text-sm">
                      <div>
                        <Label className="mb-1 text-xs font-semibold normal-case text-muted-foreground">
                          Key Achievements & Departmental Contributions
                        </Label>
                        <Textarea
                          rows={2}
                          disabled={!canEditSelf}
                          value={draftReport.keyAchievements}
                          onChange={(e) =>
                            updateDraftField("keyAchievements", e.target.value)
                          }
                          placeholder="Describe key clinical, operational, or administrative milestones achieved..."
                          className="rounded-xl text-xs sm:text-sm"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <Label className="mb-1 text-xs font-semibold normal-case text-muted-foreground">
                            NABH / SOP / CME Trainings Attended
                          </Label>
                          <Textarea
                            rows={2}
                            disabled={!canEditSelf}
                            value={draftReport.nabhTrainingAttended}
                            onChange={(e) =>
                              updateDraftField("nabhTrainingAttended", e.target.value)
                            }
                            placeholder="List NABH workshops, BLS/ACLS, or SOP trainings..."
                            className="rounded-xl text-xs"
                          />
                        </div>
                        <div>
                          <Label className="mb-1 text-xs font-semibold normal-case text-muted-foreground">
                            Operational Challenges / Support Needed
                          </Label>
                          <Textarea
                            rows={2}
                            disabled={!canEditSelf}
                            value={draftReport.challengesFaced}
                            onChange={(e) =>
                              updateDraftField("challengesFaced", e.target.value)
                            }
                            placeholder="Mention workflow bottlenecks or resource needs..."
                            className="rounded-xl text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Part II: KPI Scoring Matrix */}
                <Card className="rounded-2xl shadow-xs">
                  <CardContent className="p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <h3 className="text-sm font-bold flex items-center gap-2">
                        <span className="w-6 h-6 rounded-md bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center justify-center">
                          II
                        </span>
                        Part II: KPI Evaluation Matrix (Dept. In-Charge Assessment)
                      </h3>
                      <div className="flex flex-wrap items-center gap-2">
                        {canEditKpiDefinitions && !editingKpis && (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => setEditingKpis(true)}
                            className="border-teal-300 bg-teal-50/70 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 text-xs font-semibold hover:bg-teal-100/80 gap-1"
                          >
                            <ListChecks className="w-3.5 h-3.5" /> Customize Staff KPIs
                          </Button>
                        )}
                        <span className="text-xs text-muted-foreground">
                          {activeRole !== "DEPT_INCHARGE" && activeRole !== "NURSING_SUPER" && (
                            <>
                              Self: <strong>{currentSelfWeighted}%</strong> •{" "}
                            </>
                          )}
                          {!hideInchargeScoreFromViewer && (
                            <>
                              Dept: <strong>{currentReportingWeighted}%</strong> •{" "}
                            </>
                          )}
                          {draftReport.workflowTrack === "CLINICAL" &&
                            !hideHigherScoresFromEmployee && (
                              <>
                                Nursing Super: <strong>{currentNursingSuperWeighted}%</strong> •{" "}
                              </>
                            )}
                          Officer: <strong>{draftReport.reportingOfficerName}</strong>
                        </span>
                      </div>
                    </div>

                    {editingKpis && canEditKpiDefinitions ? (
                      <div className="rounded-xl border bg-muted/20 p-4 space-y-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">
                            Define KPIs & Weightages (must total 100%). Numeric evaluation is completed by Dept. In-Charge.
                          </span>
                          {(() => {
                            const totalW = draftReport.scores.reduce(
                              (acc, s) => acc + Number(s.weightage || 0),
                              0
                            );
                            return (
                              <div className="flex items-center gap-2">
                                {draftReport.scores.length > 0 && totalW !== 100 && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="xs"
                                    onClick={() => {
                                      const balanced = rebalanceWeightsTo100(
                                        draftReport.scores.map((s) => Number(s.weightage || 1))
                                      );
                                      setDraftReport((prev) =>
                                        prev
                                          ? {
                                            ...prev,
                                            scores: prev.scores.map((s, i) => ({
                                              ...s,
                                              weightage: balanced[i],
                                            })),
                                          }
                                          : prev
                                      );
                                    }}
                                    className="h-6 px-2.5 rounded-full border-indigo-300 bg-indigo-50 text-indigo-700 font-semibold hover:bg-indigo-100"
                                  >
                                    Auto-Balance 100%
                                  </Button>
                                )}
                                <Badge
                                  variant="secondary"
                                  className={`rounded-full font-bold ${totalW === 100
                                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                                      : "bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
                                    }`}
                                >
                                  Total Weight: {totalW}% {totalW === 100 ? "✓" : "(Must equal 100%)"}
                                </Badge>
                              </div>
                            );
                          })()}
                        </div>

                        <div className="space-y-2">
                          {draftReport.scores.map((crit, idx) => (
                            <div
                              key={crit.criterionCode || idx}
                              className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded-lg border bg-background items-start"
                            >
                              <div className="sm:col-span-3">
                                <Label className="mb-0.5 text-[10px] font-semibold normal-case text-muted-foreground">
                                  Section
                                </Label>
                                <Input
                                  value={crit.criterionSection}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setDraftReport((prev) =>
                                      prev
                                        ? {
                                          ...prev,
                                          scores: prev.scores.map((s, i) =>
                                            i === idx ? { ...s, criterionSection: val } : s
                                          ),
                                        }
                                        : prev
                                    );
                                  }}
                                  placeholder="e.g., Clinical Care"
                                  className="h-8 px-2 text-xs"
                                />
                              </div>
                              <div className="sm:col-span-4">
                                <Label className="mb-0.5 text-[10px] font-semibold normal-case text-muted-foreground">
                                  KPI Title
                                </Label>
                                <Input
                                  value={crit.criterionTitle}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setDraftReport((prev) =>
                                      prev
                                        ? {
                                          ...prev,
                                          scores: prev.scores.map((s, i) =>
                                            i === idx ? { ...s, criterionTitle: val } : s
                                          ),
                                        }
                                        : prev
                                    );
                                  }}
                                  placeholder="Enter KPI goal or deliverable..."
                                  className="h-8 px-2 text-xs"
                                />
                              </div>
                              <div className="sm:col-span-3">
                                <Label className="mb-0.5 text-[10px] font-semibold normal-case text-muted-foreground">
                                  Description
                                </Label>
                                <Input
                                  value={crit.criterionDescription}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setDraftReport((prev) =>
                                      prev
                                        ? {
                                          ...prev,
                                          scores: prev.scores.map((s, i) =>
                                            i === idx ? { ...s, criterionDescription: val } : s
                                          ),
                                        }
                                        : prev
                                    );
                                  }}
                                  placeholder="Target / measurement"
                                  className="h-8 px-2 text-xs"
                                />
                              </div>
                              <div className="sm:col-span-1">
                                <Label className="mb-0.5 text-[10px] font-semibold normal-case text-muted-foreground">
                                  Wt %
                                </Label>
                                <Input
                                  type="number"
                                  min={1}
                                  max={100}
                                  value={crit.weightage}
                                  onChange={(e) => {
                                    const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                                    setDraftReport((prev) =>
                                      prev
                                        ? {
                                          ...prev,
                                          scores: prev.scores.map((s, i) =>
                                            i === idx ? { ...s, weightage: val } : s
                                          ),
                                        }
                                        : prev
                                    );
                                  }}
                                  className="h-8 px-2 text-center font-bold text-xs"
                                />
                              </div>
                              <div className="sm:col-span-1 flex justify-end pt-4">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  disabled={draftReport.scores.length <= 1}
                                  onClick={() =>
                                    setDraftReport((prev) =>
                                      prev
                                        ? {
                                          ...prev,
                                          scores: prev.scores.filter((_, i) => i !== idx),
                                        }
                                        : prev
                                    )
                                  }
                                  title="Remove KPI"
                                  className="h-8 w-8 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setDraftReport((prev) =>
                                prev
                                  ? {
                                    ...prev,
                                    scores: [
                                      ...prev.scores,
                                      {
                                        id: Date.now(),
                                        reportId: prev.id,
                                        criterionId: null,
                                        criterionCode: `custom_${prev.id}_${Date.now().toString(36)}`,
                                        criterionSection: "Key Deliverable",
                                        criterionTitle: "",
                                        criterionDescription: "",
                                        weightage: 10,
                                        selfScore: null,
                                        reportingScore: null,
                                        evaluatorComment: "",
                                      },
                                    ],
                                  }
                                  : prev
                              )
                            }
                            className="h-8 text-xs font-semibold gap-1"
                          >
                            <Plus className="w-3.5 h-3.5" /> Add KPI Row
                          </Button>

                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setDraftReport(JSON.parse(JSON.stringify(selectedReport)));
                                setEditingKpis(false);
                              }}
                              className="h-8 text-xs font-semibold"
                            >
                              Cancel
                            </Button>
                            {(() => {
                              const totalW = draftReport.scores.reduce(
                                (acc, s) => acc + Number(s.weightage || 0),
                                0
                              );
                              const invalidRow = draftReport.scores.some(
                                (s) =>
                                  s.criterionSection.trim().length < 2 ||
                                  s.criterionTitle.trim().length < 2 ||
                                  Number(s.weightage) < 1
                              );
                              return (
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={
                                    saveKpisMutation.isPending ||
                                    totalW !== 100 ||
                                    invalidRow
                                  }
                                  onClick={() => saveKpisMutation.mutate(draftReport)}
                                  className="h-8 bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold gap-1.5"
                                >
                                  <Save className="w-3.5 h-3.5" />
                                  {saveKpisMutation.isPending
                                    ? "Saving..."
                                    : totalW === 100
                                      ? "Save KPIs (100%)"
                                      : `Save Blocked (${totalW}% / 100%)`}
                                </Button>
                              );
                            })()}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-muted/50 border-y text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                              <th className="py-2.5 px-3">Evaluation Criterion</th>
                              {activeRole === "HR_ADMIN" && (
                                <th className="py-2.5 px-3 text-center">Weight</th>
                              )}
                              {activeRole !== "DEPT_INCHARGE" && activeRole !== "NURSING_SUPER" && (
                                <th className="py-2.5 px-3 text-center">Self (/10)</th>
                              )}
                              {!hideInchargeScoreFromViewer && (
                                <th className="py-2.5 px-3 text-center">Dept. In-Charge (/10)</th>
                              )}
                              {draftReport.workflowTrack === "CLINICAL" &&
                                !hideHigherScoresFromEmployee && (
                                  <th className="py-2.5 px-3 text-center">Nursing Super (/10)</th>
                                )}
                              {!hideHigherScoresFromEmployee && (
                                <th className="py-2.5 px-3">Evaluator Remarks</th>
                              )}
                            </tr>
                          </thead>
                          <tbody className="divide-y text-xs">
                            {draftReport.scores.map((crit) => (
                              <tr key={crit.criterionCode} className="align-top">
                                <td className="py-3 px-3 max-w-xs">
                                  <div className="text-[10px] font-bold uppercase text-teal-700 dark:text-teal-400">
                                    {crit.criterionSection}
                                  </div>
                                  <div className="font-semibold mt-0.5">{crit.criterionTitle}</div>
                                  <div className="text-[11px] text-muted-foreground mt-0.5">
                                    {crit.criterionDescription}
                                  </div>
                                </td>
                                {activeRole === "HR_ADMIN" && (
                                  <td className="py-3 px-3 text-center font-bold">{crit.weightage}%</td>
                                )}
                                {activeRole !== "DEPT_INCHARGE" && activeRole !== "NURSING_SUPER" && (
                                  <td className="py-3 px-3 text-center">
                                    <Input
                                      type="number"
                                      step="0.5"
                                      min="0"
                                      max="10"
                                      disabled={!canEditSelf}
                                      value={crit.selfScore ?? ""}
                                      onChange={(e) =>
                                        updateDraftScore(
                                          crit.criterionCode,
                                          "selfScore",
                                          e.target.value
                                        )
                                      }
                                      className="h-8 w-16 mx-auto text-center font-bold border-teal-300 bg-teal-50/40 dark:bg-teal-950/30"
                                    />
                                  </td>
                                )}
                                {!hideInchargeScoreFromViewer && (
                                  <td className="py-3 px-3 text-center">
                                    <Input
                                      type="number"
                                      step="0.5"
                                      min="0"
                                      max="10"
                                      disabled={!canEditDept}
                                      value={crit.reportingScore ?? ""}
                                      onChange={(e) =>
                                        updateDraftScore(
                                          crit.criterionCode,
                                          "reportingScore",
                                          e.target.value
                                        )
                                      }
                                      className="h-8 w-16 mx-auto text-center font-bold border-indigo-300 bg-indigo-50/40 dark:bg-indigo-950/30"
                                    />
                                  </td>
                                )}
                                {draftReport.workflowTrack === "CLINICAL" &&
                                  !hideHigherScoresFromEmployee && (
                                    <td className="py-3 px-3 text-center">
                                      <Input
                                        type="number"
                                        inputMode="decimal"
                                        step="0.5"
                                        min="0"
                                        max="10"
                                        disabled={!canEditNursingSuper}
                                        value={crit.nursingSuperScore ?? ""}
                                        onKeyDown={(e) => {
                                          if (["e", "E", "+", "-"].includes(e.key)) {
                                            e.preventDefault();
                                          }
                                        }}
                                        onChange={(e) =>
                                          updateDraftScore(
                                            crit.criterionCode,
                                            "nursingSuperScore",
                                            e.target.value.replace(/[^0-9.]/g, "")
                                          )
                                        }
                                        className="h-8 w-16 mx-auto text-center font-bold border-teal-400 bg-teal-50/40 dark:bg-teal-950/30"
                                      />
                                    </td>
                                  )}
                                {!hideHigherScoresFromEmployee && (
                                  <td className="py-3 px-3">
                                    <Input
                                      type="text"
                                      disabled={!canEditDept}
                                      value={crit.evaluatorComment || ""}
                                      onChange={(e) =>
                                        updateDraftScore(
                                          crit.criterionCode,
                                          "evaluatorComment",
                                          e.target.value
                                        )
                                      }
                                      placeholder="Add KPI note..."
                                      className="h-8 min-w-[160px] text-xs"
                                    />
                                  </td>
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* Reporting Officer Summary & Confidential Integrity */}
                    {!hideHigherScoresFromEmployee && (
                      <div className="pt-3 border-t grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-2">
                          <Label className="mb-1 text-xs font-semibold normal-case text-foreground">
                            Dept. In-Charge Overall Assessment ({draftReport.reportingOfficerName})
                          </Label>
                          <Textarea
                            rows={2}
                            disabled={!canEditDept}
                            value={draftReport.reportingRemarks}
                            onChange={(e) =>
                              updateDraftField("reportingRemarks", e.target.value)
                            }
                            placeholder="Summarize strengths, punctuality, and NABH adherence..."
                            className="rounded-xl text-xs"
                          />
                        </div>
                        <div>
                          <Label className="mb-1 text-xs font-semibold normal-case text-foreground">
                            Integrity & Conduct (Confidential)
                          </Label>
                          {draftReport.integrity === null ? (
                            <div className="rounded-xl border bg-muted/50 px-3 py-2 text-xs text-muted-foreground flex items-center gap-1.5">
                              <Lock className="w-3.5 h-3.5" /> Confidential (Hidden from Appraisee)
                            </div>
                          ) : (
                            <Select
                              disabled={!canEditDept}
                              value={draftReport.integrity || "Beyond Doubt"}
                              onValueChange={(v) => updateDraftField("integrity", v)}
                            >
                              <SelectTrigger className="rounded-xl text-xs font-medium">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="Beyond Doubt">Beyond Doubt</SelectItem>
                                <SelectItem value="Satisfactory">Satisfactory</SelectItem>
                                <SelectItem value="Under Observation">Under Observation</SelectItem>
                              </SelectContent>
                            </Select>
                          )}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {hideHigherScoresFromEmployee ? (
                  <Card className="rounded-2xl shadow-xs">
                    <CardContent className="p-5 flex items-center gap-3 text-xs text-muted-foreground">
                      <Lock className="w-4 h-4 text-teal-600 shrink-0" />
                      <span>
                        Higher-level evaluations, scores, and grades (Dept. In-Charge, Nursing Supervisors, HR, AGM, GM, MS/COO, and MD) are confidential until the ACR process is completed.
                      </span>
                    </CardContent>
                  </Card>
                ) : (
                  <>
                    {/* Clinical Stage 3: Nursing Supervisors */}
                    {draftReport.workflowTrack === "CLINICAL" && (
                      <Card className="rounded-2xl shadow-xs">
                        <CardContent className="p-5 space-y-3">
                          <div className="flex items-center justify-between">
                            <h3 className="text-sm font-bold flex items-center gap-2">
                              <span className="w-6 h-6 rounded-md bg-teal-100 text-teal-800 text-xs font-bold flex items-center justify-center">
                                3
                              </span>
                              Nursing Supervisors ({draftReport.nursingSuperOfficerName || "Nursing Supervisor"})
                            </h3>
                            {draftReport.nursingSuperReviewedAt && (
                              <Badge variant="secondary" className="text-[11px] bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 font-medium">
                                ✓ Verified
                              </Badge>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <Label className="mb-1 text-xs font-semibold normal-case text-muted-foreground">
                                Clinical Verification Decision
                              </Label>
                              <Select
                                disabled={!canEditNursingSuper}
                                value={
                                  !draftReport.nursingSuperReviewedAt &&
                                    draftReport.nursingSuperDecision === "Verified Competent"
                                    ? "NA"
                                    : draftReport.nursingSuperDecision || "NA"
                                }
                                onValueChange={(v) => updateDraftField("nursingSuperDecision", v)}
                              >
                                <SelectTrigger className="rounded-xl text-xs font-semibold">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="NA">Not Applicable</SelectItem>
                                  <SelectItem value="Verified Competent">Verified Competent</SelectItem>
                                  <SelectItem value="Needs Supervised Practice">
                                    Needs Supervised Practice
                                  </SelectItem>
                                  <SelectItem value="Remedial Training Required">
                                    Remedial Training Required
                                  </SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            <div>
                              <Label className="mb-1 text-xs font-semibold normal-case text-muted-foreground">
                                Clinical Moderation Score (%)
                              </Label>
                              <Input
                                type="number"
                                inputMode="decimal"
                                step="0.1"
                                min="0"
                                max="100"
                                disabled={!canEditNursingSuper}
                                placeholder="0–100 (Optional)"
                                value={draftReport.nursingSuperScore ?? ""}
                                onKeyDown={(e) => {
                                  if (["e", "E", "+", "-"].includes(e.key)) {
                                    e.preventDefault();
                                  }
                                }}
                                onChange={(e) => {
                                  const raw = e.target.value.replace(/[^0-9.]/g, "");
                                  if (raw.trim() === "") {
                                    updateDraftField("nursingSuperScore", null);
                                    return;
                                  }
                                  const parsed = parseFloat(raw);
                                  if (!Number.isFinite(parsed)) return;
                                  updateDraftField(
                                    "nursingSuperScore",
                                    Math.max(0, Math.min(100, parsed))
                                  );
                                }}
                                className="rounded-xl text-xs font-bold"
                              />
                            </div>
                          </div>
                          <div>
                            <Label className="mb-1 text-xs font-semibold normal-case text-muted-foreground">
                              Nursing Supervisor Remarks
                            </Label>
                            <Textarea
                              rows={2}
                              disabled={!canEditNursingSuper}
                              value={draftReport.nursingSuperRemarks}
                              onChange={(e) =>
                                updateDraftField("nursingSuperRemarks", e.target.value)
                              }
                              placeholder="Clinical skill verification, infection control, and ward conduct notes..."
                              className="rounded-xl text-xs"
                            />
                          </div>
                        </CardContent>
                      </Card>
                    )}

                    {/* Parallel Stage: HR Verification + AGM Review */}
                    <div className="rounded-xl border border-cyan-200/70 dark:border-cyan-900/50 bg-cyan-50/40 dark:bg-cyan-950/20 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-cyan-900 dark:text-cyan-200">
                        Parallel Review Stage (HR • AGM • GM)
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="secondary" className={`rounded-full font-semibold ${draftReport.hrReviewedAt ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300" : "bg-muted text-muted-foreground"}`}>
                          HR: {draftReport.hrReviewedAt ? "✓ Done" : "Pending"}
                        </Badge>
                        <Badge variant="secondary" className={`rounded-full font-semibold ${draftReport.agmReviewedAt ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300" : "bg-muted text-muted-foreground"}`}>
                          AGM: {draftReport.agmReviewedAt ? "✓ Done" : "Pending"}
                        </Badge>
                        <Badge variant="secondary" className={`rounded-full font-semibold ${draftReport.gmReviewedAt ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300" : "bg-muted text-muted-foreground"}`}>
                          GM: {draftReport.gmReviewedAt ? "✓ Done" : "Pending"}
                        </Badge>
                      </div>
                    </div>

                    <Card className="rounded-2xl shadow-xs">
                      <CardContent className="p-5 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm font-bold flex items-center gap-2">
                            <span className="w-6 h-6 rounded-md bg-cyan-100 text-cyan-800 text-xs font-bold flex items-center justify-center">
                              {draftReport.workflowTrack === "CLINICAL" ? "4A" : "3A"}
                            </span>
                            HR KPI Evaluation & Compliance (Parallel)
                          </h3>
                          <div className="flex items-center gap-2">
                            {(() => {
                              const hrList =
                                draftReport.hrKpiScores && draftReport.hrKpiScores.length > 0
                                  ? draftReport.hrKpiScores
                                  : DEFAULT_HR_ACR_KPIS;
                              const hrWeighted = computeHrKpiWeightedScoreClient(hrList);
                              return (
                                <Badge variant="outline" className="text-xs font-bold rounded-full bg-cyan-50 text-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800">
                                  HR KPI Score: {hrWeighted !== null ? `${hrWeighted}%` : "Not Scored"}
                                </Badge>
                              );
                            })()}
                            {draftReport.hrReviewedAt && (
                              <Badge variant="secondary" className="text-[11px] bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 font-medium">
                                ✓ Verified
                              </Badge>
                            )}
                          </div>
                        </div>

                        {/* HR KPI Matrix */}
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="bg-muted/50 border-y text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                                <th className="py-2 px-3">HR KPI Criterion</th>
                                <th className="py-2 px-3 text-center">Weight</th>
                                <th className="py-2 px-3 text-center">HR Score (/10)</th>
                                <th className="py-2 px-3">HR Notes</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y text-xs">
                              {(draftReport.hrKpiScores && draftReport.hrKpiScores.length > 0
                                ? draftReport.hrKpiScores
                                : DEFAULT_HR_ACR_KPIS
                              ).map((hk) => (
                                <tr key={hk.code} className="align-top">
                                  <td className="py-2.5 px-3 max-w-xs">
                                    <div className="text-[10px] font-bold uppercase text-cyan-700 dark:text-cyan-400">
                                      {hk.section}
                                    </div>
                                    <div className="font-semibold mt-0.5">{hk.title}</div>
                                    <div className="text-[11px] text-muted-foreground mt-0.5">
                                      {hk.description}
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3 text-center font-bold">
                                    {hk.weightage}%
                                  </td>
                                  <td className="py-2.5 px-3 text-center">
                                    <Input
                                      type="number"
                                      step="0.5"
                                      min="0"
                                      max="10"
                                      disabled={!canEditHrReview}
                                      placeholder="—"
                                      value={hk.score ?? ""}
                                      onChange={(e) =>
                                        updateDraftHrKpi(hk.code, "score", e.target.value)
                                      }
                                      className="h-8 w-16 mx-auto text-center font-bold border-cyan-300 bg-cyan-50/40 dark:bg-cyan-950/30"
                                    />
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <Input
                                      type="text"
                                      disabled={!canEditHrReview}
                                      value={hk.comment || ""}
                                      onChange={(e) =>
                                        updateDraftHrKpi(hk.code, "comment", e.target.value)
                                      }
                                      placeholder="Add HR KPI remark..."
                                      className="h-8 min-w-[160px] text-xs"
                                    />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer pt-1">
                          <Switch
                            disabled={!canEditHrReview}
                            checked={draftReport.hrBiometricVerified}
                            onCheckedChange={(checked) =>
                              updateDraftField("hrBiometricVerified", checked)
                            }
                          />
                          Biometric Attendance, Leave & Disciplinary Record Verified
                        </label>
                        <div>
                          <Label className="mb-1 text-xs font-semibold normal-case text-muted-foreground">
                            HR Compliance Remarks
                          </Label>
                          <Textarea
                            rows={2}
                            disabled={!canEditHrReview}
                            value={draftReport.hrRemarks}
                            onChange={(e) => updateDraftField("hrRemarks", e.target.value)}
                            placeholder="HR service record, training hours, and policy compliance remarks..."
                            className="rounded-xl text-xs"
                          />
                        </div>
                      </CardContent>
                    </Card>

                    {/* Parallel Stage: AGM Review */}
                    <Card className="rounded-2xl shadow-xs">
                      <CardContent className="p-5 space-y-3">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-bold flex items-center gap-2">
                            <span className="w-6 h-6 rounded-md bg-orange-100 text-orange-800 text-xs font-bold flex items-center justify-center">
                              {draftReport.workflowTrack === "CLINICAL" ? "4B" : "3B"}
                            </span>
                            AGM Review (Parallel — {draftReport.agmOfficerName || "Assistant General Manager"})
                          </h3>
                          {draftReport.agmReviewedAt && (
                            <Badge variant="secondary" className="text-[11px] bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 font-medium">
                              ✓ Reviewed
                            </Badge>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <Label className="mb-1 text-xs font-semibold normal-case text-muted-foreground">
                              AGM Recommended Grade
                            </Label>
                            <Select
                              disabled={!canEditAgm}
                              value={
                                !draftReport.agmReviewedAt &&
                                  draftReport.agmRecommendedGrade === "GOOD"
                                  ? "NA"
                                  : draftReport.agmRecommendedGrade || "NA"
                              }
                              onValueChange={(v) =>
                                updateDraftField("agmRecommendedGrade", v as AcrGrade | "NA")
                              }
                            >
                              <SelectTrigger className="rounded-xl text-xs font-semibold">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="NA">Not Applicable</SelectItem>
                                {Object.entries(GRADE_STYLES).map(([key, meta]) => (
                                  <SelectItem key={key} value={key}>
                                    {meta.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="sm:col-span-2">
                            <Label className="mb-1 text-xs font-semibold normal-case text-muted-foreground">
                              AGM Remarks
                            </Label>
                            <Textarea
                              rows={2}
                              disabled={!canEditAgm}
                              value={draftReport.agmRemarks}
                              onChange={(e) => updateDraftField("agmRemarks", e.target.value)}
                              placeholder="Operational & administrative endorsement remarks by AGM..."
                              className="rounded-xl text-xs"
                            />
                          </div>
                        </div>
                      </CardContent>
                    </Card>

                    {/* GM Review, MS / COO Endorsement & MD Countersignature */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      <Card className="rounded-2xl shadow-xs md:col-span-2">
                        <CardContent className="p-5 space-y-3">
                          <div className="flex items-center justify-between">
                            <h3 className="text-sm font-bold flex items-center gap-2">
                              <span className="w-6 h-6 rounded-md bg-amber-100 text-amber-800 text-xs font-bold flex items-center justify-center">
                                III
                              </span>
                              GM Review ({draftReport.reviewingOfficerName})
                            </h3>
                            {draftReport.gmReviewedAt && (
                              <Badge variant="secondary" className="text-[11px] bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 font-medium">
                                ✓ Reviewed
                              </Badge>
                            )}
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <Label className="mb-1 text-xs font-semibold normal-case text-muted-foreground">
                                Calibrated Score (%)
                              </Label>
                              <Input
                                type="number"
                                step="0.1"
                                min="0"
                                max="100"
                                disabled={!canEditGm}
                                placeholder="Optional (0–100)"
                                value={draftReport.gmAdjustedScore ?? ""}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  if (raw.trim() === "") {
                                    updateDraftField("gmAdjustedScore", null);
                                    return;
                                  }
                                  const val = parseFloat(raw);
                                  if (!Number.isFinite(val)) return;
                                  updateDraftField("gmAdjustedScore", val);
                                  updateDraftField("gmRecommendedGrade", getGradeFromScoreClient(val));
                                }}
                                className="rounded-xl text-xs font-bold"
                              />
                            </div>
                            <div>
                              <Label className="mb-1 text-xs font-semibold normal-case text-muted-foreground">
                                Recommended Grade
                              </Label>
                              <Select
                                disabled={!canEditGm}
                                value={
                                  !draftReport.gmReviewedAt &&
                                    draftReport.gmRecommendedGrade === "GOOD"
                                    ? "NA"
                                    : draftReport.gmRecommendedGrade || "NA"
                                }
                                onValueChange={(v) =>
                                  updateDraftField("gmRecommendedGrade", v as AcrGrade | "NA")
                                }
                              >
                                <SelectTrigger className="rounded-xl text-xs font-semibold">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="NA">Not Applicable</SelectItem>
                                  {Object.entries(GRADE_STYLES).map(([key, meta]) => (
                                    <SelectItem key={key} value={key}>
                                      {meta.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-6 pt-1">
                            <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
                              <Switch
                                disabled={!canEditGm}
                                checked={draftReport.recommendIncrement}
                                onCheckedChange={(checked) =>
                                  updateDraftField("recommendIncrement", checked)
                                }
                              />
                              Recommend Annual Increment
                            </label>
                            <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
                              <Switch
                                disabled={!canEditGm}
                                checked={draftReport.recommendPromotion}
                                onCheckedChange={(checked) =>
                                  updateDraftField("recommendPromotion", checked)
                                }
                              />
                              Recommend Promotion
                            </label>
                          </div>

                          <div>
                            <Label className="mb-1 text-xs font-semibold normal-case text-muted-foreground">
                              General Manager Remarks
                            </Label>
                            <Textarea
                              rows={2}
                              disabled={!canEditGm}
                              value={draftReport.gmRemarks}
                              onChange={(e) => updateDraftField("gmRemarks", e.target.value)}
                              placeholder="GM administrative calibration remarks..."
                              className="rounded-xl text-xs"
                            />
                          </div>
                        </CardContent>
                      </Card>

                      <Card className="rounded-2xl shadow-xs md:col-span-2">
                        <CardContent className="p-5 space-y-3">
                          <div className="flex items-center justify-between">
                            <h3 className="text-sm font-bold flex items-center gap-2">
                              <span className="w-6 h-6 rounded-md bg-purple-100 text-purple-800 text-xs font-bold flex items-center justify-center">
                                {draftReport.workflowTrack === "CLINICAL" ? "5" : "4"}
                              </span>
                              MS / COO ({draftReport.msOfficerName || "MS / COO"})
                            </h3>
                            {draftReport.msReviewedAt && (
                              <Badge variant="secondary" className="text-[11px] bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 font-medium">
                                ✓ Endorsed
                              </Badge>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div>
                              <Label className="mb-1 text-xs font-semibold normal-case text-muted-foreground">
                                MS Calibrated Score (%)
                              </Label>
                              <Input
                                type="number"
                                step="0.1"
                                min="0"
                                max="100"
                                disabled={!canEditMs}
                                placeholder="Optional (0–100)"
                                value={draftReport.msAdjustedScore ?? ""}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  if (raw.trim() === "") {
                                    updateDraftField("msAdjustedScore", null);
                                    return;
                                  }
                                  const val = parseFloat(raw);
                                  if (!Number.isFinite(val)) return;
                                  updateDraftField("msAdjustedScore", val);
                                  updateDraftField("msRecommendedGrade", getGradeFromScoreClient(val));
                                }}
                                className="rounded-xl text-xs font-bold"
                              />
                            </div>
                            <div>
                              <Label className="mb-1 text-xs font-semibold normal-case text-muted-foreground">
                                Endorsement
                              </Label>
                              <Select
                                disabled={!canEditMs}
                                value={
                                  !draftReport.msReviewedAt &&
                                    draftReport.msClinicalEndorsement === "Endorsed"
                                    ? "NA"
                                    : draftReport.msClinicalEndorsement || "NA"
                                }
                                onValueChange={(v) => updateDraftField("msClinicalEndorsement", v)}
                              >
                                <SelectTrigger className="rounded-xl text-xs font-semibold">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="NA">Not Applicable</SelectItem>
                                  <SelectItem value="Endorsed">Endorsed</SelectItem>
                                  <SelectItem value="Conditional — Training">Conditional — Training</SelectItem>
                                  <SelectItem value="Withheld">Withheld</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            <div>
                              <Label className="mb-1 text-xs font-semibold normal-case text-muted-foreground">
                                MS / COO Grade
                              </Label>
                              <Select
                                disabled={!canEditMs}
                                value={
                                  !draftReport.msReviewedAt &&
                                    draftReport.msRecommendedGrade === "GOOD"
                                    ? "NA"
                                    : draftReport.msRecommendedGrade || "NA"
                                }
                                onValueChange={(v) =>
                                  updateDraftField("msRecommendedGrade", v as AcrGrade | "NA")
                                }
                              >
                                <SelectTrigger className="rounded-xl text-xs font-semibold">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="NA">Not Applicable</SelectItem>
                                  {Object.entries(GRADE_STYLES).map(([key, meta]) => (
                                    <SelectItem key={key} value={key}>
                                      {meta.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                          <div>
                            <Label className="mb-1 text-xs font-semibold normal-case text-muted-foreground">
                              MS / COO Remarks
                            </Label>
                            <Textarea
                              rows={2}
                              disabled={!canEditMs}
                              value={draftReport.msRemarks}
                              onChange={(e) => updateDraftField("msRemarks", e.target.value)}
                              placeholder="Clinical / operational executive sign-off remarks..."
                              className="rounded-xl text-xs"
                            />
                          </div>
                        </CardContent>
                      </Card>

                      <Card className="rounded-2xl shadow-xs md:col-span-2">
                        <CardContent className="p-5 space-y-3">
                          <div className="flex items-center justify-between">
                            <h3 className="text-sm font-bold flex items-center gap-2">
                              <span className="w-6 h-6 rounded-md bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center justify-center">
                                IV
                              </span>
                              MD Countersignature ({draftReport.acceptingOfficerName})
                            </h3>
                            {isLocked && (
                              <Badge variant="secondary" className="gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-100 rounded-full">
                                <Lock className="w-3 h-3" /> Locked
                              </Badge>
                            )}
                          </div>

                          <div>
                            <Label className="mb-1 text-xs font-semibold normal-case text-muted-foreground">
                              Final Accepted ACR Grade
                            </Label>
                            <Select
                              disabled={!canEditMd}
                              value={
                                !draftReport.mdApprovedAt &&
                                  draftReport.mdFinalGrade === "GOOD"
                                  ? "NA"
                                  : draftReport.mdFinalGrade || "NA"
                              }
                              onValueChange={(v) =>
                                updateDraftField("mdFinalGrade", v as AcrGrade | "NA")
                              }
                            >
                              <SelectTrigger className="rounded-xl text-xs font-semibold">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="NA">Not Applicable</SelectItem>
                                {Object.entries(GRADE_STYLES).map(([key, meta]) => (
                                  <SelectItem key={key} value={key}>
                                    {meta.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          <div>
                            <Label className="mb-1 text-xs font-semibold normal-case text-muted-foreground">
                              Accepting Authority Remarks
                            </Label>
                            <Textarea
                              rows={3}
                              disabled={!canEditMd}
                              value={draftReport.mdFinalRemarks}
                              onChange={(e) =>
                                updateDraftField("mdFinalRemarks", e.target.value)
                              }
                              placeholder="Final executive endorsement before locking ACR..."
                              className="rounded-xl text-xs"
                            />
                          </div>
                        </CardContent>
                      </Card>
                    </div>
                  </>
                )}

                {/* Sticky Bottom Action Bar */}
                <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg">
                  <div>
                    <div className="text-xs text-slate-400">
                      Current Record Status:{" "}
                      <span className="text-teal-300 font-bold">
                        {WORKFLOW_STAGES[currentStageIdx]?.label}
                      </span>
                    </div>
                    <div className="text-xs text-slate-300 mt-0.5">
                      {isLocked
                        ? "This confidential dossier is finalized, locked, and synced for annual increment review."
                        : `Viewing as ${ROLE_META[activeRole || "EMPLOYEE"].title}. Save progress or advance the workflow once your section is complete.`}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {canHrSkipDraftReport && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setSkipTargetReport(draftReport)}
                        className="rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold gap-1.5"
                      >
                        <FastForward className="w-3.5 h-3.5" /> Skip Stage
                      </Button>
                    )}
                    {canEditSelf && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          disabled={selfAppraisalMutation.isPending}
                          onClick={() =>
                            selfAppraisalMutation.mutate({ report: draftReport, submit: false })
                          }
                          className="rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold gap-1.5"
                        >
                          <Save className="w-3.5 h-3.5" /> Save Draft
                        </Button>
                        {draftReport.status === "SELF_APPRAISAL_PENDING" && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={selfAppraisalMutation.isPending}
                            onClick={() =>
                              selfAppraisalMutation.mutate({ report: draftReport, submit: true })
                            }
                            className="rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold text-xs gap-2"
                          >
                            <Send className="w-4 h-4" /> Submit to Dept. In-Charge
                          </Button>
                        )}
                      </>
                    )}

                    {canEditDept && (
                      <>
                        {draftReport.status === "DEPT_REVIEW_PENDING" && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => setShowReturnModal(true)}
                            className="rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold"
                          >
                            Return to Staff
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          disabled={deptReviewMutation.isPending}
                          onClick={() =>
                            deptReviewMutation.mutate({ report: draftReport, submit: false })
                          }
                          className="rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold gap-1.5"
                        >
                          <Save className="w-3.5 h-3.5" /> Save Draft
                        </Button>
                        {draftReport.status === "DEPT_REVIEW_PENDING" && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={deptReviewMutation.isPending}
                            onClick={() =>
                              deptReviewMutation.mutate({ report: draftReport, submit: true })
                            }
                            className="rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white font-bold text-xs gap-2"
                          >
                            <CircleCheck className="w-4 h-4" />{" "}
                            {draftReport.workflowTrack === "CLINICAL"
                              ? "Forward to Nursing Supervisors"
                              : "Forward to HR / AGM / GM"}
                          </Button>
                        )}
                      </>
                    )}

                    {canEditNursingSuper && (
                      <>
                        {draftReport.status === "NURSING_SUPER_REVIEW_PENDING" && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => setShowReturnModal(true)}
                            className="rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold"
                          >
                            Return to Dept.
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          disabled={nursingSuperMutation.isPending}
                          onClick={() =>
                            nursingSuperMutation.mutate({ report: draftReport, submit: false })
                          }
                          className="rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold gap-1.5"
                        >
                          <Save className="w-3.5 h-3.5" /> Save Draft
                        </Button>
                        {draftReport.status === "NURSING_SUPER_REVIEW_PENDING" && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={nursingSuperMutation.isPending}
                            onClick={() =>
                              nursingSuperMutation.mutate({ report: draftReport, submit: true })
                            }
                            className="rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold text-xs gap-2"
                          >
                            <CircleCheck className="w-4 h-4" /> Verify & Forward to HR / AGM / GM
                          </Button>
                        )}
                      </>
                    )}

                    {canEditHrReview && (
                      <>
                        {draftReport.status === "HR_AGM_GM_REVIEW_PENDING" && (
                          <button
                            type="button"
                            onClick={() => setShowReturnModal(true)}
                            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold"
                          >
                            {draftReport.workflowTrack === "CLINICAL"
                              ? "Return to Nursing Super"
                              : "Return to Dept."}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={hrReviewMutation.isPending}
                          onClick={() =>
                            hrReviewMutation.mutate({ report: draftReport, submit: false })
                          }
                          className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Save className="w-3.5 h-3.5" /> Save Draft
                        </button>
                        {draftReport.status === "HR_AGM_GM_REVIEW_PENDING" && (
                          <button
                            type="button"
                            disabled={hrReviewMutation.isPending}
                            onClick={() =>
                              hrReviewMutation.mutate({ report: draftReport, submit: true })
                            }
                            className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center gap-2"
                          >
                            <CircleCheck className="w-4 h-4" /> Submit HR Review
                          </button>
                        )}
                      </>
                    )}

                    {canEditAgm && (
                      <>
                        {draftReport.status === "HR_AGM_GM_REVIEW_PENDING" && (
                          <button
                            type="button"
                            onClick={() => setShowReturnModal(true)}
                            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold"
                          >
                            {draftReport.workflowTrack === "CLINICAL"
                              ? "Return to Nursing Super"
                              : "Return to Dept."}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={agmReviewMutation.isPending}
                          onClick={() =>
                            agmReviewMutation.mutate({ report: draftReport, submit: false })
                          }
                          className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Save className="w-3.5 h-3.5" /> Save Draft
                        </button>
                        {draftReport.status === "HR_AGM_GM_REVIEW_PENDING" && (
                          <button
                            type="button"
                            disabled={agmReviewMutation.isPending}
                            onClick={() =>
                              agmReviewMutation.mutate({ report: draftReport, submit: true })
                            }
                            className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-400 text-slate-950 font-bold text-xs flex items-center gap-2"
                          >
                            <CircleCheck className="w-4 h-4" /> Submit AGM Review
                          </button>
                        )}
                      </>
                    )}

                    {canEditGm && (
                      <>
                        {draftReport.status === "HR_AGM_GM_REVIEW_PENDING" && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => setShowReturnModal(true)}
                            className="rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold"
                          >
                            {draftReport.workflowTrack === "CLINICAL"
                              ? "Return to Nursing Super"
                              : "Return to Dept."}
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          disabled={gmReviewMutation.isPending}
                          onClick={() =>
                            gmReviewMutation.mutate({ report: draftReport, submit: false })
                          }
                          className="rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold gap-1.5"
                        >
                          <Save className="w-3.5 h-3.5" /> Save Draft
                        </Button>
                        {draftReport.status === "HR_AGM_GM_REVIEW_PENDING" && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={gmReviewMutation.isPending}
                            onClick={() =>
                              gmReviewMutation.mutate({ report: draftReport, submit: true })
                            }
                            className="rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs gap-2"
                          >
                            <Award className="w-4 h-4" /> Submit GM Calibration
                          </Button>
                        )}
                      </>
                    )}

                    {canEditMs && (
                      <>
                        {draftReport.status === "MS_REVIEW_PENDING" && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => setShowReturnModal(true)}
                            className="rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold"
                          >
                            Return to HR / AGM / GM
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          disabled={msReviewMutation.isPending}
                          onClick={() =>
                            msReviewMutation.mutate({ report: draftReport, submit: false })
                          }
                          className="rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold gap-1.5"
                        >
                          <Save className="w-3.5 h-3.5" /> Save Draft
                        </Button>
                        {draftReport.status === "MS_REVIEW_PENDING" && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={msReviewMutation.isPending}
                            onClick={() =>
                              msReviewMutation.mutate({ report: draftReport, submit: true })
                            }
                            className="rounded-xl bg-purple-500 hover:bg-purple-400 text-white font-bold text-xs gap-2"
                          >
                            <CircleCheck className="w-4 h-4" /> Endorse & Forward to MD
                          </Button>
                        )}
                      </>
                    )}

                    {canEditMd && (
                      <>
                        {draftReport.status === "MD_APPROVAL_PENDING" && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => setShowReturnModal(true)}
                            className="rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold"
                          >
                            Return to MS / COO
                          </Button>
                        )}
                        {draftReport.status === "MD_APPROVAL_PENDING" && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={mdApprovalMutation.isPending}
                            onClick={() =>
                              mdApprovalMutation.mutate({ report: draftReport, submit: true })
                            }
                            className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs gap-2"
                          >
                            <Lock className="w-4 h-4" /> Countersign & Lock ACR
                          </Button>
                        )}
                      </>
                    )}

                    {!isLocked &&
                      !canEditSelf &&
                      !canEditDept &&
                      !canEditNursingSuper &&
                      !canEditHrReview &&
                      !canEditAgm &&
                      !canEditGm &&
                      !canEditMs &&
                      !canEditMd &&
                      (() => {
                        const stageRole = WORKFLOW_STAGES.find(
                          (s) => s.id === draftReport.status
                        )?.role;
                        if (
                          stageRole &&
                          stageRole !== "LOCKED" &&
                          availableRoles.includes(stageRole)
                        ) {
                          return (
                            <button
                              type="button"
                              onClick={() => setActiveRole(stageRole)}
                              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-teal-300 border border-slate-700 font-semibold text-xs flex items-center gap-1.5"
                            >
                              Switch to Active Stage Evaluator{" "}
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          );
                        }
                        return null;
                      })()}
                  </div>
                </div>
              </div>
            ) : (
              <div className="lg:col-span-8 bg-card rounded-2xl border shadow-xs p-12 text-center space-y-3">
                <ShieldCheck className="w-10 h-10 text-teal-600 mx-auto opacity-75" />
                <div className="font-semibold text-sm">
                  No ACR Dossier Selected or Available
                </div>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  {activeRole === "EMPLOYEE"
                    ? "Your ACR dossier has not been released for the selected cycle yet. Please check back once HR initiates the appraisal cycle."
                    : "Select a staff appraisal file from the left panel or switch to HR Admin to enroll staff into the cycle."}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modals & Drawers */}
      <AuditTrailDrawer
        open={showAuditDrawer}
        onClose={() => setShowAuditDrawer(false)}
        report={draftReport}
      />

      <InitializeCycleDialog
        open={showInitDialog}
        onClose={() => setShowInitDialog(false)}
        activeCycle={activeCycle}
        cycles={cycles}
        onCreatedCycle={(id) => setSelectedCycleId(id)}
      />

      <AddSingleAcrDialog
        open={showAddSingleDialog}
        onClose={() => setShowAddSingleDialog(false)}
        cycleId={activeCycle?.id ?? null}
        onCreated={(rec) => setSelectedRecordId(rec.id)}
      />

      <AcrSettingsModal
        open={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
      />

      <ReassignOfficerModal
        open={showReassignModal}
        onClose={() => setShowReassignModal(false)}
        report={draftReport}
      />

      <ReturnReasonModal
        open={showReturnModal}
        onClose={() => setShowReturnModal(false)}
        isPending={returnMutation.isPending}
        onConfirm={(reason) => {
          if (draftReport) {
            returnMutation.mutate({ reportId: draftReport.id, reason });
          }
        }}
      />

      <SkipStageModal
        open={Boolean(skipTargetReport)}
        onClose={() => setSkipTargetReport(null)}
        report={skipTargetReport}
        isPending={skipStageMutation.isPending}
        onConfirm={(reason) => {
          if (skipTargetReport) {
            skipStageMutation.mutate({ reportId: skipTargetReport.id, reason });
          }
        }}
      />

      <StaffExemptionsModal
        open={showExemptionsModal}
        onClose={() => {
          setShowExemptionsModal(false);
          setExemptTargetStaff(null);
        }}
        initialTarget={exemptTargetStaff}
      />

      <DepartmentKpiModal
        open={showDeptKpiModal}
        onClose={() => setShowDeptKpiModal(false)}
        activeCycleId={activeCycle?.id ?? null}
      />

      <StaffKpiModal
        open={Boolean(kpiTargetReport)}
        onClose={() => setKpiTargetReport(null)}
        report={kpiTargetReport}
      />
    </div>
  );
}
