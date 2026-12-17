import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  Clock,
  Plus,
  BookOpen,
  FlaskConical,
  Stethoscope,
  Award,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/ui/input";
import { Card, CardContent } from "@/ui/card";
import { Badge } from "@/ui/badge";
import { toast } from "sonner";
import { HrTenantToggle } from "@/components/hr/HrTenantToggle";

export function CollegeAcademicRoster() {
  const queryClient = useQueryClient();

  const today = new Date().toISOString().slice(0, 10);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
  );
  const [selectedDutyType, setSelectedDutyType] = useState<string>("all");
  const [showScheduleModal, setShowScheduleModal] = useState(false);

  // New session state
  const [newSession, setNewSession] = useState({
    staffId: "",
    date: today,
    dutyType: "Theory Lecture",
    startTime: "09:00",
    endTime: "11:00",
    roomOrLab: "Lecture Hall 1",
    hospitalWard: "",
    notes: "",
  });

  // Faculty list for dropdown
  const { data: facultyData } = useQuery({
    queryKey: ["college-hr", "faculty-all-dropdown"],
    queryFn: async () => {
      const res = await fetch("/api/college/hr/faculty?pageSize=100");
      if (!res.ok) return { data: [] };
      return res.json();
    },
  });

  // Roster sessions
  const { data: sessions, isLoading } = useQuery({
    queryKey: ["college-hr", "roster", startDate, endDate, selectedDutyType],
    queryFn: async () => {
      const params = new URLSearchParams({
        startDate,
        endDate,
      });
      if (selectedDutyType !== "all") params.append("dutyType", selectedDutyType);
      const res = await fetch(`/api/college/hr/roster?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to load academic roster");
      return res.json();
    },
  });

  // Schedule mutation
  const scheduleMutation = useMutation({
    mutationFn: async (payload: any) => {
      const res = await fetch("/api/college/hr/roster", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to schedule session");
      }
      return res.json();
    },
    onSuccess: () => {
      toast.success("Academic duty scheduled successfully!");
      setShowScheduleModal(false);
      queryClient.invalidateQueries({ queryKey: ["college-hr", "roster"] });
    },
    onError: (err: any) => toast.error(err.message || "Failed to schedule duty"),
  });

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/college/hr/roster/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to remove roster session");
      return res.json();
    },
    onSuccess: () => {
      toast.success("Roster session removed");
      queryClient.invalidateQueries({ queryKey: ["college-hr", "roster"] });
    },
    onError: (err: any) => toast.error(err.message || "Failed to delete session"),
  });

  const handleCreateSession = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSession.staffId) {
      toast.error("Please select a faculty member");
      return;
    }
    scheduleMutation.mutate({
      staffId: Number(newSession.staffId),
      date: newSession.date,
      dutyType: newSession.dutyType,
      startTime: newSession.startTime,
      endTime: newSession.endTime,
      roomOrLab: newSession.roomOrLab || null,
      hospitalWard: newSession.hospitalWard || null,
      notes: newSession.notes || null,
    });
  };

  const getDutyIcon = (type: string) => {
    switch (type) {
      case "Theory Lecture":
        return <BookOpen size={15} className="text-blue-600 dark:text-blue-400" />;
      case "Skill Lab":
        return <FlaskConical size={15} className="text-purple-600 dark:text-purple-400" />;
      case "Hospital Clinical Ward":
        return <Stethoscope size={15} className="text-emerald-600 dark:text-emerald-400" />;
      case "Exam Invigilation":
        return <Award size={15} className="text-amber-600 dark:text-amber-400" />;
      default:
        return <Clock size={15} className="text-muted-foreground" />;
    }
  };

  return (
    <div className="flex-1 space-y-6 p-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Calendar className="h-7 w-7 text-teal-600 dark:text-teal-400" />
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Academic Duty Roster
            </h1>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Schedule theory lectures, skill lab demonstrations, hospital clinical rounds, and exam duties
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <HrTenantToggle />
          <Button
            onClick={() => setShowScheduleModal(true)}
            className="bg-teal-600 hover:bg-teal-700 text-white font-medium shadow-sm gap-2"
          >
            <Plus size={16} />
            Schedule Duty Session
          </Button>
        </div>
      </div>

      {/* Date & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card p-3 rounded-xl border border-border shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>From:</span>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-36 text-xs h-8"
            />
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span>To:</span>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-36 text-xs h-8"
            />
          </div>
          <select
            className="rounded-md border border-input bg-background px-3 py-1.5 text-xs text-foreground focus:outline-hidden focus:ring-1 focus:ring-teal-500 h-8"
            value={selectedDutyType}
            onChange={(e) => setSelectedDutyType(e.target.value)}
          >
            <option value="all">All Duty Types</option>
            <option value="Theory Lecture">Theory Lecture</option>
            <option value="Skill Lab">Skill Lab</option>
            <option value="Hospital Clinical Ward">Hospital Clinical Ward</option>
            <option value="Exam Invigilation">Exam Invigilation</option>
            <option value="Weekly Off">Weekly Off</option>
          </select>
        </div>

        <div className="text-xs text-muted-foreground">
          Showing {sessions?.length || 0} scheduled duties
        </div>
      </div>

      {/* Sessions Grid */}
      {isLoading ? (
        <div className="py-12 text-center text-sm text-muted-foreground">
          Loading academic duty schedule...
        </div>
      ) : sessions?.length === 0 ? (
        <Card className="border border-border/80 p-12 text-center text-muted-foreground">
          <p className="text-sm">No duty sessions scheduled for the selected period.</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowScheduleModal(true)}
            className="mt-3 gap-1.5"
          >
            <Plus size={14} /> Schedule First Session
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {sessions?.map((session: any) => (
            <Card
              key={session.id}
              className="border border-border/80 shadow-xs hover:border-teal-500/40 transition-colors"
            >
              <CardContent className="p-4 space-y-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2">
                    <div className="p-2 rounded-lg bg-muted flex items-center justify-center">
                      {getDutyIcon(session.dutyType)}
                    </div>
                    <div>
                      <h4 className="font-semibold text-xs text-foreground">{session.staffName}</h4>
                      <p className="text-[11px] text-muted-foreground">
                        {session.departmentName || "General Nursing"}
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => deleteMutation.mutate(session.id)}
                    className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 size={13} />
                  </Button>
                </div>

                <div className="space-y-1.5 pt-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-foreground">{session.date}</span>
                    <span className="font-mono text-muted-foreground">
                      {session.startTime} - {session.endTime}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Badge variant="outline" className="text-[10px] font-semibold">
                      {session.dutyType}
                    </Badge>
                    {session.roomOrLab && (
                      <span className="text-[11px] text-muted-foreground font-medium">
                        📍 {session.roomOrLab}
                      </span>
                    )}
                    {session.hospitalWard && (
                      <span className="text-[11px] text-blue-600 dark:text-blue-400 font-medium">
                        🏥 {session.hospitalWard}
                      </span>
                    )}
                  </div>

                  {session.notes && (
                    <p className="text-[11px] text-muted-foreground italic pt-1 border-t border-border/40">
                      "{session.notes}"
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Schedule Duty Modal */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl shadow-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                <Calendar size={18} className="text-teal-600" />
                Schedule Academic Duty Session
              </h3>
              <button
                onClick={() => setShowScheduleModal(false)}
                className="text-muted-foreground hover:text-foreground text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateSession} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-foreground">
                  Faculty Member <span className="text-destructive">*</span>
                </label>
                <select
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-hidden focus:ring-1 focus:ring-teal-500"
                  value={newSession.staffId}
                  onChange={(e) => setNewSession({ ...newSession, staffId: e.target.value })}
                  required
                >
                  <option value="">Select Faculty...</option>
                  {facultyData?.data?.map((f: any) => (
                    <option key={f.staffId} value={f.staffId}>
                      {f.name} ({f.designation})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">Date</label>
                  <Input
                    type="date"
                    value={newSession.date}
                    onChange={(e) => setNewSession({ ...newSession, date: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">Duty Type</label>
                  <select
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
                    value={newSession.dutyType}
                    onChange={(e) => setNewSession({ ...newSession, dutyType: e.target.value })}
                  >
                    <option value="Theory Lecture">Theory Lecture</option>
                    <option value="Skill Lab">Skill Lab</option>
                    <option value="Hospital Clinical Ward">Hospital Clinical Ward</option>
                    <option value="Exam Invigilation">Exam Invigilation</option>
                    <option value="Weekly Off">Weekly Off</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">Start Time</label>
                  <Input
                    type="time"
                    value={newSession.startTime}
                    onChange={(e) => setNewSession({ ...newSession, startTime: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">End Time</label>
                  <Input
                    type="time"
                    value={newSession.endTime}
                    onChange={(e) => setNewSession({ ...newSession, endTime: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">Room / Lab (Campus)</label>
                  <Input
                    placeholder="Lecture Hall 1 / Nursing Lab"
                    value={newSession.roomOrLab}
                    onChange={(e) => setNewSession({ ...newSession, roomOrLab: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-foreground">Hospital Ward (Clinical)</label>
                  <Input
                    placeholder="e.g. ICU / Female Medical Ward"
                    value={newSession.hospitalWard}
                    onChange={(e) => setNewSession({ ...newSession, hospitalWard: e.target.value })}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-foreground">Topic & Notes</label>
                <Input
                  placeholder="e.g. Fundamental Nursing Skills Demo / Batch 2026"
                  value={newSession.notes}
                  onChange={(e) => setNewSession({ ...newSession, notes: e.target.value })}
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowScheduleModal(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={scheduleMutation.isPending}
                  className="bg-teal-600 hover:bg-teal-700 text-white"
                >
                  {scheduleMutation.isPending ? "Scheduling..." : "Schedule Duty"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
