import { Link, Outlet, useRouter, useLocation, useRouteContext } from "@tanstack/react-router";
import { useStore } from "@tanstack/react-store";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Home,
  LogOut,
  Search,
  Settings,
  ShieldCheck,
  Users,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  CalendarClock,
  CalendarDays,
  Clock,
  Landmark,
  Receipt,
  Menu,
  X,
  Building,
  Building2,
  Percent,
  Coins,
  CreditCard,
  Syringe,
  Bell,
  Check,
  CheckCircle,
  AlertTriangle,
  AlertCircle,
  Info,
  MessageSquare,
  Trash2,
  ShoppingCart,
  ShoppingBag,
  Package,
  Layers,
  Scale,
  CalendarOff,
  FileBarChart,
  GraduationCap,
  Award,
  FileQuestion,
  MonitorSmartphone,
  Stethoscope,
  BookOpen,
  Activity,
} from "lucide-react";
import { DesktopPinDialog } from "./DesktopPinDialog";
import { authClient } from "../services/auth";
import { uiStore } from "../lib/ui-store";
import { Button } from "../ui/button";
import { PwaInstallButton } from "./PwaProvider";
import { PageTransition } from "./PageTransition";
// import { Input } from "../ui/input";
import * as React from "react";
import { cn } from "../utils/cn";
import { useHospitalSettings } from "../lib/settings";
import { notificationsStore, notificationsActions } from "../lib/notifications-store";
import { useRpcQuery } from "../lib/query";
import { client } from "../services/rpc";
import { chatStore, chatActions } from "../lib/chat-store";
import { useUserPermissions, PermissionsProvider } from "../lib/permissions";

