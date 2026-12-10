# ACME ERP — Annual Confidential Report (ACR) User Guide

This guide documents the end-to-end **Annual Confidential Report (ACR) & Multi-Tier Performance Appraisal** workflow in ACME ERP for **ACME Fertility & HealthCare Centre** and **Acme College of Nursing (ACON)**.

---

## 1. Overview & Workflow Tracks

The ACR module is designed for **NABH 5th Edition** compliance and supports two automatic workflow tracks based on the staff member's department (`departments.isClinical` in Department Master):

1. **Clinical Track** (`isClinical = true`):
   `Draft` → `Self-Appraisal` → `Dept. In-Charge` → `Nursing Supervisors` → `HR / AGM / GM (Parallel)` → `MS / COO` → `MD Countersignature` → `Completed & Locked`
2. **Non-Clinical Track** (`isClinical = false`):
   `Draft` → `Self-Appraisal` → `Dept. In-Charge` → `HR / AGM / GM (Parallel)` → `MS / COO` → `MD Countersignature` → `Completed & Locked`

> [!IMPORTANT]
> **Self-Evaluation Restriction**: No user—including HR, Admin, Dept. In-Charge, GM, MS, or MD—can evaluate, skip stages on, or approve their own ACR dossier.

---

## 2. Confidentiality & Visibility Rules

To ensure unbiased evaluations at every tier, the system enforces strict role-based visibility:

| Role / Viewer | What Is Visible | What Is Hidden |
| :--- | :--- | :--- |
| **Staff (Appraisee)** | Own Part I Self-Appraisal & `Self (/10)` scores in Part II. Once `COMPLETED`, finalized scores and grades become visible. | All higher-level scores, remarks, grades, and calibrated scores until `COMPLETED`. **Integrity & Conduct** is always confidential. |
| **Dept. In-Charge** | Part I Self-Appraisal, `Dept. In-Charge (/10)` inputs, Evaluator Remarks, Integrity. | Staff `Self (/10)` scores and `Self %` in Part II; KPI `Weight` column. |
| **Nursing Supervisors** | Part I Self-Appraisal, `Nursing Super (/10)` inputs, Clinical Verification Decision & Moderation Score. | Staff `Self (/10)` and `Dept. In-Charge (/10)` scores; KPI `Weight` column. |
| **HR / Admin** | Full dossier, all stage scores, KPI `Weight` column, Audit Trail, Analytics Dashboard, and Excel/PDF exports. | Cannot evaluate or skip their own dossier. |
| **AGM / GM / MS / MD** | All lower-level stage scores, remarks, and composite blended score. | KPI `Weight` column in Part II (reserved for HR/Admin). |

---

## 3. Scoring, Blending & Grade Bands

### A. Per-Stage Weighted Score (%)
Each KPI criterion has a weightage (totaling **100%**). For any stage (Self, Dept. In-Charge, Nursing Supervisor, or HR KPIs), the weighted percentage is:

$$\text{Weighted Score (\%)} = \frac{\sum \left(\frac{\text{Score}}{10} \times \text{Weightage}\right)}{\sum \text{Weightage}} \times 100$$

### B. Organization-Level Composite Blended Score (%)
HR/Admin can configure the organization-level blend percentages per entity in **Officer Chain Settings** (must total **100%**, defaulting to **40% Dept. In-Charge / 40% Nursing Supervisor / 20% HR KPIs**):
- **Clinical Dossiers**: Blends Dept. In-Charge, Nursing Supervisor, and HR KPI scores using the configured weights.
- **Non-Clinical Dossiers / In-Progress Dossiers**: Automatically normalizes across whichever stages are applicable and have been scored so far.

### C. Calibrated Scores & Grade Bands
- **GM Calibrated Score (`0–100%`)** and **MS Calibrated Score (`0–100%`)** allow executive calibration and auto-map to standard ACR Grade Bands:
  - **90% – 100%**: Outstanding (`OUTSTANDING`)
  - **75% – 89.9%**: Very Good (`VERY_GOOD`)
  - **60% – 74.9%**: Good (`GOOD`)
  - **45% – 59.9%**: Average (`AVERAGE`)
  - **Below 45%**: Below Average (`BELOW_AVERAGE`)

---

## 4. Role-by-Step Operational Guide

