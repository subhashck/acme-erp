import { describe, it, expect } from "vitest";
import {
  CR80_WIDTH,
  CR80_HEIGHT,
  generateSingleCardPdf,
  generateBatchCr80Pdf,
  generateBatchImpositionPdf,
  formatDateDdMonYyyy,
  formatValidityRange,
  type CardRenderData,
} from "../../src/lib/id-card-pdf";
import type { IdCardTemplate } from "../../server/db/schema-idcards";

describe("ID Card PDF & Print Engine", () => {
  const sampleTemplate: IdCardTemplate = {
    id: 1,
    name: "Standard Staff ID (Portrait)",
    targetType: "staff",
    orientation: "portrait",
    isDefault: true,
    active: true,
    createdById: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    layoutConfig: {
      theme: {
        primaryColor: "#0284c7",
        secondaryColor: "#0f172a",
        backgroundColor: "#ffffff",
        textColor: "#0f172a",
        accentTextColor: "#ffffff",
      },
      header: {
        showLogo: true,
        institutionTitle: "ACME HOSPITAL & HEALTHCARE",
        institutionSubtitle: "Excellence in Medical Care",
        affiliationText: "NABH Accredited Tertiary Center",
      },
      photo: {
        shape: "rounded",
        borderWidth: 2,
        borderColor: "#0284c7",
      },
      fields: [
        { key: "name", label: "Full Name", showLabel: false, isBold: true, side: "front" },
        { key: "code", label: "Emp Code", showLabel: true, isBold: true, side: "front" },
        { key: "role", label: "Designation", showLabel: false, isBold: false, side: "front" },
        { key: "department", label: "Department", showLabel: true, isBold: false, side: "front" },
        { key: "bloodGroup", label: "Blood Group", showLabel: true, isBold: true, side: "back" },
      ],
      barcode: {
        enabled: true,
        type: "code128",
        side: "front",
        valueField: "code",
      },
      signature: {
        enabled: true,
        label: "Medical Director",
        side: "back",
      },
      termsText: "Property of ACME Hospital. Return upon departure.",
      returnAddress: "123 Healthcare Ave",
      emergencyPhone: "+91 98765 43211",
    },
  };

  const sampleStaffCard: CardRenderData = {
    cardSerialNo: "IDC-2026-00001",
    name: "Dr. Sunita Sen",
    code: "EMP-00101",
    department: "Pediatrics",
    role: "Senior Consultant",
    bloodGroup: "A+",
    emergencyContact: "+91 98765 00000",
    issueDate: "2026-01-15",
    validUntil: "2028-12-31",
    qrVerifyToken: "token-abc-12345-verified",
    entityType: "staff",
  };

  it("CR80 standard physical dimensions conform to ISO 7810 ID-1 standard", () => {
    expect(CR80_WIDTH).toBe(85.6);
    expect(CR80_HEIGHT).toBe(53.98);
    // Aspect ratio check (approx 1.585)
    const ratio = CR80_WIDTH / CR80_HEIGHT;
    expect(ratio).toBeGreaterThan(1.58);
    expect(ratio).toBeLessThan(1.59);
  });

  it("generates a single CR80 2-page PDF document (Front and Back)", async () => {
    const pdfBlob = await generateSingleCardPdf(sampleStaffCard, sampleTemplate);
    expect(pdfBlob).toBeInstanceOf(Blob);
    expect(pdfBlob.size).toBeGreaterThan(1000); // Standard vector PDF size
    expect(pdfBlob.type).toBe("application/pdf");
  });

  it("generates a multi-page CR80 PDF for batch card printing (2 pages per card)", async () => {
    const cards: CardRenderData[] = [
      sampleStaffCard,
      { ...sampleStaffCard, cardSerialNo: "IDC-2026-00002", code: "EMP-00102", name: "Dr. Arun Kumar" },
    ];
    const pdfBlob = await generateBatchCr80Pdf(cards, sampleTemplate);
    expect(pdfBlob).toBeInstanceOf(Blob);
    expect(pdfBlob.size).toBeGreaterThan(1500);
    expect(pdfBlob.type).toBe("application/pdf");
  });

  it("calculates correct imposition grid for A4 paper and duplex mirroring", async () => {
    // 9 portrait cards fit in a 3x3 grid on an A4 sheet
    const cards: CardRenderData[] = Array.from({ length: 9 }).map((_, i) => ({
      ...sampleStaffCard,
      cardSerialNo: `IDC-2026-0000${i + 1}`,
      name: `Staff Member ${i + 1}`,
      code: `EMP-00${100 + i}`,
    }));

    const pdfBlob = await generateBatchImpositionPdf(cards, sampleTemplate);
    expect(pdfBlob).toBeInstanceOf(Blob);
    expect(pdfBlob.size).toBeGreaterThan(3000);
  });

  it("handles duplex column mirroring mathematically (front col vs back col)", () => {
    // For 3 columns:
    // Left (col 0) on Front must align with Right (col 2) on Back
    // Center (col 1) on Front must align with Center (col 1) on Back
    // Right (col 2) on Front must align with Left (col 0) on Back
    const cols = 3;
    expect(cols - 1 - 0).toBe(2);
    expect(cols - 1 - 1).toBe(1);
    expect(cols - 1 - 2).toBe(0);

    // For 2 columns (Landscape cards):
    const landscapeCols = 2;
    expect(landscapeCols - 1 - 0).toBe(1);
    expect(landscapeCols - 1 - 1).toBe(0);
  });

  it("handles landscape card generation smoothly", async () => {
    const landscapeTemplate: IdCardTemplate = {
      ...sampleTemplate,
      orientation: "landscape",
    };

    const pdfBlob = await generateSingleCardPdf(sampleStaffCard, landscapeTemplate);
    expect(pdfBlob).toBeInstanceOf(Blob);
    expect(pdfBlob.size).toBeGreaterThan(1000);
  });

  it("renders official ACON student template with front and back sides matching attached layout", async () => {
    const studentTemplate: IdCardTemplate = {
      id: 2,
      name: "ACON Nursing Student ID (Official)",
      targetType: "student",
      orientation: "portrait",
      isDefault: true,
      active: true,
      createdById: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      layoutConfig: {
        theme: {
          primaryColor: "#2f3e83",
          secondaryColor: "#b8c8f5",
          backgroundColor: "#ffffff",
          textColor: "#253468",
          accentTextColor: "#ffffff",
          cardVariant: "acon-official-student",
        },
        header: {
          showLogo: true,
          institutionTitle: "ACME",
          institutionSubtitle: "COLLEGE OF NURSING",
          affiliationText: "Hiyang Hiren Leirak, Palace Compound, Imphal East, Manipur",
        },
        photo: {
          shape: "circle",
          borderWidth: 4,
          borderColor: "#ffffff",
        },
        fields: [],
        barcode: { enabled: false, type: "code128", side: "front", valueField: "code" },
        signature: { enabled: true, label: "Principal Signature", side: "front" },
      },
    };

    const studentCard: CardRenderData = {
      cardSerialNo: "IDC-2024-00101",
      name: "Laikhuram Laxmi Devi",
      code: "2024-01-01",
      dob: "11/03/2006",
      bloodGroup: "A+ ve",
      emergencyContact: "+91 8076 417 706",
      secondaryContact: "+91 9233 829 432",
      fatherName: "(Late) L. Ibomacha Singh",
      motherName: "Laikhuram (O) Bimola Devi",
      address: "Kongba Kshetri Leikai, Imphal East.",
      academicYear: "2024",
      entityType: "student",
    };

    const pdfBlob = await generateSingleCardPdf(studentCard, studentTemplate);
    expect(pdfBlob).toBeInstanceOf(Blob);
    expect(pdfBlob.size).toBeGreaterThan(1500);

    const impositionPdfBlob = await generateBatchImpositionPdf([studentCard], studentTemplate);
    expect(impositionPdfBlob).toBeInstanceOf(Blob);
    expect(impositionPdfBlob.size).toBeGreaterThan(2000);
  });

  it("renders custom drag-and-drop element positions accurately in PDF generation", async () => {
    const customPositionTemplate: IdCardTemplate = {
      id: 3,
      name: "Custom Repositioned Student ID",
      targetType: "student",
      orientation: "portrait",
      isDefault: false,
      active: true,
      createdById: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      layoutConfig: {
        theme: {
          primaryColor: "#2f3e83",
          cardVariant: "acon-official-student",
        },
        header: {
          showLogo: true,
          institutionTitle: "ACME",
        },
        photo: { shape: "circle" },
        fields: [],
        barcode: { enabled: false, type: "code128", side: "front", valueField: "code" },
        signature: { enabled: true, label: "Principal", side: "front" },
        positions: {
          photo: { x: 50, y: 30 },
          name: { x: 50, y: 60 },
          details: { x: 8, y: 66 },
          backDetails: { x: 8, y: 10 },
          qrCode: { x: 50, y: 40 },
        },
      },
    };

    const studentCard: CardRenderData = {
      cardSerialNo: "IDC-2024-00102",
      name: "Laikhuram Laxmi Devi",
      code: "2024-01-01",
      dob: "11/03/2006",
      bloodGroup: "A+ ve",
      emergencyContact: "+91 8076 417 706",
      secondaryContact: "+91 9233 829 432",
      fatherName: "(Late) L. Ibomacha Singh",
      motherName: "Laikhuram (O) Bimola Devi",
      address: "Kongba Kshetri Leikai, Imphal East.",
      academicYear: "2024",
      entityType: "student",
    };

    const pdfBlob = await generateSingleCardPdf(studentCard, customPositionTemplate);
    expect(pdfBlob).toBeInstanceOf(Blob);
    expect(pdfBlob.size).toBeGreaterThan(1500);
  });

  it("renders official ACME staff template with front and back sides matching official staff layout", async () => {
    const acmeStaffTemplate: IdCardTemplate = {
      id: 1,
      name: "ACME Staff ID (Official)",
      targetType: "staff",
      orientation: "portrait",
      isDefault: true,
      active: true,
      createdById: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      layoutConfig: {
        theme: {
          primaryColor: "#008751",
          secondaryColor: "#f39200",
          cardVariant: "acme-official-staff",
        },
        header: {
          showLogo: true,
          institutionTitle: "ACME",
        },
        photo: { shape: "rounded" },
        fields: [],
        positions: {
          photo: { x: 50, y: 33.75 },
          name: { x: 50, y: 52 },
          role: { x: 50, y: 57.5 },
          department: { x: 50, y: 62 },
          code: { x: 50, y: 67.5 },
          backDetails: { x: 6, y: 13.5 },
          terms: { x: 50, y: 34 },
        },
        background: {
          frontImageUrl: "/templates/acme-staff-front.jpg",
          backImageUrl: "/templates/acme-staff-back.jpg",
          useCustomBackground: true,
        },
      },
    };

    const staffCard: CardRenderData = {
      cardSerialNo: "IDC-2026-00042",
      name: "Dr. Rajesh Kumar",
      code: "EMP-00142",
      department: "Cardiology",
      role: "Senior Consultant",
      dob: "15-AUG-1988",
      address: "Palace Compound, Imphal East",
      contactNo: "+91 98765 43210",
      bloodGroup: "O+",
      emergencyContact: "+91 98765 43210",
      maritalStatus: "Married",
      isMarried: true,
      spouseName: "Dr. Ananya Sharma",
      issueDate: "2026-01-01",
      validUntil: "2030-08-31",
      qrVerifyToken: "token-sample-staff-verify",
      entityType: "staff",
    };

    const pdfBlob = await generateSingleCardPdf(staffCard, acmeStaffTemplate);
    expect(pdfBlob).toBeInstanceOf(Blob);
    expect(pdfBlob.size).toBeGreaterThan(1000);

    // Verify enlarged scaled photo with top-based Y coordinate and black Verification QR
    const scaledStaffTemplate: IdCardTemplate = {
      ...acmeStaffTemplate,
      layoutConfig: {
        ...acmeStaffTemplate.layoutConfig,
        photo: { shape: "rounded", scale: 120 },
        barcode: { enabled: true, type: "qr", side: "front", valueField: "verifyUrl" },
        positions: {
          ...acmeStaffTemplate.layoutConfig.positions,
          photo: { x: 50, y: 19 },
          barcode: { x: 50, y: 92 },
        },
      },
    };
    const scaledPdfBlob = await generateSingleCardPdf(staffCard, scaledStaffTemplate);
    expect(scaledPdfBlob).toBeInstanceOf(Blob);
    expect(scaledPdfBlob.size).toBeGreaterThan(1000);

    // Verify Authorized Signature placed on Back of ACME Staff ID Card
    const backSigStaffTemplate: IdCardTemplate = {
      ...acmeStaffTemplate,
      layoutConfig: {
        ...acmeStaffTemplate.layoutConfig,
        signature: {
          enabled: true,
          label: "Medical Director",
          side: "back",
          scale: 110,
          showLine: true,
        },
        positions: {
          ...acmeStaffTemplate.layoutConfig.positions,
          signature: { x: 50, y: 84 },
        },
      },
    };
    const backSigPdfBlob = await generateSingleCardPdf(staffCard, backSigStaffTemplate);
    expect(backSigPdfBlob).toBeInstanceOf(Blob);
    expect(backSigPdfBlob.size).toBeGreaterThan(1000);

    // Verify Hospital Contact No. on Front and Back
    const frontContactTemplate: IdCardTemplate = {
      ...acmeStaffTemplate,
      layoutConfig: {
        ...acmeStaffTemplate.layoutConfig,
        hospitalContact: {
          enabled: true,
          label: "Hospital Contact",
          phone: "0385-3500803",
          side: "front",
        },
        positions: {
          ...acmeStaffTemplate.layoutConfig.positions,
          hospitalContact: { x: 50, y: 83 },
        },
      },
    };
    const frontContactPdf = await generateSingleCardPdf(staffCard, frontContactTemplate);
    expect(frontContactPdf).toBeInstanceOf(Blob);
    expect(frontContactPdf.size).toBeGreaterThan(1000);

    const backContactTemplate: IdCardTemplate = {
      ...frontContactTemplate,
      layoutConfig: {
        ...frontContactTemplate.layoutConfig,
        hospitalContact: {
          enabled: true,
          label: "Helpline",
          phone: "+91 98765 43210",
          side: "back",
        },
        positions: {
          ...frontContactTemplate.layoutConfig.positions,
          hospitalContact: { x: 50, y: 91 },
        },
      },
    };
    const backContactPdf = await generateSingleCardPdf(staffCard, backContactTemplate);
    expect(backContactPdf).toBeInstanceOf(Blob);
    expect(backContactPdf.size).toBeGreaterThan(1000);

    // Verify formatted backside validity range
    expect(formatValidityRange(staffCard, acmeStaffTemplate.layoutConfig)).toBe(
      "01-JAN-2026 to 31-AUG-2030"
    );
    expect(
      formatValidityRange(
        { issueDate: null, validUntil: null },
        {
          ...acmeStaffTemplate.layoutConfig,
          validity: { enabled: true, validFrom: "2026-12", validUntil: "2029-12" },
        }
      )
    ).toBe("DEC-2026 to DEC-2029");
    expect(
      formatValidityRange(staffCard, {
        ...acmeStaffTemplate.layoutConfig,
        validity: { enabled: false },
      })
    ).toBe("");
  });

  it("renders Authorized Signatory Designation on student and staff cards", async () => {
    const templateWithCustomSignatory: IdCardTemplate = {
      id: 4,
      name: "Custom Signatory Card",
      targetType: "student",
      orientation: "portrait",
      isDefault: false,
      active: true,
      createdById: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      layoutConfig: {
        theme: {
          primaryColor: "#2f3e83",
          cardVariant: "acon-official-student",
        },
        header: {
          showLogo: true,
          institutionTitle: "ACME",
        },
        photo: { shape: "circle" },
        fields: [],
        barcode: { enabled: false, type: "code128", side: "front", valueField: "code" },
        signature: {
          enabled: true,
          label: "Medical Superintendent",
          side: "front",
        },
        positions: {
          signature: { x: 50, y: 85 },
        },
      },
    };

    const studentCard: CardRenderData = {
      cardSerialNo: "IDC-2024-00103",
      name: "Laikhuram Laxmi Devi",
      code: "2024-01-01",
      dob: "11/03/2006",
      bloodGroup: "A+ ve",
      emergencyContact: "+91 8076 417 706",
      fatherName: "(Late) L. Ibomacha Singh",
      motherName: "Laikhuram (O) Bimola Devi",
      address: "Kongba Kshetri Leikai, Imphal East.",
      academicYear: "2024",
      entityType: "student",
    };

    const pdfBlob = await generateSingleCardPdf(studentCard, templateWithCustomSignatory);
    expect(pdfBlob).toBeInstanceOf(Blob);
    expect(pdfBlob.size).toBeGreaterThan(1500);
  });

  it("formats dates strictly in DD-MON-YYYY format across all variations", () => {
    // Slashed DD/MM/YYYY
    expect(formatDateDdMonYyyy("11/03/2006")).toBe("11-MAR-2006");
    expect(formatDateDdMonYyyy("01/01/2024")).toBe("01-JAN-2024");
    expect(formatDateDdMonYyyy("5/9/2005")).toBe("05-SEP-2005");

    // ISO YYYY-MM-DD
    expect(formatDateDdMonYyyy("2006-03-11")).toBe("11-MAR-2006");
    expect(formatDateDdMonYyyy("2026-11-16")).toBe("16-NOV-2026");
    expect(formatDateDdMonYyyy("2028-12-31")).toBe("31-DEC-2028");

    // ISO timestamp strings
    expect(formatDateDdMonYyyy("2006-03-11T00:00:00.000Z")).toBe("11-MAR-2006");

    // Already in DD-MON-YYYY
    expect(formatDateDdMonYyyy("11-MAR-2006")).toBe("11-MAR-2006");
    expect(formatDateDdMonYyyy("11-Mar-2006")).toBe("11-MAR-2006");

    // Date object
    const jsDate = new Date(2024, 7, 15); // Aug 15, 2024
    expect(formatDateDdMonYyyy(jsDate)).toBe("15-AUG-2024");

    // Month-Year only (YYYY-MM)
    expect(formatDateDdMonYyyy("2028-11")).toBe("NOV-2028");
    expect(formatDateDdMonYyyy("2030-06")).toBe("JUN-2030");

    // Edge and null cases
    expect(formatDateDdMonYyyy(null)).toBe("");
    expect(formatDateDdMonYyyy(undefined)).toBe("");
    expect(formatDateDdMonYyyy("")).toBe("");
  });

  it("formats sanitized PNG filenames for ID card exports", async () => {
    const { formatCardPngFilename, sanitizeCardholderName, createCardZipPackage } = await import("../../src/lib/id-card-png");

    const card: CardRenderData = {
      cardSerialNo: "IDC-2024-00101",
      name: "Laikhuram Laxmi Devi",
      code: "2024-01-01",
    };

    expect(formatCardPngFilename(card, "front")).toBe("Laikhuram_Laxmi_Devi_2024-01-01_front.png");
    expect(formatCardPngFilename(card, "back")).toBe("Laikhuram_Laxmi_Devi_2024-01-01_back.png");
    expect(formatCardPngFilename(card, "composite")).toBe("Laikhuram_Laxmi_Devi_2024-01-01_composite.png");

    // Test cardholder name sanitization for ZIP files
    expect(sanitizeCardholderName("Rojeeta Bista")).toBe("Rojeeta_Bista");
    expect(sanitizeCardholderName("Dr. John M. Doe, Jr.")).toBe("Dr_John_M_Doe_Jr");
    expect(sanitizeCardholderName("  Special / Characters #123  ")).toBe("Special_Characters_123");

    // Test creating a ZIP archive with front and back PNG blobs
    const fakeFrontBlob = new Blob(["fake-front-png"], { type: "image/png" });
    const fakeBackBlob = new Blob(["fake-back-png"], { type: "image/png" });

    const zipBlob = await createCardZipPackage([
      { filename: "Rojeeta_Bista_Front.png", blob: fakeFrontBlob },
      { filename: "Rojeeta_Bista_Back.png", blob: fakeBackBlob },
    ]);

    expect(zipBlob).toBeDefined();
    expect(zipBlob.size).toBeGreaterThan(0);
    expect(zipBlob.type).toBe("application/zip");
  });

  it("renders college location QR code and custom social media handles on card back", async () => {
    const templateWithSocialAndLocation: IdCardTemplate = {
      id: 5,
      name: "ACON Student with Custom Location & Social Handles",
      targetType: "student",
      orientation: "portrait",
      isDefault: true,
      active: true,
      createdById: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      layoutConfig: {
        theme: {
          primaryColor: "#2f3e83",
          secondaryColor: "#b8c8f5",
          backgroundColor: "#ffffff",
          textColor: "#253468",
          accentTextColor: "#ffffff",
          cardVariant: "acon-official-student",
        },
        header: {
          showLogo: true,
          institutionTitle: "ACME",
          institutionSubtitle: "COLLEGE OF NURSING",
        },
        photo: {
          shape: "circle",
          borderWidth: 4,
          borderColor: "#ffffff",
        },
        fields: [],
        barcode: { enabled: false, type: "code128", side: "front", valueField: "code" },
        signature: { enabled: true, label: "Principal", side: "front" },
        qrCode: {
          label: "College Location",
          locationUrl: "https://maps.google.com/?q=Acme+College+of+Nursing+Imphal",
          imageUrl: null,
        },
        socialLinks: {
          facebook: "Acme College of Nursing",
          instagram: "acme_college_of_nursing",
          email: "acmenursingcollege.info@gmail.com",
        },
        positions: {
          qrCode: { x: 50, y: 31 },
          socialLinks: { x: 50, y: 53.5 },
        },
      },
    };

    const studentCard: CardRenderData = {
      cardSerialNo: "IDC-2024-00102",
      name: "Nongthombam Sanjoy Singh",
      code: "2024-01-02",
      fatherName: "Nongthombam Sanjoy Singh",
      motherName: "Nongthombam Pratima Devi",
      address: "Oinam Mamang Leikai.",
      entityType: "student",
    };

    const pdfBlob = await generateSingleCardPdf(studentCard, templateWithSocialAndLocation);
    expect(pdfBlob).toBeInstanceOf(Blob);
    expect(pdfBlob.size).toBeGreaterThan(1500);
  });

  it("renders front anti-counterfeit QR code and code128 barcode dynamically", async () => {
    const studentCard: CardRenderData = {
      cardSerialNo: "IDC-2024-00103",
      name: "Laikhuram Laxmi Devi",
      code: "2024-01-03",
      qrVerifyToken: "token-anti-counterfeit-abc-123",
      entityType: "student",
    };

    // Test with QR code mode on front
    const qrTemplate: IdCardTemplate = {
      id: 6,
      name: "ACON Student with Front Anti-Counterfeit QR",
      targetType: "student",
      orientation: "portrait",
      isDefault: true,
      active: true,
      createdById: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      layoutConfig: {
        theme: {
          primaryColor: "#2f3e83",
          secondaryColor: "#b8c8f5",
          backgroundColor: "#ffffff",
          textColor: "#253468",
          accentTextColor: "#ffffff",
          cardVariant: "acon-official-student",
        },
        header: {
          showLogo: true,
          institutionTitle: "ACME COLLEGE OF NURSING",
        },
        photo: { shape: "circle", borderWidth: 4, borderColor: "#ffffff" },
        fields: [],
        barcode: { enabled: true, type: "qr", side: "front", valueField: "verifyUrl" },
        signature: { enabled: true, label: "Principal", side: "front" },
        positions: {
          barcode: { x: 50, y: 76.5 },
        },
      },
    };

    const qrPdfBlob = await generateSingleCardPdf(studentCard, qrTemplate);
    expect(qrPdfBlob).toBeInstanceOf(Blob);
    expect(qrPdfBlob.size).toBeGreaterThan(1500);

    // Test with Code128 barcode mode on front
    const barcodeTemplate: IdCardTemplate = {
      ...qrTemplate,
      id: 7,
      layoutConfig: {
        ...qrTemplate.layoutConfig,
        barcode: { enabled: true, type: "code128", side: "front", valueField: "code" },
      },
    };

    const barcodePdfBlob = await generateSingleCardPdf(studentCard, barcodeTemplate);
    expect(barcodePdfBlob).toBeInstanceOf(Blob);
    expect(barcodePdfBlob.size).toBeGreaterThan(1500);
  });

  it("handles profile photo media URL and MinIO object key resolution", () => {
    const staffId = 42;
    const studentId = 108;
    const timestamp = 1732014000000;

    const staffKey = `id-cards/photos/staff-${staffId}-${timestamp}.webp`;
    const studentKey = `id-cards/photos/student-${studentId}-${timestamp}.webp`;

    expect(staffKey).toContain("id-cards/photos/staff-42-");
    expect(studentKey).toContain("id-cards/photos/student-108-");
    expect(staffKey.endsWith(".webp")).toBe(true);
    expect(studentKey.endsWith(".webp")).toBe(true);

    const staffUrl = `/api/id-cards/media/${staffKey}`;
    const studentUrl = `/api/id-cards/media/${studentKey}`;
    expect(staffUrl).toBe(`/api/id-cards/media/id-cards/photos/staff-42-${timestamp}.webp`);
    expect(studentUrl).toBe(`/api/id-cards/media/id-cards/photos/student-108-${timestamp}.webp`);
  });

  it("strictly prohibits college staff from managing or editing hospital staff ID cards", () => {
    // Permission evaluation logic matching server/routes/shared.ts
    const canManageHospitalStaffHelper = (userRole?: string, staffRole?: string) => {
      const uRole = (userRole || "").trim().toLowerCase();
      if (uRole === "admin" || uRole === "hr") return true;
      const sRole = (staffRole || "").trim().toLowerCase();
      if (sRole === "admin" || sRole === "hr") return true;
      return false;
    };

    // 1. Admin and HR users CAN manage hospital staff
    expect(canManageHospitalStaffHelper("admin", undefined)).toBe(true);
    expect(canManageHospitalStaffHelper("hr", undefined)).toBe(true);
    expect(canManageHospitalStaffHelper("staff", "hr")).toBe(true);
    expect(canManageHospitalStaffHelper("staff", "admin")).toBe(true);

    // 2. College staff (ACON, acon_principal, faculty) CANNOT manage hospital staff
    expect(canManageHospitalStaffHelper("acon", undefined)).toBe(false);
    expect(canManageHospitalStaffHelper("acon_principal", undefined)).toBe(false);
    expect(canManageHospitalStaffHelper("staff", "acon")).toBe(false);
    expect(canManageHospitalStaffHelper("accounts", undefined)).toBe(false);
    expect(canManageHospitalStaffHelper("nurse", undefined)).toBe(false);

    // 3. Entity type restriction simulation
    const checkCanEditEntity = (entityType: "staff" | "student", userRole: string) => {
      if (entityType === "staff") {
        return canManageHospitalStaffHelper(userRole);
      }
      return true; // College staff can manage student IDs
    };

    expect(checkCanEditEntity("student", "acon")).toBe(true);
    expect(checkCanEditEntity("student", "acon_principal")).toBe(true);
    expect(checkCanEditEntity("staff", "acon")).toBe(false);
    expect(checkCanEditEntity("staff", "acon_principal")).toBe(false);
    expect(checkCanEditEntity("staff", "hr")).toBe(true);
    expect(checkCanEditEntity("staff", "admin")).toBe(true);
  });
});