const getBreadcrumbs = (pathname: string) => {
  const items = [{ label: "Home", to: "/" }];

  if (pathname === "/" || pathname === "") {
    return items;
  }

  if (pathname === "/settings" || pathname === "/settings/") {
    items.push({ label: "Settings", to: "/settings" });
    return items;
  }

  if (pathname === "/hr" || pathname === "/hr/") {
    items.push({ label: "Employee Details", to: "/hr/staff-list" });
    return items;
  }

  if (pathname === "/sops" || pathname.startsWith("/sops/")) {
    items.push({ label: "SOP's & Policies", to: "/sops" });
    if (pathname.startsWith("/sops/") && pathname !== "/sops") {
      items.push({ label: "SOP Document", to: pathname });
    }
    return items;
  }

  if (pathname === "/assessments" || pathname.startsWith("/assessments/")) {
    items.push({ label: "Assessments", to: "/assessments" });
    if (pathname.startsWith("/assessments/cbt-results")) items.push({ label: "CBT Results", to: "/assessments/cbt-results" });
    if (pathname.startsWith("/assessments/skill-assessments")) items.push({ label: "Skill Assessments", to: "/assessments/skill-assessments" });
    if (pathname.startsWith("/assessments/question-bank")) items.push({ label: "Question Bank", to: "/assessments/question-bank" });
    if (pathname.startsWith("/assessments/online-cbt")) items.push({ label: "Online CBT", to: "/assessments/online-cbt" });
    if (pathname.startsWith("/assessments/settings")) items.push({ label: "Settings", to: "/assessments/settings" });
    if (pathname.startsWith("/assessments/certificates/")) items.push({ label: "CBT Result Certificate", to: pathname });
    return items;
  }

  if (pathname.startsWith("/hr/")) {
    items.push({ label: "HR Management", to: "/hr/staff-list" });
    const sub = pathname.replace("/hr/", "");
    if (sub === "roster") {
      items.push({ label: "Shift Roster", to: "/hr/roster" });
    } else if (sub === "leaves") {
      items.push({ label: "Leave Management", to: "/hr/leaves" });
    } else if (sub === "attendance") {
      items.push({ label: "Attendance", to: "/hr/attendance" });
    } else if (sub === "payroll-deductions") {
      items.push({ label: "Payroll Deductions", to: "/hr/payroll-deductions" });
    } else if (sub === "payroll") {
      items.push({ label: "Payroll", to: "/hr/payroll" });
    } else if (sub === "add-staff") {
      items.push({ label: "Add Employee", to: "/hr/add-staff" });
    } else if (sub === "view-staff") {
      items.push({ label: "Staff Details", to: "/hr/view-staff" });
    } else if (sub === "view-payslip") {
      items.push({ label: "View Payslip", to: "/hr/view-payslip" });
    } else if (sub === "review-leave") {
      items.push({ label: "Review Leave", to: "/hr/review-leave" });
    } else if (sub === "staff-list") {
      items.push({ label: "Staff List", to: "/hr/staff-list" });
    } else if (sub === "off-day-requests") {
      items.push({ label: "Off-Day Requests", to: "/hr/off-day-requests" });
    } else if (sub === "question-bank" || sub.startsWith("question-bank")) {
      items.push({ label: "Question Bank (NABH)", to: "/assessments/question-bank" });
    } else if (sub === "skill-assessments" || sub.startsWith("skill-assessments")) {
      items.push({ label: "Skill Assessments (NABH)", to: "/assessments/skill-assessments" });
    }
    return items;
  }

  if (pathname.startsWith("/masters/")) {
    items.push({ label: "Masters", to: "/masters/roles" });
    const sub = pathname.replace("/masters/", "");
    if (sub === "roles") {
      items.push({ label: "Roles", to: "/masters/roles" });
    } else if (sub === "leave-types") {
      items.push({ label: "Leave Types", to: "/masters/leave-types" });
    } else if (sub === "departments") {
      items.push({ label: "Departments", to: "/masters/departments" });
    } else if (sub === "shifts") {
      items.push({ label: "Shifts", to: "/masters/shifts" });
    } else if (sub === "salary-templates") {
      items.push({ label: "Salary Templates", to: "/masters/salary-templates" });
    } else if (sub === "banks") {
      items.push({ label: "Banks", to: "/masters/banks" });
    } else if (sub === "management-approvers") {
      items.push({ label: "Management Approvers", to: "/masters/management-approvers" });
    } else if (sub === "nursing-supers") {
      items.push({ label: "Nursing Supers", to: "/masters/nursing-supers" });
    } else if (sub === "academic") {
      items.push({ label: "Academic Depts & Designations", to: "/masters/academic" });
    }
    return items;
  }

  if (pathname.startsWith("/accounts/")) {
    items.push({ label: "Accounts", to: "/accounts/service-charges" });
    const sub = pathname.replace("/accounts/", "");
    if (sub === "service-charges") {
      items.push({ label: "Service Charges", to: "/accounts/service-charges" });
    } else if (sub === "reports" || sub.startsWith("reports/")) {
      items.push({ label: "Daily Closing Reports", to: "/accounts/reports" });
    } else if (sub === "monthly-report") {
      items.push({ label: "Monthly Report", to: "/accounts/monthly-report" });
    } else if (sub === "bank-expenses") {
      items.push({ label: "Bank Expenses", to: "/accounts/bank-expenses" });
    } else if (sub === "bank-accounts") {
      items.push({ label: "Bank Accounts", to: "/accounts/bank-accounts" });
    }
    return items;
  }

  if (pathname === "/capital" || pathname.startsWith("/capital/")) {
    items.push({ label: "Capital Finances", to: "/capital" });
    const sub = pathname.replace("/capital/", "").replace("/capital", "");
    if (sub === "facilities") {
      items.push({ label: "Liabilities & Advances", to: "/capital/facilities" });
    } else if (sub === "facility" || sub === "facility/") {
      items.push({ label: "Facility 360° Profile", to: "/capital/facility" });
    } else if (sub.startsWith("facility/")) {
      items.push({ label: "Facility 360° Profile", to: "/capital/facility" });
      items.push({ label: "Profile Details", to: pathname });
    } else if (sub === "daily-collections") {
      items.push({ label: "Daily Collection Hub", to: "/capital/daily-collections" });
    } else if (sub === "repayments") {
      items.push({ label: "Repayment Ledger", to: "/capital/repayments" });
    } else if (sub === "cash-flow") {
      items.push({ label: "Cash Flow & Infusions", to: "/capital/cash-flow" });
    }
    return items;
  }

  if (pathname.startsWith("/purchases/")) {
    items.push({ label: "Purchases", to: "/purchases/purchase-orders" });
    const sub = pathname.replace("/purchases/", "");
    if (sub === "purchase-orders") {
      items.push({ label: "Purchase Orders", to: "/purchases/purchase-orders" });
    } else if (sub === "grns") {
      items.push({ label: "Goods Receipt Notes", to: "/purchases/grns" });
    } else if (sub === "vendors") {
      items.push({ label: "Suppliers & Vendors", to: "/purchases/vendors" });
    } else if (sub === "bills") {
      items.push({ label: "Bills & Invoices", to: "/purchases/bills" });
    } else if (sub === "items") {
      items.push({ label: "Items", to: "/purchases/items" });
    } else if (sub === "item-types") {
      items.push({ label: "Item Types", to: "/purchases/item-types" });
    } else if (sub === "unit-types") {
      items.push({ label: "Unit Types", to: "/purchases/unit-types" });
    }
    return items;
  }

  if (pathname.startsWith("/clinical/")) {
    items.push({ label: "Clinical", to: "/clinical/immunization" });
    const sub = pathname.replace("/clinical/", "");
    if (sub === "immunization") {
      items.push({ label: "Immunization History", to: "/clinical/immunization" });
    }
    return items;
  }

  if (pathname.startsWith("/admin/")) {
    items.push({ label: "Admin Console", to: "/admin/users" });
    const sub = pathname.replace("/admin/", "");
    if (sub === "users") {
      items.push({ label: "User Management", to: "/admin/users" });
    } else if (sub === "active-users") {
      items.push({ label: "Active Users", to: "/admin/active-users" });
    } else if (sub === "hospital") {
      items.push({ label: "Hospital Profile", to: "/admin/hospital" });
    } else if (sub === "payroll") {
      items.push({ label: "Payroll statutory", to: "/admin/payroll" });
    } else if (sub === "localization") {
      items.push({ label: "Localization", to: "/admin/localization" });
    } else if (sub === "patients") {
      items.push({ label: "Patient Directory", to: "/admin/patients" });
    }
    return items;
  }

  if (pathname === "/college") {
    items.push({ label: "Nursing College Dashboard", to: "/college" });
    return items;
  }

  if (pathname.startsWith("/college/")) {
    items.push({ label: "Nursing College", to: "/college" });
    const sub = pathname.replace("/college/", "");
    if (sub === "courses") {
      items.push({ label: "Masters", to: "/college/courses" });
      items.push({ label: "Courses & Batches", to: "/college/courses" });
    } else if (sub === "academic-schedules") {
      items.push({ label: "Masters", to: "/college/academic-schedules" });
      items.push({ label: "Academic Schedules", to: "/college/academic-schedules" });
    } else if (sub === "subjects") {
      items.push({ label: "Masters", to: "/college/subjects" });
      items.push({ label: "Subject Master", to: "/college/subjects" });
    } else if (sub === "fee-structures") {
      items.push({ label: "Masters", to: "/college/fee-structures" });
      items.push({ label: "Fee Structures Master", to: "/college/fee-structures" });
    } else if (sub === "referrers") {
      items.push({ label: "Masters", to: "/college/referrers" });
      items.push({ label: "Referral Partners Master", to: "/college/referrers" });
    } else if (sub === "students" || sub.startsWith("students/")) {
      items.push({ label: "Student Master List", to: "/college/students" });
    } else if (sub.startsWith("student/")) {
      items.push({ label: "Student Master List", to: "/college/students" });
      items.push({ label: "Student Profile", to: "/college/students" });
    } else if (sub === "admissions") {
      items.push({ label: "Admissions Pipeline", to: "/college/admissions" });
    } else if (sub === "fees") {
      items.push({ label: "Fee Ledger & Collection", to: "/college/fees" });
    } else if (sub === "general-receipts") {
      items.push({ label: "General & Misc Receipts", to: "/college/general-receipts" });
    } else if (sub === "expenses") {
      items.push({ label: "Expense Vouchers", to: "/college/expenses" });
    } else if (sub === "fee-dues") {
      items.push({ label: "Student Fee Due Tracking", to: "/college/fee-dues" });
    } else if (sub === "attendance") {
      items.push({ label: "Attendance Marking", to: "/college/attendance" });
    } else if (sub.startsWith("reports/")) {
      items.push({ label: "Reports", to: "/college/reports/daily-income-expenses" });
      const repSub = sub.replace("reports/", "");
      if (repSub === "daily-income-expenses") {
        items.push({ label: "Daily Income & Expenses", to: "/college/reports/daily-income-expenses" });
      } else if (repSub === "due-student-wise") {
        items.push({ label: "Due Report Student wise", to: "/college/reports/due-student-wise" });
      } else if (repSub === "due-monthly-wise") {
        items.push({ label: "Due Report (Periodic)", to: "/college/reports/due-monthly-wise" });
      }
    } else if (sub.startsWith("hr/")) {
      items.push({ label: "Faculty & Staff (HR)", to: "/college/hr/faculty" });
      const hrSub = sub.replace("hr/", "");
      if (hrSub === "faculty" || hrSub.startsWith("faculty/")) {
        items.push({ label: "Faculty Directory", to: "/college/hr/faculty" });
      } else if (hrSub === "add-faculty") {
        items.push({ label: "Onboard Faculty", to: "/college/hr/add-faculty" });
      } else if (hrSub === "roster") {
        items.push({ label: "Academic Roster", to: "/college/hr/roster" });
      } else if (hrSub === "leaves") {
        items.push({ label: "Faculty Leaves", to: "/college/hr/leaves" });
      } else if (hrSub === "attendance") {
        items.push({ label: "Campus Attendance", to: "/college/hr/attendance" });
      } else if (hrSub === "payroll") {
        items.push({ label: "College Payroll", to: "/college/hr/payroll" });
      }
    }
    return items;
  }

  if (pathname === "/dashboard" || pathname.startsWith("/dashboard/")) {
    items.push({ label: "Dashboard", to: "/dashboard/inventory" });
    const sub = pathname.replace("/dashboard/", "").replace("/dashboard", "");
    if (sub === "inventory") {
      items.push({ label: "Pharmacy Stock", to: "/dashboard/inventory" });
    }
    return items;
  }

  if (pathname.startsWith("/inventory/")) {
    items.push({ label: "Inventory", to: "/inventory/stores" });
    const sub = pathname.replace("/inventory/", "");
    if (sub === "stores") {
      items.push({ label: "Stores Master", to: "/inventory/stores" });
    } else if (sub === "stock") {
      items.push({ label: "Live Stock Inquiry", to: "/inventory/stock" });
    } else if (sub === "ledger") {
      items.push({ label: "Stock Ledger", to: "/inventory/ledger" });
    } else if (sub === "purchase-invoices" || sub.startsWith("purchase-invoices/")) {
      items.push({ label: "Purchase Invoices", to: "/inventory/purchase-invoices" });
    } else if (sub === "requisitions") {
      items.push({ label: "Store Indents", to: "/inventory/requisitions" });
    } else if (sub === "transfers") {
      items.push({ label: "Stock Transfers", to: "/inventory/transfers" });
    } else if (sub === "pos") {
      items.push({ label: "POS Billing Terminal", to: "/inventory/pos" });
    } else if (sub === "invoices") {
      items.push({ label: "Sales Invoices", to: "/inventory/invoices" });
    } else if (sub === "adjustments") {
      items.push({ label: "Stock Adjustments", to: "/inventory/adjustments" });
    } else if (sub === "reports") {
      items.push({ label: "Inventory Reports", to: "/inventory/reports" });
    }
    return items;
  }

  if (pathname === "/front-office" || pathname.startsWith("/front-office/")) {
    items.push({ label: "Front Office", to: "/front-office" });
    if (pathname === "/front-office/new") {
      items.push({ label: "New Handover", to: "/front-office/new" });
    } else if (pathname === "/front-office/patients") {
      items.push({ label: "Patient Directory", to: "/front-office/patients" });
    } else if (pathname === "/front-office/razorpay-reconciliation") {
      items.push({ label: "Razorpay Reconciliation", to: "/front-office/razorpay-reconciliation" });
    }
    return items;
  }

  return items;
};

export function Shell() {
  const context = useRouteContext({ from: "/_authenticated" }) as { session?: any };
  return (
    <PermissionsProvider session={context?.session}>
      <ShellContent session={context?.session} />
    </PermissionsProvider>
  );
}

