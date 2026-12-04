import path from "node:path";
import { lookup as mimeLookup } from "mime-types";
import sharp from "sharp";
import { uploadToMinio, getFromMinio, deleteFromMinio } from "./minio.ts";

export const IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/tiff",
  "image/avif",
  "image/bmp",
];

/**
 * Checks if a file is an image and converts it into compressed WebP format.
 * Non-image files (PDFs, DOCX, ZIPs, SVGs) are preserved in their native format.
 */
export async function optimizeImageIfApplicable(file: File): Promise<{
  buffer: Buffer;
  mimeType: string;
  isWebpConverted: boolean;
}> {
  const rawBuffer = Buffer.from(await file.arrayBuffer());
  const ext = path.extname(file.name).toLowerCase();
  const isImage =
    IMAGE_MIME_TYPES.includes(file.type) ||
    /\.(jpe?g|png|gif|tiff?|avif|bmp)$/i.test(ext);

  // Preserve vector SVGs and non-image document formats
  if (!isImage || file.type === "image/svg+xml" || ext === ".svg") {
    return {
      buffer: rawBuffer,
      mimeType: file.type || (mimeLookup(ext) as string) || "application/octet-stream",
      isWebpConverted: false,
    };
  }

  try {
    const webpBuffer = await sharp(rawBuffer)
      .rotate() // Auto-orient based on EXIF tags
      .resize({
        width: 2400,
        height: 2400,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 82, effort: 4 })
      .toBuffer();

    return {
      buffer: webpBuffer,
      mimeType: "image/webp",
      isWebpConverted: true,
    };
  } catch (err) {
    console.warn(
      `[Image Optimization Warning] Could not convert "${file.name}" to WebP, saving original:`,
      err
    );
    return {
      buffer: rawBuffer,
      mimeType: file.type || "application/octet-stream",
      isWebpConverted: false,
    };
  }
}

/**
 * Save an uploaded leave supporting document file to MinIO.
 * Images are automatically converted and saved as space-saving WebP.
 * Returns the object key stored in the DB (e.g. `leave-docs/LV-20260222-document.webp` or `...document.pdf`).
 */
export async function saveLeaveDocument(file: File, requestNo: string): Promise<string> {
  const { buffer, mimeType, isWebpConverted } = await optimizeImageIfApplicable(file);

  let safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  if (isWebpConverted) {
    const parsed = path.parse(safeName);
    safeName = `${parsed.name}.webp`;
  }
  const objectKey = `leave-docs/${requestNo}-${safeName}`;

  await uploadToMinio(buffer, objectKey, mimeType);
  return objectKey;
}

/**
 * Save an uploaded student document to MinIO.
 * Images (certificates, ID cards, photos) are automatically converted and saved as space-saving WebP.
 * Returns the object key stored in the DB (e.g. `student-docs/STU-12-certificate-mark_sheet.webp` or `...pdf`).
 */
export async function saveStudentDocument(
  file: File,
  studentId: number | string,
  docType: string
): Promise<string> {
  const { buffer, mimeType, isWebpConverted } = await optimizeImageIfApplicable(file);

  let safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  if (isWebpConverted) {
    const parsed = path.parse(safeName);
    safeName = `${parsed.name}.webp`;
  }
  const safeDocType = docType.replace(/[^a-zA-Z0-9._-]/g, "_");
  const timestamp = Date.now();
  const objectKey = `student-docs/STU-${studentId}-${safeDocType}-${timestamp}-${safeName}`;

  await uploadToMinio(buffer, objectKey, mimeType);
  return objectKey;
}

/**
 * Save a converted SOP PDF buffer to MinIO.
 * Returns the object key stored in the DB (e.g. `sops/SOP-MED-001-1733140000-Medication_Storage.pdf`).
 */
export async function saveSopPdf(
  pdfBuffer: Buffer,
  sopNumber: string,
  originalFileName: string
): Promise<string> {
  const sanitized = originalFileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const parsed = path.parse(sanitized);
  const safeBase = (parsed.name || "sop-document").slice(0, 80);
  const safeNumber = sopNumber.replace(/[^a-zA-Z0-9._-]/g, "_");
  const objectKey = `sops/${safeNumber}-${Date.now()}-${safeBase}.pdf`;

  await uploadToMinio(pdfBuffer, objectKey, "application/pdf");
  return objectKey;
}

