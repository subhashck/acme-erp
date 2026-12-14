import * as React from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { authClient } from "@/services/auth";
import { ModuleLayout } from "@/components/ModuleLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/ui/card";
import { Button } from "@/ui/button";
import { Select } from "@/ui/select";
import {
  Activity,
  Clock,
  Globe,
  LogOut,
  Monitor,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Users,
} from "lucide-react";
import { cn } from "@/utils/cn";

export const Route = createFileRoute("/_authenticated/admin/active-users")({
  beforeLoad: async () => {
    const session = await authClient.getSession();
    if (session.data?.user.role !== "admin") {
      throw redirect({
        to: "/",
      });
    }
  },
  component: ActiveUsersPage,
});

interface ActiveSessionRecord {
  sessionId: string;
  userId: string;
  name: string;
  email: string;
  role: string | null;
  employeeCode: string | null;
  staffRole: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  isCurrentSession: boolean;
}

function formatRelativeTime(value: string): string {
  const diffMs = Date.now() - new Date(value).getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) return "Just now";
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function getLocalTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Local";
  } catch {
    return "Local";
  }
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: getLocalTimeZone(),
    timeZoneName: "short",
  });
}

function parseDeviceSummary(ua: string | null): { label: string; isMobile: boolean } {
  if (!ua) return { label: "Unknown device", isMobile: false };
  const isMobile = /Mobile|Android|iPhone|iPad/i.test(ua);

  let browser = "Browser";
  if (ua.includes("Edg/")) browser = "Edge";
  else if (ua.includes("Chrome/")) browser = "Chrome";
  else if (ua.includes("Firefox/")) browser = "Firefox";
  else if (ua.includes("Safari/")) browser = "Safari";

  let os = "Unknown OS";
  if (ua.includes("Windows")) os = "Windows";
  else if (ua.includes("Android")) os = "Android";
  else if (ua.includes("iPhone") || ua.includes("iPad")) os = "iOS";
  else if (ua.includes("Mac OS X")) os = "macOS";
  else if (ua.includes("Linux")) os = "Linux";

  return { label: `${browser} on ${os}`, isMobile };
}

function ActiveUsersPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = React.useState("");
  const [roleFilter, setRoleFilter] = React.useState("");

  const activeUsersQuery = useQuery({
    queryKey: ["admin-active-users"],
    queryFn: async () => {
      const res = await fetch("/api/admin/active-users");
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error((json as { error?: string }).error || "Failed to fetch active users");
      }
      return (await res.json()) as ActiveSessionRecord[];
    },
    refetchInterval: 30000,
  });

  const revokeSessionMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      const res = await fetch(`/api/admin/active-users/sessions/${encodeURIComponent(sessionId)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error((json as { error?: string }).error || "Failed to revoke session");
      }
      return res.json();
    },
    onSuccess: () => {
      toast.success("Session revoked successfully");
      queryClient.invalidateQueries({ queryKey: ["admin-active-users"] });
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const sessions = activeUsersQuery.data ?? [];

  const uniqueUserCount = React.useMemo(
    () => new Set(sessions.map((s) => s.userId)).size,
    [sessions]
  );

  const adminSessionCount = React.useMemo(
    () => sessions.filter((s) => s.role === "admin").length,
    [sessions]
  );

  const filteredSessions = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return sessions.filter((s) => {
      if (roleFilter && (s.role ?? "staff") !== roleFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.employeeCode ?? "").toLowerCase().includes(q) ||
        (s.ipAddress ?? "").toLowerCase().includes(q) ||
        (s.userAgent ?? "").toLowerCase().includes(q)
      );
    });
  }, [sessions, search, roleFilter]);

  return (
    <ModuleLayout
      title="Active Users"
      description="Monitor currently signed-in users, active sessions, and recent session activity."
      action={
        <Button
          variant="outline"
          size="sm"
          onClick={() => activeUsersQuery.refetch()}
          disabled={activeUsersQuery.isFetching}
          className="gap-2"
        >
          <RefreshCw size={15} className={cn(activeUsersQuery.isFetching && "animate-spin")} />
          Refresh
        </Button>
      }
    >
      {/* KPI Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="shadow-sm">
          <CardContent className="pt-5 pb-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                Active Users
              </p>
              <p className="text-2xl font-bold mt-1">{uniqueUserCount}</p>
            </div>
            <div className="size-10 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <Users size={20} />
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardContent className="pt-5 pb-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                Active Sessions
              </p>
              <p className="text-2xl font-bold mt-1">{sessions.length}</p>
            </div>
            <div className="size-10 rounded-full bg-teal-500/10 text-teal-600 dark:text-teal-400 flex items-center justify-center">
              <Activity size={20} />
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardContent className="pt-5 pb-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                Admin Sessions
              </p>
              <p className="text-2xl font-bold mt-1">{adminSessionCount}</p>
            </div>
            <div className="size-10 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <ShieldCheck size={20} />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Active Sessions Table */}
      <Card className="shadow-sm">
        <CardHeader className="pb-4 border-b">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Activity className="text-emerald-600" size={18} />
                Currently Active Sessions
              </CardTitle>
              <CardDescription>
                Non-expired user sessions ordered by most recent activity (auto-refreshes every 30s, times in local time: {getLocalTimeZone()}).
              </CardDescription>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
              <div className="relative">
                <Search
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search user, email, IP..."
                  className="h-9 w-full sm:w-64 rounded-md border border-input bg-background pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>

              <div className="w-full sm:w-40">
                <Select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  options={[
                    ["", "All Roles"],
                    ["admin", "Admin"],
                    ["hr", "HR"],
                    ["staff", "Staff"],
                  ]}
                />
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {activeUsersQuery.isLoading ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Loading active user sessions...
            </div>
          ) : activeUsersQuery.isError ? (
            <div className="p-8 text-center text-sm text-destructive">
              {(activeUsersQuery.error as Error).message}
            </div>
          ) : filteredSessions.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              No active user sessions match your filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 border-b text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold">User</th>
                    <th className="px-4 py-3 text-left font-semibold">Role</th>
                    <th className="px-4 py-3 text-left font-semibold">Device & IP</th>
                    <th className="px-4 py-3 text-left font-semibold">Last Active</th>
                    <th className="px-4 py-3 text-left font-semibold">Signed In / Expires</th>
                    <th className="px-4 py-3 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredSessions.map((item) => {
                    const device = parseDeviceSummary(item.userAgent);
                    const role = item.role ?? "staff";
                    return (
                      <tr key={item.sessionId} className="hover:bg-muted/30 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <span className="size-2.5 rounded-full bg-emerald-500 shrink-0" title="Active session" />
                            <div>
                              <div className="font-medium flex items-center gap-2">
                                <span>{item.name}</span>
                                {item.isCurrentSession && (
                                  <span className="inline-flex items-center rounded-full bg-teal-500/15 px-2 py-0.5 text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                                    Current Session
                                  </span>
                                )}
                                {item.employeeCode && (
                                  <span className="inline-flex items-center rounded bg-muted px-1.5 py-0.5 text-[11px] font-mono text-muted-foreground">
                                    {item.employeeCode}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-muted-foreground">{item.email}</div>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3">
                          <span
                            className={cn(
                              "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize",
                              role === "admin"
                                ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                : role === "hr"
                                  ? "bg-blue-500/15 text-blue-700 dark:text-blue-300"
                                  : "bg-slate-500/15 text-slate-700 dark:text-slate-300"
                            )}
                          >
                            {role}
                          </span>
                          {item.staffRole && (
                            <div className="text-[11px] text-muted-foreground mt-0.5">
                              {item.staffRole}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3">
                          <div
                            className="flex items-center gap-1.5 font-medium text-xs"
                            title={item.userAgent ?? undefined}
                          >
                            {device.isMobile ? (
                              <Smartphone size={14} className="text-muted-foreground shrink-0" />
                            ) : (
                              <Monitor size={14} className="text-muted-foreground shrink-0" />
                            )}
                            <span>{device.label}</span>
                          </div>
                          <div className="flex items-center gap-1 text-xs text-muted-foreground mt-0.5">
                            <Globe size={12} className="shrink-0" />
                            <span>{item.ipAddress || "Unknown IP"}</span>
                          </div>
                        </td>

                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5 font-medium text-xs">
                            <Clock size={13} className="text-emerald-600 shrink-0" />
                            <span>{formatRelativeTime(item.updatedAt)}</span>
                          </div>
                          <div className="text-[11px] text-muted-foreground mt-0.5">
                            {formatDateTime(item.updatedAt)}
                          </div>
                        </td>

                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          <div>In: {formatDateTime(item.createdAt)}</div>
                          <div>Exp: {formatDateTime(item.expiresAt)}</div>
                        </td>

                        <td className="px-4 py-3 text-right">
                          {item.isCurrentSession ? (
                            <span className="text-xs text-muted-foreground italic">Active</span>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 gap-1.5 text-destructive hover:text-destructive"
                              disabled={revokeSessionMutation.isPending}
                              onClick={() => revokeSessionMutation.mutate(item.sessionId)}
                            >
                              <LogOut size={13} />
                              Revoke
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </ModuleLayout>
  );
}