function ShellContent({ session }: { session: any }) {
  const router = useRouter();
  const location = useLocation();
  // const search = useStore(uiStore, (state) => state.search);
  const hospital = useHospitalSettings();
  const [dashboardOpen, setDashboardOpen] = React.useState(false);
  const [collegeOpen, setCollegeOpen] = React.useState(false);
  const [frontOfficeOpen, setFrontOfficeOpen] = React.useState(false);
  const [collegeMastersOpen, setCollegeMastersOpen] = React.useState(false);
  const [collegeReportsOpen, setCollegeReportsOpen] = React.useState(false);
  const [collegeHrOpen, setCollegeHrOpen] = React.useState(false);
  const [hrOpen, setHrOpen] = React.useState(false);
  const [assessmentsOpen, setAssessmentsOpen] = React.useState(false);
  const [doctorCbtOpen, setDoctorCbtOpen] = React.useState(false);
  const [accountsOpen, setAccountsOpen] = React.useState(false);
  const [capitalOpen, setCapitalOpen] = React.useState(false);
  const [purchasesOpen, setPurchasesOpen] = React.useState(false);
  const [inventoryOpen, setInventoryOpen] = React.useState(false);
  const [purchasesMastersOpen, setPurchasesMastersOpen] = React.useState(false);
  const [mastersOpen, setMastersOpen] = React.useState(false);
  const [adminOpen, setAdminOpen] = React.useState(false);
  const [isSidebarMinimized, setIsSidebarMinimized] = React.useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = React.useState(false);
  const [isDesktop, setIsDesktop] = React.useState(() => window.matchMedia("(min-width: 1024px)").matches);
  const isSidebarCollapsed = isDesktop && isSidebarMinimized;
  const mobileMenuButtonRef = React.useRef<HTMLButtonElement>(null);
  const sidebarRef = React.useRef<HTMLElement>(null);

  React.useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const sync = () => {
      setIsDesktop(media.matches);
      if (media.matches) setIsMobileMenuOpen(false);
    };
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  React.useEffect(() => {
    if (!isMobileMenuOpen || isDesktop) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = requestAnimationFrame(() => sidebarRef.current?.querySelector<HTMLButtonElement>("[data-mobile-close]")?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsMobileMenuOpen(false);
      if (event.key === "Tab") {
        const controls = Array.from(sidebarRef.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])") ?? [])
          .filter(control => control.getClientRects().length && !control.closest("[inert]"));
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      if (!window.matchMedia("(min-width: 1024px)").matches) mobileMenuButtonRef.current?.focus();
    };
  }, [isMobileMenuOpen, isDesktop]);

  const {
    isAdmin,
    isHr,
    currentStaff,
    isManagementApprover,
    canViewHr,
    canViewAssessments,
    canViewDoctorCbt,
    canManageDoctorCbt,
    isDoctorCandidate,
    isExternalDoctor,
    canViewAccounts: isAccountsVisible,
    canViewCollege,
    canViewFrontOffice,
    canViewInventory,
    canViewPurchases,
    canViewDashboard,
    canViewRosterAndLeaves,
    canViewSops,
    canManageSops,
    canViewAcr,
  } = useUserPermissions();
  const displayName = currentStaff?.name || session?.user?.name || session?.data?.user?.name;

  React.useEffect(() => {
    if (location.pathname.startsWith("/dashboard")) setDashboardOpen(true);
    if (location.pathname.startsWith("/college")) setCollegeOpen(true);
    if (location.pathname.startsWith("/front-office")) setFrontOfficeOpen(true);
    if (location.pathname.startsWith("/college/reports")) setCollegeReportsOpen(true);
    if (location.pathname.startsWith("/college/hr")) setCollegeHrOpen(true);
    if (
      location.pathname.startsWith("/college/courses") ||
      location.pathname.startsWith("/college/academic-schedules") ||
      location.pathname.startsWith("/college/subjects") ||
      location.pathname.startsWith("/college/fee-structures")
    ) {
      setCollegeMastersOpen(true);
    }
    if (location.pathname.startsWith("/hr/")) setHrOpen(true);
    if (location.pathname.startsWith("/assessments")) setAssessmentsOpen(true);
    if (location.pathname.startsWith("/doctor-cbt")) setDoctorCbtOpen(true);
    if (location.pathname.startsWith("/accounts/")) setAccountsOpen(true);
    if (location.pathname.startsWith("/capital")) setCapitalOpen(true);
    if (location.pathname.startsWith("/purchases/")) setPurchasesOpen(true);
    if (location.pathname.startsWith("/inventory/")) setInventoryOpen(true);
    if (location.pathname.startsWith("/masters/")) setMastersOpen(true);
    if (location.pathname.startsWith("/admin/")) setAdminOpen(true);
  }, [location.pathname]);

  // Notification system state and hooks
  const { notifications } = useStore(notificationsStore);
  const unreadCount = notifications.filter((n) => !n.read).length;
  const [notificationsOpen, setNotificationsOpen] = React.useState(false);
  const [mobileAccountOpen, setMobileAccountOpen] = React.useState(false);
  const dropdownRef = React.useRef<HTMLDivElement>(null);
  const mobileDropdownRef = React.useRef<HTMLDivElement>(null);
  const [isDesktopPinOpen, setIsDesktopPinOpen] = React.useState(false);

  // Chat system global state and unread count
  const chatState = useStore(chatStore);
  const totalChatUnread = chatState.conversations.reduce((sum, c) => sum + c.unread, 0);

  React.useEffect(() => {
    notificationsActions.fetchNotifications();
    notificationsActions.connectSSE();

    chatActions.fetchConversations();
    chatActions.connectSSE();

    return () => {
      notificationsActions.disconnectSSE();
      chatActions.disconnectSSE();
    };
  }, []);

  React.useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setNotificationsOpen(false);
      }
      if (mobileDropdownRef.current && !mobileDropdownRef.current.contains(event.target as Node)) {
        setMobileAccountOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const renderNotificationsHeader = (compact = false) => (
    <div className={cn("flex items-center justify-between border-b", compact ? "px-3.5 py-2.5" : "px-4 py-3")}>
      <div className={cn("font-semibold flex items-center gap-2", compact ? "text-xs" : "text-sm")}>
        <span>Notifications</span>
        {unreadCount > 0 && (
          <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
            {unreadCount}
          </span>
        )}
      </div>
      <div className="flex items-center gap-3">
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={() => notificationsActions.clearAll()}
            className={cn("flex items-center gap-1 text-muted-foreground hover:text-foreground cursor-pointer transition-colors", compact ? "text-[11px]" : "text-xs")}
          >
            <Check className="size-3" /> Mark all read
          </button>
        )}
        {notifications.length > 0 && (
          <button
            type="button"
            onClick={() => notificationsActions.deleteAll()}
            className={cn("flex items-center gap-1 text-rose-500 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer transition-colors", compact ? "text-[11px]" : "text-xs")}
          >
            <Trash2 className="size-3" /> Delete all
          </button>
        )}
      </div>
    </div>
  );

  const renderNotificationsBody = (closePopover: () => void, maxHeightClass: string, compact = false) => (
    <div className={cn(maxHeightClass, "overflow-y-auto custom-scrollbar divide-y divide-border")}>
      {notifications.length === 0 ? (
        <div className={cn("flex flex-col items-center justify-center py-6 text-muted-foreground", compact ? "text-[11px]" : "text-xs")}>
          <Bell className="size-7 mb-1.5 opacity-40" />
          No notifications
        </div>
      ) : (
        notifications.map((n) => {
          const Icon =
            {
              success: CheckCircle,
              error: AlertCircle,
              warning: AlertTriangle,
              info: Info,
            }[n.type as "success" | "error" | "warning" | "info"] || Info;

          return (
            <div
              key={n.id}
              className={cn(
                "flex items-start gap-2.5 transition-colors hover:bg-muted/40",
                compact ? "p-3" : "p-4",
                !n.read && "bg-primary/5 font-medium"
              )}
            >
              <div
                className={cn(
                  "grid place-items-center rounded-full shrink-0",
                  compact ? "size-7" : "size-8",
                  n.type === "success" && "bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400",
                  n.type === "error" && "bg-rose-500/10 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400",
                  n.type === "warning" && "bg-amber-500/10 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400",
                  n.type === "info" && "bg-blue-500/10 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400"
                )}
              >
                <Icon className={compact ? "size-3.5" : "size-4"} />
              </div>
              <div className="flex-1 min-w-0">
                <p className={cn("font-semibold truncate text-foreground", compact ? "text-[11px]" : "text-xs")}>{n.title}</p>
                <p className={cn("text-muted-foreground mt-0.5 whitespace-pre-wrap", compact ? "text-[11px]" : "text-xs")}>{n.message}</p>
                <div className="flex items-center gap-3 mt-1.5">
                  {n.link && (
                    <Link
                      to={n.link}
                      onClick={() => {
                        closePopover();
                        if (!n.read) {
                          notificationsActions.clearNotification(n.id);
                        }
                      }}
                      className="text-[10px] text-teal-600 dark:text-teal-400 hover:underline font-semibold"
                    >
                      View action
                    </Link>
                  )}
                  <span className="text-[9px] text-muted-foreground">
                    {new Date(n.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => notificationsActions.clearNotification(n.id)}
                    className="p-1 rounded-md text-muted-foreground hover:text-foreground cursor-pointer hover:bg-black/5 dark:hover:bg-white/10"
                    title="Mark as read"
                  >
                    <Check className="size-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => notificationsActions.deleteNotification(n.id)}
                  className="p-1 rounded-md text-muted-foreground hover:text-rose-500 cursor-pointer hover:bg-black/5 dark:hover:bg-white/10"
                  title="Delete notification"
                >
                  <Trash2 className="size-3" />
                </button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );

  const signOut = async () => {
    // Push registrations are bound to the session and are removed by the
    // server when it expires. Do not make logout wait on the push endpoint.
    await authClient.signOut();
    await router.invalidate();
    await router.navigate({ to: "/login", search: { redirect: "/" } });
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Mobile Sidebar Overlay Backdrop */}
      <div
        aria-hidden="true"
        className={cn("erp-sidebar-backdrop fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden", isMobileMenuOpen && "is-open")}
        onClick={() => setIsMobileMenuOpen(false)}
      />

      <aside
        ref={sidebarRef}
        id="app-sidebar"
        aria-label="Main navigation"
        inert={!isDesktop && !isMobileMenuOpen || undefined}
        data-collapsed={isSidebarCollapsed}
        className={cn(
          "erp-sidebar fixed inset-y-0 left-0 border-r border-sidebar-border py-6 z-50 flex flex-col bg-sidebar/95 text-sidebar-foreground backdrop-blur",
          isMobileMenuOpen && "is-open shadow-2xl lg:shadow-none"
        )}
      >
        {/* Minimize Button */}
        <button
          onClick={() => setIsSidebarMinimized(!isSidebarMinimized)}
          className="absolute -right-3 top-8 z-40 hidden lg:flex size-6 items-center justify-center rounded-full border bg-lime-500/80 shadow-md hover:bg-blue-600 cursor-pointer transition-colors"
          title={isSidebarMinimized ? "Expand Sidebar" : "Minimize Sidebar"}
          aria-label={isSidebarMinimized ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!isSidebarMinimized}
          aria-controls="app-sidebar"
        >
          <ChevronLeft size={24} className={cn("erp-sidebar-chevron", isSidebarMinimized && "is-collapsed")} />
        </button>

        {/* Logo Section */}
        <div className="erp-sidebar-brand mb-6 flex items-center justify-between gap-3 shrink-0">
          <Link to="/" onClick={() => setIsMobileMenuOpen(false)} aria-label={`${hospital.name} dashboard`} className="erp-sidebar-logo block min-w-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <img
              src="/icons/acme-sidebar.webp"
              alt=""
              width={768}
              height={277}
              className="erp-sidebar-logo-full"
            />
            <img
              src="/icons/acme-sidebar-symbol.webp"
              alt=""
              width={113}
              height={160}
              className="erp-sidebar-logo-symbol"
            />
          </Link>
          {isMobileMenuOpen && (
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden shrink-0"
              onClick={() => setIsMobileMenuOpen(false)}
              title="Close Menu"
              data-mobile-close
              aria-label="Close navigation"
            >
              <X size={18} />
            </Button>
          )}
        </div>

        {/* Navigation */}
        <nav
          onClick={(event) => {
            if ((event.target as Element).closest("a")) setIsMobileMenuOpen(false);
          }}
          className="erp-sidebar-nav flex-1 min-h-0"
        >

          {/* Expanded Sidebar Navigation */}
          <div className="erp-sidebar-nav-expanded custom-scrollbar space-y-1.5 pr-1 pb-2" inert={isSidebarCollapsed || undefined} aria-hidden={isSidebarCollapsed}>
            {/* Home / Dashboard */}
            {!isExternalDoctor && (
              <Link
                to="/"
                className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
                activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
              >
                <Home size={18} />
                {/* {canViewDashboard ? "Dashboard" : "Home"} */}
                Home
              </Link>
            )}

            {/* Collapsible Dashboard group */}
            {!isExternalDoctor && canViewDashboard && (
              <div className="flex flex-col">
                <button
                  type="button"
                  onClick={() => setDashboardOpen(!dashboardOpen)}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <LayoutDashboard size={18} />
                    <span>Dashboard</span>
                  </div>
                  {dashboardOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </button>
                {dashboardOpen && (
                  <div className="mt-1 ml-4 pl-4 border-l border-border flex flex-col gap-1">
                    <Link
                      to={"/dashboard/inventory" as any}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Pharmacy Stock
                    </Link>
                  </div>
                )}
              </div>
            )}

            {/* Communication */}
            {!isExternalDoctor && (
              <Link
                to="/communication"
                className="flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
                activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
              >
                <div className="flex items-center gap-3">
                  <MessageSquare size={18} />
                  <span>Communication</span>
                </div>
                {totalChatUnread > 0 && (
                  <span className="h-5 min-w-5 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow-xs">
                    {totalChatUnread > 99 ? "99+" : totalChatUnread}
                  </span>
                )}
              </Link>
            )}

            {/* Front Office */}
            {canViewFrontOffice && (
              <div className="flex flex-col">
                <button
                  type="button"
                  onClick={() => setFrontOfficeOpen((open) => !open)}
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground cursor-pointer"
                >
                  <span className="flex items-center gap-3"><Building2 size={18} />Front Office</span>
                  {frontOfficeOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </button>
                {frontOfficeOpen && (
                  <div className="mt-1 ml-4 flex flex-col gap-1 border-l border-border pl-4">
                    <Link to={"/front-office" as any} className="rounded-md px-3 py-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground" activeProps={{ className: "bg-muted font-semibold text-foreground" }}>
                      Saved Handovers
                    </Link>
                    <Link to={"/front-office/new" as any} className="rounded-md px-3 py-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground" activeProps={{ className: "bg-muted font-semibold text-foreground" }}>
                      New Handover
                    </Link>
                    <Link to={"/front-office/razorpay-reconciliation" as any} className="flex items-center gap-2 rounded-md px-3 py-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground" activeProps={{ className: "bg-muted font-semibold text-foreground" }}>
                      <CreditCard size={14} />Razorpay Reconciliation
                    </Link>
                    <Link to="/front-office/patients" className="flex items-center gap-2 rounded-md px-3 py-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground" activeProps={{ className: "bg-muted font-semibold text-foreground" }}>
                      <Users size={14} />Patient Directory
                    </Link>
                  </div>
                )}
              </div>
            )}

            {/* Collapsible Nursing College group */}
            {canViewCollege && (
              <div className="flex flex-col">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setCollegeOpen(!collegeOpen);
                  }}
                  className="flex items-center justify-between w-full rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground cursor-pointer outline-none"
                >
                  <div className="flex items-center gap-3">
                    <GraduationCap size={18} />
                    <span>Nursing College</span>
                  </div>
                  {collegeOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </button>

                {collegeOpen && (
                  <div className="mt-1 ml-4 pl-4 border-l border-border flex flex-col gap-1">
                    <Link
                      to={"/college" as any}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Nursing College Dashboard
                    </Link>
                    <Link
                      to={"/college/admissions" as any}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Admissions Pipeline
                    </Link>
                    <Link
                      to={"/college/students" as any}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Student Master List
                    </Link>
                    <Link
                      to="/id-cards"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Student ID Cards
                    </Link>
                    <Link
                      to={"/college/fees" as any}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Fee Ledger & Collection
                    </Link>
                    <Link
                      to={"/college/general-receipts" as any}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      General Receipts
                    </Link>
                    <Link
                      to={"/college/expenses" as any}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Expense Vouchers
                    </Link>
                    <Link
                      to={"/college/fee-dues" as any}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Fee Due Tracking
                    </Link>
                    <Link
                      to={"/college/attendance" as any}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Attendance Marking
                    </Link>

                    {/* Collapsible Reports subgroup */}
                    <div className="flex flex-col mt-1">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setCollegeReportsOpen(!collegeReportsOpen);
                        }}
                        className="flex items-center justify-between w-full rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors outline-none cursor-pointer"
                      >
                        <span className="flex items-center gap-1.5">
                          <FileBarChart size={13} className="text-teal-600 dark:text-teal-400" />
                          <span>Reports</span>
                        </span>
                        {collegeReportsOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      </button>
                      {collegeReportsOpen && (
                        <div className="mt-0.5 ml-3 pl-3 border-l border-border flex flex-col gap-1">
                          <Link
                            to={"/college/reports/daily-income-expenses" as any}
                            className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                            activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                          >
                            Daily Income & Expenses
                          </Link>
                          <Link
                            to={"/college/reports/due-student-wise" as any}
                            className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                            activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                          >
                            Due Report Student wise
                          </Link>
                          <Link
                            to={"/college/reports/due-monthly-wise" as any}
                            className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                            activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                          >
                            Due Report (Periodic)
                          </Link>
                        </div>
                      )}
                    </div>

                    {/* Collapsible College Masters subgroup */}
                    <div className="flex flex-col mt-1">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setCollegeMastersOpen(!collegeMastersOpen);
                        }}
                        className="flex items-center justify-between w-full rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors outline-none cursor-pointer"
                      >
                        <span className="flex items-center gap-1.5">
                          <Layers size={13} className="text-teal-600 dark:text-teal-400" />
                          <span>Masters</span>
                        </span>
                        {collegeMastersOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      </button>
                      {collegeMastersOpen && (
                        <div className="mt-0.5 ml-3 pl-3 border-l border-border flex flex-col gap-1">
                          <Link
                            to={"/college/courses" as any}
                            className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                            activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                          >
                            Courses & Batches
                          </Link>
                          <Link
                            to={"/college/academic-schedules" as any}
                            className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                            activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                          >
                            Academic Schedules
                          </Link>
                          <Link
                            to={"/college/subjects" as any}
                            className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                            activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                          >
                            Subject Master
                          </Link>
                          <Link
                            to={"/college/fee-structures" as any}
                            className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                            activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                          >
                            Fee Structures Master
                          </Link>
                          <Link
                            to={"/college/referrers" as any}
                            className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                            activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                          >
                            Referral Partners
                          </Link>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {canViewAssessments && <div className="flex flex-col">
              <button type="button" aria-expanded={assessmentsOpen} aria-controls="assessments-sidebar-links"
                onClick={event => { event.stopPropagation(); setAssessmentsOpen(!assessmentsOpen); }}
                className="flex items-center justify-between w-full rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground cursor-pointer">
                <span className="flex items-center gap-3"><Award size={18} />Assessments</span>
                {assessmentsOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </button>
              {assessmentsOpen && <div id="assessments-sidebar-links" className="mt-1 ml-4 pl-4 border-l border-border flex flex-col gap-1">
                <Link to="/assessments" activeOptions={{ exact: true }} className="rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground" activeProps={{ className: "text-primary bg-muted" }}>Assessments Home</Link>
                <Link to="/assessments/online-cbt" className="rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground" activeProps={{ className: "text-primary bg-muted" }}>Online CBT</Link>
                <Link to="/assessments/cbt-results" className="rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground" activeProps={{ className: "text-primary bg-muted" }}>CBT Results</Link>
                {(isAdmin || isHr) && <>
                  <Link to="/assessments/skill-assessments" className="rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground" activeProps={{ className: "text-primary bg-muted" }}>Skill Assessments</Link>
                  <Link to="/assessments/question-bank" className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground" activeProps={{ className: "text-primary bg-muted" }}><FileQuestion size={14} />Question Bank</Link>
                  <Link to="/assessments/settings" className="rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground" activeProps={{ className: "text-primary bg-muted" }}>Settings</Link>
                </>}
              </div>}
            </div>}

            {canViewDoctorCbt && <div className="flex flex-col">
              <button type="button" aria-expanded={doctorCbtOpen} aria-controls="doctor-cbt-sidebar-links"
                onClick={event => { event.stopPropagation(); setDoctorCbtOpen(!doctorCbtOpen); }}
                className="flex items-center justify-between w-full rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground cursor-pointer">
                <span className="flex items-center gap-3"><Stethoscope size={18} />Doctor CBT</span>
                {doctorCbtOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </button>
              {doctorCbtOpen && <div id="doctor-cbt-sidebar-links" className="mt-1 ml-4 pl-4 border-l border-border flex flex-col gap-1">
                <Link to="/doctor-cbt" activeOptions={{ exact: true }} className="rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground" activeProps={{ className: "text-primary bg-muted" }}>Dashboard</Link>
                <Link to="/doctor-cbt/cbt" className="rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground" activeProps={{ className: "text-primary bg-muted" }}>CBT Examination</Link>
                <Link to="/doctor-cbt/programs" className="rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground" activeProps={{ className: "text-primary bg-muted" }}>Programs & Topics</Link>
                {canManageDoctorCbt && <>
                  <Link to="/doctor-cbt/candidates" className="rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground" activeProps={{ className: "text-primary bg-muted" }}>Candidates</Link>
                  <Link to="/doctor-cbt/settings" className="rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground" activeProps={{ className: "text-primary bg-muted" }}>Settings</Link>
                </>}
              </div>}
            </div>}

            {canViewSops && (
              <Link
                to="/sops"
                className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground cursor-pointer"
                activeProps={{ className: "bg-muted text-primary font-semibold" }}
              >
                <BookOpen size={18} />
                <span>SOP's & Policies</span>
              </Link>
            )}

            {/* Collapsible HR group */}
            {!isExternalDoctor && (canViewHr || canViewCollege || canViewRosterAndLeaves) && (
              <div className="flex flex-col">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setHrOpen(!hrOpen);
                  }}
                  className="flex items-center justify-between w-full rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground cursor-pointer outline-none"
                >
                  <div className="flex items-center gap-3">
                    <Users size={18} />
                    <span>HR Management</span>
                  </div>
                  {hrOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </button>

                {hrOpen && (
                  <div className="mt-1 ml-4 pl-4 border-l border-border flex flex-col gap-1">
                    {(canViewHr || canViewCollege) && (
                      <Link
                        to="/hr/staff-list"
                        className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                        activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                      >
                        Staff & Faculty Directory
                      </Link>
                    )}
                    {(canViewHr || canViewCollege || isAdmin) && (
                      <Link
                        to="/id-cards"
                        className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                        activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                      >
                        Staff ID Cards
                      </Link>
                    )}
                    <Link
                      to="/hr/roster"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Shift Roster
                    </Link>
                    <Link
                      to="/hr/leaves"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Leave Management
                    </Link>
                    <Link
                      to="/hr/off-day-requests"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Off-Day Requests
                    </Link>
                    <Link
                      to="/hr/attendance"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Attendance
                    </Link>
                    <Link
                      to="/hr/payroll"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Payroll
                    </Link>
                    {canViewAcr && (
                      <Link
                        to="/acr"
                        className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                        activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                      >
                        ACR Appraisals
                      </Link>
                    )}
                    {(session.data?.user?.role === "admin" || session.data?.user?.role === "hr") && (
                      <Link to="/hr/payroll-deductions" className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors" activeProps={{ className: "text-primary bg-muted" }}>Payroll Deductions</Link>
                    )}
                    {(session.data?.user?.role === "admin" || session.data?.user?.role === "hr") && (
                      <Link
                        to="/admin/users"
                        className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                        activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                      >
                        User Management
                      </Link>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* <div className="flex flex-col">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setClinicalOpen(!clinicalOpen);
                  }}
                  className="flex items-center justify-between w-full rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground cursor-pointer outline-none"
                >
                  <div className="flex items-center gap-3">
                    <Syringe size={18} />
                    <span>Clinical</span>
                  </div>
                  {clinicalOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </button>
                {clinicalOpen && (
                  <div className="mt-1 ml-4 pl-4 border-l border-border flex flex-col gap-1">
                    <Link
                      to="/clinical/immunization"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Immunization History
                    </Link>
                  </div>
                )}
              </div> */}

            {/* Collapsible Accounts group */}
            {isAccountsVisible && (
              <div className="flex flex-col">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setAccountsOpen(!accountsOpen);
                  }}
                  className="flex items-center justify-between w-full rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground cursor-pointer outline-none"
                >
                  <div className="flex items-center gap-3">
                    <Landmark size={18} />
                    <span>Accounts</span>
                  </div>
                  {accountsOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </button>
                {accountsOpen && (
                  <div className="mt-1 ml-4 pl-4 border-l border-border flex flex-col gap-1">
                    {/* <Link
                        to="/accounts/consultant-charges"
                        className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                        activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                      >
                        Consultant Charges
                      </Link> */}
                    {!isManagementApprover && (
                      <Link
                        to="/accounts/service-charges"
                        className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                        activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                      >
                        Service Charges
                      </Link>
                    )}
                    <Link
                      to="/accounts/reports"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Daily Closing Reports
                    </Link>
                    <Link
                      to="/accounts/monthly-report"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Monthly Report
                    </Link>
                    <Link
                      to="/accounts/bank-expenses"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Bank Expenses
                    </Link>
                    <Link
                      to="/accounts/bank-accounts"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Bank Accounts
                    </Link>
                    <Link
                      to="/purchases/vendors"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Suppliers & Vendors
                    </Link>
                  </div>
                )}
              </div>
            )}

            {/* Collapsible Capital Finances group */}
            {isAccountsVisible && (
              <div className="flex flex-col">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setCapitalOpen(!capitalOpen);
                  }}
                  className="flex items-center justify-between w-full rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground cursor-pointer outline-none"
                >
                  <div className="flex items-center gap-3">
                    <Coins size={18} />
                    <span>Capital Finances</span>
                  </div>
                  {capitalOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </button>
                {capitalOpen && (
                  <div className="mt-1 ml-4 pl-4 border-l border-border flex flex-col gap-1">
                    <Link
                      to="/capital"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Treasury Dashboard
                    </Link>
                    <Link
                      to="/capital/facilities"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Liabilities & Advances
                    </Link>
                    <Link
                      to="/capital/facility"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Facility 360° Profile
                    </Link>
                    <Link
                      to="/capital/daily-collections"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Daily Collection Hub
                    </Link>
                    <Link
                      to="/capital/repayments"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Repayment Ledger
                    </Link>
                    <Link
                      to="/capital/cash-flow"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Cash Flow & Infusions
                    </Link>
                  </div>
                )}
              </div>
            )}

            {/* Collapsible Purchases group */}
            {canViewPurchases && (
              <div className="flex flex-col">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setPurchasesOpen(!purchasesOpen);
                  }}
                  className="flex items-center justify-between w-full rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground cursor-pointer outline-none"
                >
                  <div className="flex items-center gap-3">
                    <ShoppingCart size={18} />
                    <span>Purchases</span>
                  </div>
                  {purchasesOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </button>
                {purchasesOpen && (
                  <div className="mt-1 ml-4 pl-4 border-l border-border flex flex-col gap-1">
                    <Link
                      to="/purchases/purchase-orders"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Purchase Orders
                    </Link>
                    <Link
                      to="/purchases/grns"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Goods Receipt Notes
                    </Link>
                    <Link
                      to="/purchases/bills"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Bills & Invoices
                    </Link>

                    {/* Collapsible Purchases Masters subgroup */}
                    <div className="flex flex-col">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setPurchasesMastersOpen(!purchasesMastersOpen);
                        }}
                        className="flex items-center justify-between w-full rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors outline-none cursor-pointer"
                      >
                        <span>Masters</span>
                        {purchasesMastersOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      </button>
                      {purchasesMastersOpen && (
                        <div className="mt-0.5 ml-3 pl-3 border-l border-border flex flex-col gap-1">
                          <Link
                            to="/purchases/vendors"
                            className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                            activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                          >
                            Suppliers & Vendors
                          </Link>
                          <Link
                            to="/purchases/items"
                            className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                            activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                          >
                            Items
                          </Link>
                          <Link
                            to="/purchases/item-types"
                            className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                            activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                          >
                            Item Types
                          </Link>
                          <Link
                            to="/purchases/unit-types"
                            className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                            activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                          >
                            Unit Types
                          </Link>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Collapsible Inventory group */}
            {canViewInventory && (
              <div className="flex flex-col">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setInventoryOpen(!inventoryOpen);
                  }}
                  className="flex items-center justify-between w-full rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground cursor-pointer outline-none"
                >
                  <div className="flex items-center gap-3">
                    <Package size={18} />
                    <span>Inventory & Store</span>
                  </div>
                  {inventoryOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </button>

                {inventoryOpen && (
                  <div className="mt-1 ml-4 pl-4 border-l border-border flex flex-col gap-1">
                    <Link
                      to={"/inventory/stores" as any}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Stores Master
                    </Link>
                    <Link
                      to={"/inventory/stock" as any}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Live Stock Inquiry
                    </Link>
                    <Link
                      to={"/dashboard/inventory" as any}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Pharmacy Stock Dashboard
                    </Link>
                    <Link
                      to={"/inventory/ledger" as any}

                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Stock Ledger
                    </Link>
                    <Link
                      to={"/inventory/purchase-invoices" as any}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Purchase Invoices
                    </Link>
                    <Link
                      to={"/inventory/requisitions" as any}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Store Indents
                    </Link>
                    <Link
                      to={"/inventory/transfers" as any}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Stock Transfers
                    </Link>
                    <Link
                      to={"/inventory/pos" as any}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      POS Billing Terminal
                    </Link>
                    <Link
                      to={"/inventory/invoices" as any}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Sales Invoices
                    </Link>
                    <Link
                      to={"/inventory/adjustments" as any}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Stock Adjustments
                    </Link>
                    <Link
                      to={"/inventory/consumptions" as any}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Consumptions
                    </Link>
                    <Link
                      to={"/inventory/consumption-returns" as any}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Consumption Returns
                    </Link>
                    <Link
                      to={"/inventory/reports" as any}
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Inventory Reports
                    </Link>
                  </div>
                )}
              </div>
            )}

            {/* Collapsible Masters group */}
            {(session.data?.user.role === "admin" || session.data?.user.role === "hr") && (
              <div className="flex flex-col">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setMastersOpen(!mastersOpen);
                  }}
                  className="flex items-center justify-between w-full rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground cursor-pointer outline-none"
                >
                  <div className="flex items-center gap-3">
                    <Settings size={18} />
                    <span>Masters</span>
                  </div>
                  {mastersOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </button>

                {mastersOpen && (
                  <div className="mt-1 ml-4 pl-4 border-l border-border flex flex-col gap-1">
                    <Link
                      to="/masters/roles"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Roles
                    </Link>
                    <Link
                      to="/masters/leave-types"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Leave Types
                    </Link>
                    <Link
                      to="/masters/departments"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Departments
                    </Link>
                    <Link
                      to="/masters/academic"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Academic Depts &amp; Designations
                    </Link>
                    <Link
                      to="/masters/shifts"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Shifts
                    </Link>
                    <Link
                      to="/masters/salary-templates"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Salary Templates
                    </Link>
                    <Link
                      to="/masters/banks"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Banks
                    </Link>
                    {session.data?.user.role === "admin" && (
                      <Link
                        to="/masters/nursing-supers"
                        className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                        activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                      >
                        Nursing Supers
                      </Link>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Collapsible Admin Console group */}
            {session.data?.user.role === "admin" && (
              <div className="flex flex-col">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setAdminOpen(!adminOpen);
                  }}
                  className="flex items-center justify-between w-full rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground cursor-pointer outline-none"
                >
                  <div className="flex items-center gap-3">
                    <ShieldCheck size={18} />
                    <span>Admin Console</span>
                  </div>
                  {adminOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                </button>

                {adminOpen && (
                  <div className="mt-1 ml-4 pl-4 border-l border-border flex flex-col gap-1">
                    <Link
                      to="/admin/users"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      User Management
                    </Link>
                    <Link
                      to="/admin/active-users"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Active Users
                    </Link>
                    <Link
                      to="/masters/management-approvers"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Management Approvers
                    </Link>
                    <Link
                      to="/admin/hospital"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Hospital Profile
                    </Link>
                    <Link
                      to="/admin/payroll"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Payroll statutory
                    </Link>
                    <Link
                      to="/admin/localization"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Localization
                    </Link>
                    <Link
                      to="/admin/patients"
                      className="flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                      activeProps={{ className: "text-[hsl(174_88%_26%)] dark:text-teal-400 font-bold bg-muted" }}
                    >
                      Patient Directory
                    </Link>
                  </div>
                )}
              </div>
            )}

            <Link
              to="/settings"
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
              activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
            >
              <Settings size={18} />
              Settings
            </Link>
          </div>
          {/* Minimized Sidebar Navigation (Icons only) */}
          <div className="erp-sidebar-nav-collapsed custom-scrollbar flex flex-col items-center space-y-3 pb-2" inert={!isSidebarCollapsed || undefined} aria-hidden={!isSidebarCollapsed}>
            {!isExternalDoctor && (
              <Link
                to="/"
                className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                title="Home"
              >
                <Home size={20} />
              </Link>
            )}

            {!isExternalDoctor && canViewDashboard && (
              <Link
                to={"/dashboard/inventory" as any}
                className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                title="Pharmacy Stock Dashboard"
              >
                <LayoutDashboard size={20} />
              </Link>
            )}

            {!isExternalDoctor && (
              <Link
                to="/communication"
                className="relative flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                title="Communication"
              >
                <MessageSquare size={20} />
                {totalChatUnread > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 min-w-4 px-0.5 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center shadow-xs">
                    {totalChatUnread > 99 ? "99+" : totalChatUnread}
                  </span>
                )}
              </Link>
            )}

            {canViewCollege && (
              <Link
                to={"/college" as any}
                className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                title="Nursing College"
              >
                <GraduationCap size={20} />
              </Link>
            )}

            {canViewFrontOffice && (
              <Link
                to={"/front-office" as any}
                className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                title="Front Office"
              >
                <Building2 size={20} />
              </Link>
            )}

            {(canViewHr || canViewCollege || isAdmin) && (
              <Link
                to="/id-cards"
                className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                title="ID Card Studio"
              >
                <CreditCard size={20} />
              </Link>
            )}

            {!isExternalDoctor && <div className="w-8 h-px bg-border my-2" />}

            {!isExternalDoctor && (canViewHr || canViewCollege || canViewRosterAndLeaves) && (
              <>
                {(canViewHr || canViewCollege) && (
                  <Link
                    to="/hr/staff-list"
                    className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                    activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                    title="Staff & Faculty Directory"
                  >
                    <Users size={20} />
                  </Link>
                )}

                <Link
                  to="/hr/roster"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Shift Roster"
                >
                  <CalendarDays size={20} />
                </Link>

                <Link
                  to="/hr/leaves"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Leave Management"
                >
                  <CalendarClock size={20} />
                </Link>

                <Link
                  to="/hr/off-day-requests"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Off-Day Requests"
                >
                  <CalendarOff size={20} />
                </Link>

                <Link
                  to="/hr/payroll"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Payroll"
                >
                  <Receipt size={20} />
                </Link>

                {canViewHr && (session.data?.user?.role === "admin" || session.data?.user?.role === "hr") && <Link to="/hr/payroll-deductions" title="Payroll Deductions" className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors" activeProps={{ className: "bg-primary text-primary-foreground" }}><Receipt size={20} /></Link>}
              </>
            )}

            {canViewAssessments && <Link
              to="/assessments"
              className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
              title="Assessments"
            ><Award size={20} /></Link>}

            {canViewAcr && <Link
              to="/acr"
              className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
              title="ACR Appraisals"
            ><ShieldCheck size={20} /></Link>}

            {canViewDoctorCbt && <Link
              to="/doctor-cbt"
              className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
              title="Doctor CBT"
            ><Stethoscope size={20} /></Link>}

            {canViewSops && <Link
              to="/sops"
              className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
              title="SOP's & Policies"
            ><BookOpen size={20} /></Link>}

            {!isExternalDoctor && (
              <Link
                to="/clinical/immunization"
                className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                title="Immunization History"
              >
                <Syringe size={20} />
              </Link>
            )}

            {!isExternalDoctor && isAccountsVisible && <div className="w-8 h-px bg-border my-2" />}


            {isAccountsVisible && (
              <>
                {/* <Link
                    to="/accounts/consultant-charges"
                    className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                    activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                    title="Consultant Charges"
                  >
                    <Landmark size={20} />
                  </Link> */}

                {!isManagementApprover && (
                  <Link
                    to="/accounts/service-charges"
                    className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                    activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                    title="Service Charges"
                  >
                    <Coins size={20} />
                  </Link>
                )}

                <Link
                  to="/accounts/reports"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Daily Closing Reports"
                >
                  <CalendarClock size={20} />
                </Link>

                <Link
                  to="/accounts/monthly-report"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Monthly Report"
                >
                  <FileBarChart size={20} />
                </Link>

                <div className="w-8 h-px bg-border my-2" />

                <Link
                  to="/capital"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Treasury Dashboard"
                >
                  <Coins size={20} />
                </Link>

                <Link
                  to="/capital/facilities"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Liabilities & Advances"
                >
                  <Landmark size={20} />
                </Link>

                <Link
                  to="/capital/facility"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Facility 360° Profile"
                >
                  <Layers size={20} />
                </Link>
              </>
            )}

            {canViewPurchases && (
              <>
                <div className="w-8 h-px bg-border my-2" />

                <Link
                  to="/purchases/purchase-orders"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Purchase Orders"
                >
                  <ShoppingCart size={20} />
                </Link>

                <Link
                  to="/purchases/vendors"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Suppliers & Vendors"
                >
                  <ShoppingBag size={20} />
                </Link>

                <Link
                  to="/purchases/bills"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Bills & Invoices"
                >
                  <Receipt size={20} />
                </Link>

                <Link
                  to="/purchases/items"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Items Master"
                >
                  <Package size={20} />
                </Link>

                <Link
                  to="/purchases/item-types"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Item Types Master"
                >
                  <Layers size={20} />
                </Link>

                <Link
                  to="/purchases/unit-types"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Unit Types Master"
                >
                  <Scale size={20} />
                </Link>
              </>
            )}

            {session.data?.user.role === "admin" && (
              <>
                <div className="w-8 h-px bg-border my-2" />

                <Link
                  to="/masters/roles"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Roles Master"
                >
                  <ShieldCheck size={20} />
                </Link>

                <Link
                  to="/masters/leave-types"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Leave Types Master"
                >
                  <CalendarClock size={20} />
                </Link>

                <Link
                  to="/masters/departments"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Departments Master"
                >
                  <Landmark size={20} />
                </Link>

                <Link
                  to="/masters/academic"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Academic Depts & Designations Master"
                >
                  <GraduationCap size={20} />
                </Link>

                <Link
                  to="/masters/shifts"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Shifts Master"
                >
                  <Clock size={20} />
                </Link>

                <Link
                  to="/masters/salary-templates"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Salary Templates Master"
                >
                  <Coins size={20} />
                </Link>

                <Link
                  to="/masters/banks"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Banks Master"
                >
                  <Landmark size={20} />
                </Link>

                <div className="w-8 h-px bg-border my-2" />

                <Link
                  to="/admin/users"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="User Management"
                >
                  <ShieldCheck size={20} />
                </Link>

                <Link
                  to="/admin/active-users"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Active Users"
                >
                  <Activity size={20} />
                </Link>

                <Link
                  to="/admin/hospital"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Hospital Profile"
                >
                  <Building size={20} />
                </Link>

                <Link
                  to="/admin/payroll"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Payroll statutory defaults"
                >
                  <Percent size={20} />
                </Link>

                <Link
                  to="/admin/localization"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Localization"
                >
                  <Coins size={20} />
                </Link>

                <Link
                  to="/admin/patients"
                  className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                  activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
                  title="Patient Directory"
                >
                  <Users size={20} />
                </Link>
              </>
            )}

            <Link
              to="/settings"
              className="flex size-10 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              activeProps={{ className: "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground" }}
              title="Settings"
            >
              <Settings size={20} />
            </Link>
          </div>
        </nav>


      </aside>

      <main className={cn("erp-sidebar-content", isSidebarMinimized ? "lg:pl-16" : "lg:pl-72")} inert={!isDesktop && isMobileMenuOpen || undefined}>
        <header className={cn("relative border-b bg-background/80 px-3 py-2 sm:px-4 sm:py-2.5 backdrop-blur md:px-8", (notificationsOpen || mobileAccountOpen) && "z-[100000]")}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 md:mr-auto">
              <Button
                variant="outline"
                size="icon"
                className="lg:hidden shrink-0 size-8 sm:size-9"
                onClick={() => setIsMobileMenuOpen(true)}
                title="Open Navigation"
                ref={mobileMenuButtonRef}
                aria-label="Open navigation"
                aria-expanded={isMobileMenuOpen}
                aria-controls="app-sidebar"
              >
                <Menu size={18} />
              </Button>
              <Link
                to="/"
                className="lg:hidden flex items-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                aria-label={`${hospital.name} dashboard`}
              >
                <img
                  src="/icons/acme-sidebar.webp"
                  alt={hospital.name}
                  width={768}
                  height={277}
                  className="h-6 sm:h-7 w-auto max-w-22.5 sm:max-w-30 object-contain"
                />
              </Link>
              <div className="hidden md:flex items-center">
                <nav className="flex flex-wrap items-center gap-1 text-xs font-medium text-muted-foreground md:gap-1.5 md:text-sm" aria-label="Breadcrumb">
                  {getBreadcrumbs(location.pathname).map((item, idx, arr) => (
                    <React.Fragment key={item.label}>
                      {idx > 0 && <ChevronRight className="size-3 shrink-0 text-muted-foreground/45 md:size-3.5" aria-hidden="true" />}
                      {idx === arr.length - 1 ? (
                        <span className="text-foreground font-semibold">{item.label}</span>
                      ) : (
                        <Link
                          to={item.to}
                          className="hover:text-foreground transition-colors"
                        >
                          {item.label}
                        </Link>
                      )}
                    </React.Fragment>
                  ))}
                </nav>
              </div>
            </div>

            <div className="flex items-center justify-end gap-1.5 sm:gap-2 shrink-0">
              {/* PWA Install Button: Shown on desktop/tablet header; on mobile inside account dropdown */}
              <PwaInstallButton className="hidden md:inline-flex" />

              {/* Desktop PIN for non-external doctors (Desktop header; on mobile inside account dropdown) */}
              {!isExternalDoctor && (
                <Button
                  variant="outline"
                  size="sm"
                  className="hidden md:inline-flex gap-1.5 text-xs font-medium border-primary/30 text-primary hover:bg-primary/10 h-8"
                  title="Generate 6-digit PIN for Desktop Login"
                  onClick={() => setIsDesktopPinOpen(true)}
                >
                  <MonitorSmartphone size={15} />
                  <span>Desktop PIN</span>
                </Button>
              )}

              {/* Mobile Combined Dropdown: Notifications + User Pill + Logout */}
              <div className="relative md:hidden" ref={mobileDropdownRef}>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="relative h-8 gap-1.5 px-2.5 text-[11px] font-medium"
                  onClick={() => setMobileAccountOpen((prev) => !prev)}
                  aria-label="Account and notifications"
                  aria-expanded={mobileAccountOpen}
                >
                  <ShieldCheck size={14} className="shrink-0 text-muted-foreground" />
                  <span className="w-full truncate font-semibold text-xs">
                    {displayName || "Account"}
                  </span>
                  <ChevronDown
                    size={13}
                    className={cn("shrink-0 text-muted-foreground transition-transform", mobileAccountOpen && "rotate-180")}
                  />
                  {!isExternalDoctor && unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white ring-2 ring-background">
                      {unreadCount}
                    </span>
                  )}
                </Button>

                {mobileAccountOpen && (
                  <div className="absolute right-0 mt-2 z-100001 w-[calc(100vw-1rem)] max-w-md rounded-xl border bg-popover shadow-xl text-popover-foreground overflow-hidden animate-page-transition">
                    {/* User Identity Summary */}
                    <div className="flex items-center gap-2.5 border-b bg-muted/40 px-3.5 py-2.5">
                      <ShieldCheck size={16} className="shrink-0 text-primary" />
                      <div className="flex flex-col leading-tight min-w-0 flex-1">
                        {displayName && (
                          <span className="text-xs font-semibold truncate text-foreground">
                            {displayName}
                          </span>
                        )}
                        <span className="text-[11px] text-muted-foreground truncate">
                          {session.data?.user.role === "admin"
                            ? "Admin"
                            : isExternalDoctor
                              ? "Candidate Doctor"
                              : currentStaff?.departmentName || session.data?.user.role || "Staff"}
                          {session.data?.user.email ? ` • ${session.data.user.email}` : ""}
                        </span>
                      </div>
                    </div>

                    {/* Notifications Section */}
                    {!isExternalDoctor && (
                      <div>
                        {renderNotificationsHeader(true)}
                        {renderNotificationsBody(() => setMobileAccountOpen(false), "max-h-64", true)}
                      </div>
                    )}

                    {/* Desktop PIN, Install & Logout Actions */}
                    <div className="border-t p-2 bg-muted/20 space-y-1.5">
                      {!isExternalDoctor && (
                        <Button
                          type="button"
                          variant="outline"
                          className="w-full justify-start gap-2 h-8 text-[11px] font-semibold border-primary/30 text-primary hover:bg-primary/10 cursor-pointer"
                          onClick={() => {
                            setMobileAccountOpen(false);
                            setIsDesktopPinOpen(true);
                          }}
                        >
                          <span className="flex flex-row gap-1.5 items-center text-foreground">
                            <MonitorSmartphone size={14} />
                            PIN Login
                          </span>
                          <div className="text-xs italic text-gray-500">- PIN based login on desktop</div>
                        </Button>
                      )}
                      <PwaInstallButton
                        className="flex w-full justify-start gap-2 h-8 min-h-8 text-[11px] font-semibold"
                        onClick={() => setMobileAccountOpen(false)}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        className="w-full justify-start gap-2 h-8 text-[11px] font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                        onClick={() => {
                          setMobileAccountOpen(false);
                          void signOut();
                        }}
                      >
                        <LogOut size={14} />
                        <span>Sign out</span>
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* Desktop Notifications, User Pill & Logout */}
              {!isExternalDoctor && (
                <div className="relative hidden md:block" ref={dropdownRef}>
                  <Button
                    variant="outline"
                    size="icon"
                    className="relative cursor-pointer size-8 sm:size-9"
                    onClick={() => setNotificationsOpen(!notificationsOpen)}
                    title="Notifications"
                    aria-label="Notifications"
                  >
                    <Bell size={16} />
                    {unreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white ring-2 ring-background">
                        {unreadCount}
                      </span>
                    )}
                  </Button>

                  {notificationsOpen && (
                    <div className="absolute right-0 mt-2 z-100001 w-[calc(100vw-2rem)] max-w-sm md:w-96 md:max-w-none rounded-lg border bg-popover shadow-xl text-popover-foreground transition-all animate-page-transition">
                      {renderNotificationsHeader()}
                      {renderNotificationsBody(() => setNotificationsOpen(false), "max-h-[calc(100vh-14rem)] sm:max-h-87.5")}
                    </div>
                  )}
                </div>
              )}

              {/* User Identity Pill (Desktop) */}
              <div
                className="hidden md:flex items-center gap-2 sm:gap-2.5 rounded-lg border bg-muted/50 px-2.5 py-1 sm:px-3 sm:py-1.5 max-w-[160px] xs:max-w-[210px] sm:max-w-[280px] md:max-w-[360px] min-w-0"
                title={session.data?.user.email}
              >
                <ShieldCheck size={16} className="shrink-0 text-muted-foreground" />
                <div className="flex flex-col leading-tight min-w-0">
                  {displayName && (
                    <span className="text-xs sm:text-sm font-semibold truncate text-foreground">
                      {displayName}
                    </span>
                  )}
                  <span className="text-[10px] sm:text-xs text-muted-foreground truncate">
                    {session.data?.user.role === "admin"
                      ? "Admin"
                      : isExternalDoctor
                        ? "Candidate Doctor"
                        : currentStaff?.departmentName || session.data?.user.role || "Staff"}
                  </span>
                </div>
              </div>

              {/* Logout Button (Desktop) */}
              <Button
                variant="outline"
                size="icon"
                className="hidden md:inline-flex size-8 sm:size-9 text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 border-rose-200 dark:border-rose-900/40 shrink-0 cursor-pointer"
                title="Sign out"
                onClick={signOut}
                aria-label="Sign out"
              >
                <LogOut size={15} />
              </Button>
            </div>
          </div>
        </header>
        <section className="px-4 py-6 md:px-8 dark:bg-slate-950">
          <PageTransition>
            <Outlet />
          </PageTransition>
        </section>
      </main>

      <DesktopPinDialog
        open={isDesktopPinOpen}
        onOpenChange={setIsDesktopPinOpen}
      />
    </div>
  );
}