/**
 * Retrieve a readable stream for any stored document directly from MinIO.
 */
export async function getDocumentStream(objectKey: string): Promise<{
  stream: NodeJS.ReadableStream;
  mimeType: string;
  filename: string;
} | null> {
  const filename = path.basename(objectKey);
  const ext = path.extname(filename).toLowerCase();
  const mimeType = (mimeLookup(ext) as string | false) || "application/octet-stream";

  try {
    const minioStream = await getFromMinio(objectKey);
    return {
      stream: minioStream,
      mimeType,
      filename,
    };
  } catch (err: any) {
    if (err?.code === "NoSuchKey" || err?.name === "NoSuchKey") {
      console.warn(`[MinIO] Document not found: "${objectKey}"`);
    } else {
      console.error(`[MinIO] Failed to retrieve document "${objectKey}":`, err);
    }
    return null;
  }
}

/**
 * Alias for retrieving leave document stream.
 */
export const getLeaveDocumentStream = getDocumentStream;

/**
 * Delete a document from MinIO.
 */
export async function deleteDocument(objectKey: string): Promise<void> {
  await deleteFromMinio(objectKey);
}

/**
 * Alias for deleting leave document.
 */
export const deleteLeaveDocument = deleteDocument;

/**
 * Save an ID card profile photo (auto-crops/resizes to portrait aspect ratio)
 */
export async function saveProfilePhoto(
  file: File,
  entityType: "staff" | "student",
  id: string | number
): Promise<string> {
  const rawBuffer = Buffer.from(await file.arrayBuffer());
  const meta = await sharp(rawBuffer).metadata();
  const isSquare = meta.width && meta.height && Math.abs(meta.width - meta.height) <= 30;

  let pipeline = sharp(rawBuffer).rotate();
  if (isSquare) {
    pipeline = pipeline.resize({
      width: 600,
      height: 600,
      fit: "cover",
    });
  } else {
    pipeline = pipeline.resize({
      width: 600,
      height: 750,
      fit: "cover",
      position: "center",
    });
  }
  const optimizedBuffer = await pipeline.webp({ quality: 88 }).toBuffer();

  const objectKey = `id-cards/photos/${entityType}-${id}-${Date.now()}.webp`;
  await uploadToMinio(optimizedBuffer, objectKey, "image/webp");
  return objectKey;
}

/**
 * Save an authorized signature image (preserves transparency PNG/WebP)
 */
export async function saveSignatureImage(
  file: File,
  identifier: string
): Promise<string> {
  const rawBuffer = Buffer.from(await file.arrayBuffer());
  const optimizedBuffer = await sharp(rawBuffer)
    .rotate()
    .resize({
      width: 600,
      height: 250,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 90 })
    .toBuffer();

  const cleanId = identifier.replace(/[^a-zA-Z0-9_-]/g, "_");
  const objectKey = `id-cards/signatures/${cleanId}-${Date.now()}.webp`;
  await uploadToMinio(optimizedBuffer, objectKey, "image/webp");
  return objectKey;
}

/**
 * Save an ID card background template image (front or back side)
 */
export async function saveCardBackgroundTemplate(
  file: File,
  templateId: string | number,
  side: "front" | "back"
): Promise<string> {
  const rawBuffer = Buffer.from(await file.arrayBuffer());
  const optimizedBuffer = await sharp(rawBuffer)
    .rotate()
    .resize({
      width: 1200,
      height: 1900,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 92 })
    .toBuffer();

  const objectKey = `id-cards/templates/${templateId}-${side}-${Date.now()}.webp`;
  await uploadToMinio(optimizedBuffer, objectKey, "image/webp");
  return objectKey;
}

/**
 * Save an ID card QR code image (e.g. for College Location)
 */
export async function saveCardQrCodeImage(
  file: File,
  templateId: string | number
): Promise<string> {
  const rawBuffer = Buffer.from(await file.arrayBuffer());
  const optimizedBuffer = await sharp(rawBuffer)
    .rotate()
    .resize({
      width: 800,
      height: 800,
      fit: "inside",
      withoutEnlargement: true,
    })
    .png()
    .toBuffer();

  const objectKey = `id-cards/templates/${templateId}-qr-${Date.now()}.png`;
  await uploadToMinio(optimizedBuffer, objectKey, "image/png");
  return objectKey;
}

