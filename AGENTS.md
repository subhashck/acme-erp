# ACME ERP Codebase Architecture & Reference Map

This document serves as the persistent knowledge index and architecture guide for the ACME ERP project. Consult this reference map to immediately locate source files, schema definitions, API endpoints, permissions, core domain engines, and architectural conventions without requiring exploratory searches.

---

## 1. Project Tech Stack & Layout

- **Backend Runtime**: Node.js + [Hono](https://hono.dev/) (`server/index.ts`, `server/routes.ts`)
- **Database & ORM**: PostgreSQL + [Drizzle ORM](https://orm.drizzle.team/) (`server/db/schema.ts`, `server/db/schema-inventory.ts`, `server/db/client.ts`)
- **Authentication**: [Better-Auth](https://www.better-auth.com/) (`server/auth.ts`, `src/services/auth.ts`)
- **Frontend SPA**: React 19 + TypeScript + [Vite](https://vitejs.dev/) + [TanStack Router](https://tanstack.com/router) (`src/routes/`)
- **State & Data Fetching**: `@tanstack/react-query` (`useQuery`, `useMutation`), RPC client (`src/services/rpc.ts`)
- **Styling & UI**: TailwindCSS, Radix UI primitives, Lucide React icons, Sonner toast notifications
- **Testing**: Vitest (`tests/integration/`, `tests/unit/`, `tests/setup/global-setup.ts`)

---

## 2. Module Sitemaps & API Endpoints

### A. Nursing College Module (ACON)
- **Schema**: PostgreSQL dedicated schema `acon.*` (`server/db/schema-acon.ts`).
- **Access Policy**: Restricted strictly to `admin`, `accounts` role/department, and `ACON` department staff / Principal (`canViewCollege`).
- **Route Guard**: `<CollegeAccessGuard>` (`src/components/CollegeAccessGuard.tsx`) & backend middleware `requireCollegeAccess` (`server/routes/shared.ts`).
- **Frontend Routes** (`src/routes/_authenticated/college/`):
  - `index.tsx`: Dashboard with summary KPIs, fee trend charts, quota distribution.
  - `admissions.tsx`: Applicant pipeline, merit scoring, seat booking advance fee, conversion to student.
  - `students.tsx`: Student master directory with server-side pagination & multi-filter bar.
  - `student/$id.tsx`: Comprehensive student profile (tabs: Info, Documents, Ledger, Attendance).
  - `fees.tsx`: Fee ledger, fee collection dialog with receipt generation (PDF export via jsPDF).
  - `general-receipts.tsx`: Non-tuition miscellaneous receipts and collections.
  - `fee-dues.tsx`: Real-time fee due tracking, installment reminders, overdue lists.
  - `fee-structures.tsx`: Course & quota fee structures (One-time, Annual, Semester, Monthly frequencies).
  - `courses.tsx`: Course programs and batch master (with seat quotas, academic years).
  - `academic-schedules.tsx`: Academic session schedules, milestones, fee due dates.
  - `subjects.tsx`: Semester & course subject curriculum master.
  - `attendance.tsx`: Batch-wise daily attendance marking (theory / practical).
  - `referrers.tsx`: Referrer directory, referral commission tracking, payment vouchers & allocations.
  - `reports/`: College audit, fee realization, and admission reports.
  - **College HR Subsystem** (`college/hr/`):
    - `faculty.tsx`: College faculty & staff master directory with INC/RN credentials and KPIs.
    - `add-faculty.tsx`: Dedicated faculty onboarding form (INC credentials, academic rank, dual hospital link, academic allowances).
    - `faculty.$id.tsx`: 360° Faculty Profile (Overview & Statutory, Assigned Curriculum Subjects, Academic Roster, Leave Records, Compensation).
    - `roster.tsx`: Academic duty scheduler (Theory Lectures, Skill Labs, Hospital Clinical Ward Rotations, Exam Invigilation).
    - `leaves.tsx`: Academic leave management with multi-tier HOD and Principal approval actions.
    - `attendance.tsx`: Campus biometric muster & manual reconciliation.
    - `payroll.tsx`: Independent monthly college payroll processing, approval stages (Draft -> Principal Approved -> Management Approved), and printable payslips.
- **Backend Route Files**:
  - `server/routes/nursing.ts`: Academic, student, admissions, fees, and curricular endpoints (`/api/nursing/*`).
  - `server/routes/college-hr.ts`: Faculty, academic roster, faculty leaves, campus attendance, and college payroll endpoints (`/api/college/hr/*`).
- **Key Tables** (`acon.*` with backward-compatible views in `public.*`):
  - Academic & Students: `courses`, `batches`, `applicants`, `students`, `student_documents`, `fee_structures`, `fee_transactions`, `student_fee_frequencies`, `attendance_records`, `subjects`, `academic_schedules`, `referrers`, `referrer_payments`, `referrer_payment_allocations`, `audit_logs`.
  - College HR: `departments`, `staff`, `rosters`, `leave_requests`, `attendance`, `payslips`.
- **Setup & Migration**:
  - `server/db/setup-acon-db.ts`: DDL runner for `acon` schema and departments seeder.
  - `server/db/migrate-acon-phase2.ts`: Migration runner consolidating `nursing_*` tables into `acon.*` and migrating initial faculty records.

---

### B. Accounts & Daily Financial Closing
- **Access Policy**: Restricted to `admin`, `accounts` department, and `managementApprovers` (`canViewAccounts`).
- **Frontend Routes** (`src/routes/_authenticated/accounts/`):
  - `reports/index.tsx`: List of daily closing reports with status (Draft, Pending Approval, Approved).
  - `reports/$id.tsx`: Detailed daily closing view & PDF/Excel export (`src/lib/closing-export.ts`).
  - `monthly-report.tsx`: Monthly consolidated revenue, department breakdowns, expense audit.
  - `bank-expenses.tsx`: Direct bank-level expenditures ledger and vendor payments.
  - `bank-accounts.tsx`: Entity-tagged bank accounts master and balances.
  - `service-charges.tsx`: Hospital billing service catalog, pricing, and category mappings.
  - `consultant-charges.tsx`: Doctor/consultant OPD rates and revenue sharing.
- **Frontend Components**: `src/components/ReportForm.tsx` (closing form with live totals, denomination calculator, handover reconciliations).
- **Backend Route Files**: `server/routes/daily-closing.ts`, `server/routes/monthly-report.ts`, `server/routes/accounts.ts`, `server/routes/bank-expenses.ts`, `server/routes/bank-accounts.ts`.
- **Key Tables**: `dailyClosingReports`, `dailyServiceLines`, `dailyPharmacyIncome`, `dailyExpenditures`, `dailyStaffAdvances`, `dailyIpdAdmissions`, `dailyIpdDischarges`, `dailyAdditionalIncome`, `dailyDiscountsReturns`, `dailyPaymentChannels`, `reportCategoryExclusions`, `monthlyBankExpenses`, `bankAccounts`, `serviceCategories`, `serviceCatalog`, `expenseCategories`, `expenseCatalog`, `consultantRates`, `transactions`.

---

### C. HR & Payroll Management
- **Access Policy**: Restricted to `admin`, `hr` role, and management approvers (`canViewHr`).
- **Frontend Routes** (`src/routes/_authenticated/hr/`):
  - `staff-list.tsx`: Staff directory with search, multi-department filtering, and version details.
  - `view-staff.tsx`: Detailed employee 360° profile, salary history, KYC, nominees, certifications.
  - `add-staff.tsx`: Multi-tab staff onboarding form (statutory EPF/ESI, bank, initial salary).
  - `roster.tsx`: Clinical & departmental shift roster planner.
  - `leaves.tsx` & `review-leave.tsx`: Employee leave requests, quota tracking, leave approval workflow.
  - `payroll.tsx`: Monthly payroll processing, statutory deductions, TDS, security deposits, payslip generation.
  - `view-payslip.tsx`: Detailed payslip viewer and printable salary slip.
  - `attendance.tsx`: Daily attendance logs and biometric machine mapping.
  - `off-day-requests.tsx`: Shift swap, off-day requests, and weekly off-day rules.
  - Skill Assessments and Question Bank now belong to the standalone Assessments module (see section I). The old HR routes redirect there.
- **Backend Route Files**: `server/routes/staff.ts`, `server/routes/roster.ts`, `server/routes/leaves.ts`, `server/routes/attendance.ts`, `server/routes/payroll.ts`, `server/routes/off-days.ts`, `server/routes/skill-assessment.ts`.
- **Key Tables**: `staff`, `staffDepartments`, `departmentLeaders`, `staffSalaries`, `staffHrProfiles`, `staffSupervisors`, `shifts`, `rosters`, `staffOffDayRequests`, `staffWeeklyOffDays`, `leaveRequests`, `leaveTypes`, `payslips`, `securityDepositRefunds`, `attendance`, `biometricMappings`, `skill_assessment.competency_domains`, `skill_assessment.competency_criteria`, `skill_assessment.assessment_cycles`, `skill_assessment.staff_skill_assessments`, `skill_assessment.staff_skill_assessment_items`.

---

### D. Purchases & Procurement
- **Frontend Routes** (`src/routes/_authenticated/purchases/`):
  - `purchase-orders/`: PO list, create PO, view PO details (`index.tsx`, `new.tsx`, `$id.tsx`).
  - `grns/`: Goods Receipt Notes (GRN) against PO or direct delivery (`index.tsx`, `new.tsx`, `$id.tsx`).
  - `bills.tsx`: Vendor bills and payment tracking.
  - `items.tsx`: Items catalog with multi-unit pricing, tax categories, reorder levels.
  - `item-types.tsx`: Item categories master (Medicines, Consumables, Surgicals, etc.).
  - `unit-types.tsx`: Measurement unit definitions and conversion matrices.
  - `vendors.tsx`: Vendor / supplier master directory.
- **Backend Route File**: `server/routes/purchases.ts`.
- **Key Tables**: `vendors`, `purchaseOrders`, `poItems`, `grns`, `grnItems`, `poPayments`, `items`, `itemTypes`, `unitTypes`, `unitConversions`, `itemUnitPrices`.

---

### E. Store Inventory & Pharmacy Management
- **Schema**: PostgreSQL dedicated schema `inventory` (`server/db/schema-inventory.ts`).
- **Core Services**:
  - `server/services/stock-engine.ts`: Atomic stock movements (`recordStockMovement`), batch stock updates, ledger audit trail.
  - `server/services/sequence.ts`: Concurrency-safe sequential document numbering (`generateDocNumber`).
  - `server/services/closing-stock-sync.ts`: External push service ingestion engine (acme-front integration), on-demand 1-hour push API key generation and timing-safe verification, idempotency deduplication, store+date key uniqueness with automatic purging of prior entries upon push, snapshot staging, store/batch resolution, live variance analysis, and atomic reconciliation posting.
- **Frontend Routes** (`src/routes/_authenticated/inventory/`):
  - `stores.tsx`: Store locations master (Central, Retail Pharmacy, Wards, College, Lab) & staff assignments.
  - `stock.tsx`: Real-time batch-wise inventory stock view across stores.
  - `ledger.tsx`: Complete stock transaction audit ledger (`stockLedger`).

  - `pos.tsx`: Pharmacy Point-of-Sale billing with batch auto-select, barcoding, prescription link, discount & mixed payments.
  - `requisitions/`: Inter-store stock requests and approval workflow (`index.tsx`, `new.tsx`, `$id.tsx`).
  - `transfers/`: Stock issue, in-transit tracking, and store receipt confirmation (`index.tsx`, `new.tsx`, `$id.tsx`).
  - `adjustments/`: Physical audit reconciliations, gain/loss, expiry, damaged goods adjustments (`index.tsx`, `new.tsx`, `$id.tsx`).
  - `purchase-invoices/`: Direct vendor purchase invoice entry, GRN conversion, payment logging (`index.tsx`, `new.tsx`, `$id.tsx`).
  - `invoices/`: Sales invoice archive, customer returns, credit notes (`index.tsx`, `new.tsx`, `$id.tsx`).
  - `reports/`: Stock valuation, inventory expiry alerts, consumption reports.
- **Backend Route Files**: `server/routes/inventory.ts`, `server/routes/transfers.ts`, `server/routes/pos.ts`, `server/routes/closing-stock-sync.ts`.
- **Key Tables** (`inventory.*`): `stores`, `storeStaffAssignments`, `itemBatches`, `storeBatchStock`, `stockLedger`, `documentSequences`, `stockRequisitions`, `stockRequisitionItems`, `stockTransfers`, `stockTransferItems`, `stockAdjustments`, `stockAdjustmentItems`, `salesInvoices`, `salesInvoiceItems`, `salesReturns`, `salesReturnItems`, `purchaseInvoices`, `purchaseInvoiceItems`, `purchaseInvoicePayments`, `closingStockSyncSessions`, `closingStockChunks`, `closingStockSnapshotItems`.

---

### F. Clinical, Communication & Hospital Administration
- **Clinical Routes** (`src/routes/_authenticated/clinical/`):
  - `immunization.tsx`: Pediatric & adult immunization schedule, vaccine administration records, batch tracking.
- **Communication Routes**:
  - `src/routes/_authenticated/communication.tsx`: Internal messaging, department announcements, chat threads.
  - `src/routes/_authenticated/settings.tsx`: User profile, notification preferences, password updates.
- **Master Data Routes** (`src/routes/_authenticated/masters/` & `admin/`):
  - `admin/users.tsx`: User accounts, Better-Auth roles, bans, mandatory password change.
  - `admin/hospital.tsx`: Hospital settings, branding, header metadata.
  - `masters/departments.tsx`: Hospital departments (clinical / non-clinical, department heads).
  - `masters/designations.tsx`: Job roles and designations.
  - `masters/shifts.tsx`: Shift timings, codes, off-day flags.
  - `masters/banks.tsx`: Bank masters.
  - `masters/leave-types.tsx`: Leave policies and paid/unpaid quotas.
  - `masters/roles.tsx`: User role permissions.
  - `masters/salary-templates.tsx`: Standard salary compensation structures.
  - `masters/management-approvers.tsx`: Designated management approval officers.
  - `masters/nursing-supers.tsx`: Nursing superintendents master.
- **Backend Route Files**: `server/routes/immunization.ts`, `server/routes/messages.ts`, `server/routes/notifications.ts`, `server/routes/admin-users.ts`, `server/routes/masters.ts`, `server/routes/dashboard.ts`, `server/routes/public.ts`.
- **Key Tables**: `patients`, `appointments`, `encounters`, `medicines`, `prescriptions`, `prescriptionLines`, `immunizationSchedules`, `immunizationRecords`, `messages`, `notifications`, `user`, `session`, `account`, `verification`, `departments`, `designations`, `shifts`, `banks`, `leaveTypes`, `managementApprovers`, `nursingSupers`, `hospitalSettings`.

---

### G. Retired Laboratory Module

The standalone LIS module has been removed from application source and navigation. Existing lab data is retained; external Docterz laboratory billing, staff department metadata, assessments and inventory store types remain independent.

---

### H. Capital Finances & Multi-Source Debt Management
- **Schema**: PostgreSQL dedicated schema `capital` (`server/db/schema-capital.ts`).
- **Setup & Seeder**: `server/db/setup-capital-db.ts` (idempotent DDL and Google Spreadsheet data seeder).
- **Access Policy**: Restricted to `admin`, `accounts` department, and `managementApprovers` (`canViewAccounts`).
- **Frontend Routes** (`src/routes/_authenticated/capital/`):
  - `index.tsx`: Executive Treasury Dashboard (KPI cards: Total Debt, Monthly Servicing, Net Cash Position, Capital Infusions, Principal Repaid, Interest Paid; Portfolio breakdown by category; Daily Collection monitor; Recent activity tickers).
  - `facilities.tsx`: Borrowings & Liabilities Master Directory (Cards/Table view, multi-category filters, status pills, and Add Facility dialog with live EMI/Installment calculator).
  - `facility.tsx`: Facility 360° Profiles Directory (Cards/Table view, multi-category filters, search, executive KPI aggregates, and quick links to open each facility's 360° profile).
  - `facility.$id.tsx`: Facility 360° Profile (terms breakdown, amortization progress meter, complete repayment history ledger, Log Payment dialog, Edit Terms).
  - `daily-collections.tsx`: Dedicated Daily Collection Financing Hub (Daily commitment target, checklist, one-click batch entry for Keishamthong/Golden 20k, 15k and other daily advances).
  - `repayments.tsx`: Debt Repayments & Servicing Ledger (date range picker, facility/method/type filters, live summary aggregates, and Record Repayment dialog).
  - `cash-flow.tsx`: Cash Flow & Capital Infusions Ledger (Inflow/Outflow tracking, Angel investments, Founder capital, operating revenue, cumulative running balance).
- **Backend Route File**: `server/routes/capital.ts` (all endpoints prefixed with `/api/capital/*`).
- **Key Tables** (`capital.*`): `facilities`, `repayments`, `cash_flow_entries`.
- **Core Services**:
  - `server/services/loan-engine.ts`: Reducing balance EMI calculations (`calculateMonthlyEmi`), multi-phase moratoriums (`generateCanonicalAmortizationSchedule`), interest capitalization (`capitalizeInterest`), split installments, recast amortization, and ledger invariants (`verifyLedgerInvariant`).
- **Unit Test Suite**: `tests/unit/capital-loan-engine.test.ts` (20-point test suite for NEDFi ₹5Cr canonical loan scenario `LIABILITY-LOAN-001` through `LIABILITY-LOAN-020`).
- **Documentation Guide**: [`docs/capital-financing-guide.md`](file:///d:/dev/acme/acme-erp/docs/capital-financing-guide.md) (Complete theoretical foundation, formulas, instrument mechanics, and operational tutorials).

---

### I. Assessments
- **Frontend Routes** (`src/routes/_authenticated/assessments/`, layout `src/routes/_authenticated/assessments.tsx`):
  - `index.tsx`: Staff home with personal assessment history, current self-assessment and recent CBT attempts. HR/Admin retain the existing management workspace at this home route.
  - `online-cbt.tsx`: Online computer-based theoretical examination session and candidate scorecard.
  - `cbt-results.tsx`: Full directory of online CBT examination results with live KPIs, multi-filter search, server-side pagination, detailed question scorecard review modal, and CSV export.
  - `skill-assessments.tsx`: Existing clinical skill assessment/review workspace for HR, Admin, department incharges and nursing supervisors.
  - `question-bank.tsx`: Question bank and exam configuration, restricted to HR/Admin.
  - `settings.tsx`: Assessment module settings and controls.
  - `certificates.$attemptId.tsx`: Printable NABH-compliant CBT result certificate with QR barcode.
- **Shared UI**: `src/components/assessments/` (home, skill assessment workspace, question bank, CBT exam, CBT results directory, and exam settings).
- **Backend and Persistence**: Existing `server/routes/skill-assessment.ts`, `/api/skill-assessment/*`, and `server/db/schema-skill-assessment.ts`.
- **Navigation**: Independent Assessments sidebar group guarded by `canViewAssessments`; legacy `/hr/skill-assessments` and `/hr/question-bank` redirect to the module.

---

### J. Unified Student & Staff ID Card Service
- **Access Policy**: Restricted to `admin`, `hr` role, `acon` department, and management approvers (`canViewHr || canViewCollege || isAdmin`).
- **Core Capabilities**:
  - ISO 7810 CR80 standard PVC identity card layout (85.60 mm × 53.98 mm) in Portrait (lanyard badge) and Landscape (pocket clip) orientations.
  - Multi-card A4 duplex imposition sheet generation with 2mm bleed markers, crop marks, and horizontal mirroring on page 2 for duplex printing.
  - Code128 1D vector barcode and dynamic anti-counterfeit QR code generation.
  - Public mobile-responsive verification portal (`/verify/id/:token`).
  - Automatic face/portrait aspect-ratio photo upload via Sharp & MinIO.
- **Frontend Routes**:
  - `src/routes/_authenticated/id-cards/index.tsx`: Central ID Card Studio (Tabs: Batch Issuance Hub, Template Designer, Issuance Audit Ledger).
  - `src/routes/verify/id/$token.tsx`: Public QR code credential verification portal.
- **Frontend Components & Helpers**:
  - `src/components/id-cards/IdCardPreview.tsx`: Live dual-sided vector preview with flip animation.
  - `src/components/id-cards/TemplateEditor.tsx`: Visual layout, branding, and color palette customizer.
  - `src/components/id-cards/BatchPrintDialog.tsx`: Direct CR80 and A4 Duplex Imposition PDF generator.
  - `src/lib/id-card-pdf.ts`: Millimeter-precise jsPDF vector renderer.
- **Backend Route File**: `server/routes/id-cards.ts` (prefixed with `/api/id-cards/*` and public `/api/public/id-verify/*`).
- **Key Tables**: `id_card_templates`, `id_card_issuances`, enhanced `staff.photo_url` and `nursing_students.photo_url`.
- **Database Setup & Seeder**: `server/db/setup-idcards-db.ts` (DDL and default templates for Hospital Staff, ACON Nursing Students, and Executive Clinical ID).
- **Unit Test Suite**: `tests/unit/id-card-engine.test.ts`.

---

### K. Standard Operating Procedures (SOP's) & Clinical Policies
- **Schema**: PostgreSQL dedicated tables `sop_categories`, `sops`, `sop_acknowledgements` (`server/db/schema-sops.ts`).
- **Access Policy**: Open to all active hospital personnel for reading and digital sign-off (`canViewSops`). Uploading, editing, and deleting SOPs restricted to Admin, HR, Nursing Supervisors, Management Approvers, and Quality/Operations teams (`canManageSops`).
- **Core Capabilities**:
  - Full institutional repository for hospital Standard Operating Procedures and clinical protocols.
  - `.docx` upload workflow (`POST /api/sops`, `PUT /api/sops/:id`) that validates Word `.docx` files, extracts full text for search, converts `.docx` to `.pdf` (`server/services/docx-to-pdf.ts`), and stores the PDF in MinIO (`sops/<sopNumber>-...pdf`).
  - Intelligent document classification across 8 healthcare domains: Medication & Pharmacy, Critical Care & OT, Infection Control & CSSD, Emergency & Disaster, Facility & Engineering, Medical Records & Governance, Diagnostics & Lab, and Clinical Inpatient Care.
  - NABH compliance sign-off & audit ledger tracking staff acknowledgements with employee code, department, timestamp, and notes.
  - Instant in-browser PDF streaming (`/api/sops/:id/pdf`) and PDF download (`/api/sops/:id/download`) served from MinIO.
- **Frontend Routes**:
  - `src/routes/_authenticated/sops.tsx`: Module shell with header banner and NABH / MinIO PDF Vault badges.
  - `src/routes/_authenticated/sops/index.tsx`: Central SOP Directory (KPI summary cards, category pills, live debounced search, department/status filters, grid/table view toggle, staff sign-off modal, and Upload SOP `.docx` dialog).
  - `src/routes/_authenticated/sops/$id.tsx`: 360° SOP Detail & Reader portal (Native PDF reader, Governance & Accreditation metadata, Staff Sign-Off audit ledger, Edit/Replace `.docx` modal, and File & MinIO Storage provenance details).
- **Backend Route File**: `server/routes/sops.ts` (all endpoints prefixed with `/api/sops/*`).
- **Database Setup & Seeder**: `server/db/setup-sops-db.ts` (creates/migrates tables, seeds 8 taxonomy categories, and seeds initial `data/sops` documents into PostgreSQL/MinIO).
- **Unit Test Suite**: `tests/unit/sops-module.test.ts`.

---

## 3. Security & Permission Architecture

1. **Frontend Permissions Hook** (`src/lib/permissions.ts`):
   - `useUserPermissions()` exposes:
     - `isAdmin`: User role is `"admin"`.
     - `isHr`: User role is `"hr"` or staff record role is `"hr"`.
     - `isAccounts`: Staff department is `"Accounts"` or user role is `"accounts"`.
     - `isAcon`: Staff department is `"ACON"` or user role is `"acon"`.
     - `isManagementApprover`: Staff member is marked active in `managementApprovers` table.
     - `canViewAccounts`: `isAdmin || isAccounts || isManagementApprover`.
     - `canViewHr`: `isAdmin || isHr || isManagementApprover`.
     - `canViewCollege`: `isAdmin || isAccounts || isAcon`.
     - `canViewInventory`: Access to inventory, store management, and POS.
     - `canManageStores`: Store configuration restricted to `isAdmin || isManagementApprover`.
2. **Backend Authentication & Authorization Guards** (`server/routes/shared.ts`):
   - `getCurrentStaff(c)`: Finds active staff record matching session `userId` or `email`.
   - `requireAdmin(c, next)`: Enforces `user.role === 'admin'`.
   - `hasHrOrAccountsViewAccess(c)`: Verifies Admin / HR / Accounts / Management approver.
   - `hasCollegeAccess(c)`: Verifies `role in ('admin', 'accounts', 'acon')` or active department `in ('Accounts', 'ACON')`.
   - `requireCollegeAccess(c, next)`: Reusable middleware throwing `403` on unauthorized college access.
   - `hasInventoryAccess(c)` & `requireInventoryAccess(c, next)`: Guards store inventory and pharmacy operations.
   - `isManagementApprover(c)`: Checks active management approver status.

---

## 4. Common Coding & Design Conventions

1. **Server-Side Pagination Pattern**:
   - Query params: `page` (1-indexed), `pageSize` (default 10, 20, 50, 100), `search` (debounced string), plus entity-specific filters.
   - Response envelope: `{ data: T[], pagination: { page: number, pageSize: number, totalRecords: number, totalPages: number } }`.
   - Ensure backward compatibility by returning `data` array directly when `page` is omitted for dropdown callers.
2. **Sequential Entity Code Generation** (`server/services/sequence.ts`):
   - Purchase Orders: `PO-YYYY-XXXX`
   - Goods Receipt Notes: `GRN-YYYY-XXXX`
   - Purchase Invoices: `PINV-YYYY-XXXX`
   - Sales Invoices (POS): `SINV-YYYY-XXXX`
   - Stock Transfers: `STRN-YYYY-XXXX`
   - Stock Requisitions: `SREQ-YYYY-XXXX`
   - Stock Adjustments: `SADJ-YYYY-XXXX`
   - Nursing Students: `NUR-STU-<YEAR>-<0001>`
   - Nursing Applications: `APP-<YEAR>-<0001>`
   - Fee Receipts: `REC-NUR-<YEAR>-<0001>`
3. **Database Null-Safety & Numeric Casting**:
   - Drizzle numeric columns return string values in JavaScript: always wrap with `toNum(val)` or `parseFloat(val) || 0`.
   - For timestamps, use Drizzle `timestamp("col_name").defaultNow()`.
4. **Stock Engine Integrity**:
   - Stock movements must never directly mutate `storeBatchStock` without also writing a corresponding entry in `stockLedger`.
   - Use `recordStockMovement()` in `server/services/stock-engine.ts` for all stock adjustments, transfers, sales, returns, and GRNs.
5. **Sidebar Navigation** (`src/components/Shell.tsx`):
   - Always guard navigation links using permission booleans (`canViewCollege`, `canViewAccounts`, `canViewHr`, `canViewInventory`).
6. **Testing Conventions**:
   - Integration tests live in `tests/integration/<module>/` and test end-to-end Hono route handlers against test database fixtures.
   - Global database setup, cleanup, and transaction rollbacks are managed in `tests/setup/global-setup.ts`.