### Step 1: HR / Admin Setup & Cycle Management
1. **Enroll / New Cycle**: Create an appraisal cycle (e.g., `FY-2026-27`) and bulk-enroll active Hospital & ACON staff. Exempted staff are automatically skipped.
2. **Add Staff ACR**: Create an individual dossier using the searchable **Employee / Faculty** autocomplete, optional **KPI Rubric Category**, and optional **Dept. In-Charge** override.
3. **Dept & Category KPI Templates**: Customize KPIs per department or category default. All templates enforce **100% total weightage** (with an **Auto-Balance 100%** helper).
4. **Individual Staff KPIs**: Customize KPIs directly on a specific staff member's dossier (HR/Admin only).
5. **Officer Chain Settings**: Configure entity-level Executive, AGM, GM, MS/COO, MD officers and **Composite Score Blend Weights**.
6. **Release Drafts**: Release `DRAFT` dossiers to `SELF_APPRAISAL_PENDING`.
7. **Nudge / Skip Stage / Exempt**:
   - **Nudge**: Send an ERP notification reminder to the pending reviewer.
   - **Skip Stage** *(HR/Admin only)*: Advance a stuck stage with a mandatory audit-trail reason.
   - **Exempted Staff**: Exclude specific staff from the ACR process (or restore them later).

### Step 2: Staff Self-Appraisal (`SELF_APPRAISAL_PENDING`)
- Complete **Part I** (*Key Achievements*, *NABH / SOP / CME Trainings Attended*, *Operational Challenges*).
- Enter numeric **Self (/10)** scores in **Part II: KPI Evaluation Matrix**.
- Click **Save Draft** or **Submit to Dept. In-Charge**.

### Step 3: Dept. In-Charge Evaluation (`DEPT_REVIEW_PENDING`)
- Review Part I and score each KPI row in **Dept. In-Charge (/10)** with **Evaluator Remarks**.
- Complete **Dept. In-Charge Overall Assessment** and **Integrity & Conduct** (*Beyond Doubt*, *Satisfactory*, *Under Observation*).
- Click **Forward to Nursing Supervisors** (Clinical) or **Forward to HR / AGM / GM** (Non-Clinical), or **Return to Staff** if corrections are needed.

### Step 4: Nursing Supervisors (`NURSING_SUPER_REVIEW_PENDING`, Clinical Only)
- Score each KPI row in **Nursing Super (/10)** (Staff and Dept. In-Charge scores remain hidden).
- Select **Clinical Verification Decision** (*Verified Competent*, *Needs Supervised Practice*, *Remedial Training Required*), optional **Clinical Moderation Score (%)**, and remarks.
- Click **Verify & Forward to HR / AGM / GM**.

### Step 5: Parallel Review Stage — HR, AGM & GM (`HR_AGM_GM_REVIEW_PENDING`)
All three reviewers can complete their sections **in parallel** in any order. The dossier advances to **MS / COO** once all three have submitted:
- **HR**: Scores the **HR KPI Matrix** (*Biometric Attendance*, *Leave Discipline*, *HR Policy & NABH Training*), toggles **Biometric Verified**, and adds compliance remarks.
- **AGM**: Selects **AGM Recommended Grade** and adds operational endorsement remarks.
- **GM**: Enters optional **Calibrated Score (%)**, **Recommended Grade**, **Recommend Annual Increment**, **Recommend Promotion**, and remarks.

### Step 6: MS / COO Endorsement (`MS_REVIEW_PENDING`)
- Reviews the **Executive ACR Analytics Dashboard** and the dossier.
- Enters optional **MS Calibrated Score (%)**, **Endorsement** (*Endorsed*, *Conditional — Training*, *Withheld*), **MS / COO Grade**, and remarks.
- Clicks **Endorse & Forward to MD**.

### Step 7: MD Countersignature & Lock (`MD_APPROVAL_PENDING`)
- Reviews the **Executive ACR Analytics Dashboard** and complete dossier.
- Selects **Final Accepted ACR Grade** and enters **Accepting Authority Remarks**.
- Clicks **Countersign & Lock ACR** to finalize (`COMPLETED`).

---

## 5. Analytics Dashboard & Exports

- **Executive ACR Analytics Dashboard** *(HR/Admin, MS, MD)*:
  - Live KPI cards (Completion Progress, Avg Dept / GM Score, Biometric Attendance %, Increment / Promotion counts) and 4 interactive charts:
    1. **Department Performance** (Avg Dept % vs. Avg GM %)
    2. **ACR Grade Distribution**
    3. **Workflow Stage Pipeline Funnel**
    4. **Clinical vs. Non-Clinical Track Progress**
- **Excel Report Export** (`ACR-Executive-Report-<cycle>-<date>.xlsx`):
  - Multi-sheet styled workbook containing **Executive Dashboard** (with 3 embedded native Excel charts), **ACR Dossiers**, and **Department Analytics**.
- **PDF Dossier Export**:
  - Printable A4 dossier PDF containing employee profile, biometric discipline, Part I, Part II KPI Matrix (including Self, Dept. In-Charge, and Nursing Super scores for clinical staff), and full governance chain sign-offs.
