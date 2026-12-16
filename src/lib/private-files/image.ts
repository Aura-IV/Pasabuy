import "server-only";

import sharp from "sharp";

import { PrivateFileError, type EvidenceImage, type UploadBody } from "./contracts";

export const MAX_EVIDENCE_BYTES = 2 * 1024 * 1024;
const MAX_DIMENSION = 4096;
const MAX_PIXELS = 8_000_000;
const BODY_TIMEOUT_MS = 10_000;
const PROCESS_TIMEOUT_SECONDS = 5;
const MAX_CONCURRENT_IMAGES = 2;
let imagesInProgress = 0;

const formats = {
  "image/jpeg": { extensions: ["jpg", "jpeg"], extension: "jpg", codec: "jpeg" },
  "image/png": { extensions: ["png"], extension: "png", codec: "png" },
  "image/webp": { extensions: ["webp"], extension: "webp", codec: "webp" },
} as const;

function matchesSignature(bytes: Buffer, codec: string): boolean {
  switch (codec) {
    case "jpeg":
      return bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    case "png":
      return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    case "webp":
      return bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
    default:
      return false;
  }
}

async function readBounded(stream: UploadBody["stream"]): Promise<Buffer> {
  const reader = stream.getReader();
  const buffer = Buffer.alloc(MAX_EVIDENCE_BYTES);
  let size = 0;
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    void reader.cancel().catch(() => {});
  }, BODY_TIMEOUT_MS);
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (timedOut) throw new PrivateFileError("upload_timeout");
      if (done) return buffer.subarray(0, size);
      if (value.byteLength > MAX_EVIDENCE_BYTES - size) {
        // Cancellation can stall for a caller-controlled stream. The size check has already failed.
        void reader.cancel().catch(() => {});
        throw new PrivateFileError("too_large");
      }
      buffer.set(value, size);
      size += value.byteLength;
    }
  } finally {
    clearTimeout(timeout);
    reader.releaseLock();
  }
}

export async function validateEvidenceImage(body: UploadBody): Promise<EvidenceImage> {
  if (
    !/^[a-z0-9][a-z0-9 _.-]{0,94}\.[a-z0-9]{2,4}$/i.test(body.filename) ||
    body.filename.includes("..") ||
    !Object.hasOwn(formats, body.mimeType)
  ) {
    throw new PrivateFileError("invalid_file");
  }
  const mimeType = body.mimeType as keyof typeof formats;
  const { extensions, extension, codec } = formats[mimeType];
  const claimedExtension = body.filename.split(".").pop()?.toLowerCase();
  if (!extensions.some((allowed) => allowed === claimedExtension)) {
    throw new PrivateFileError("invalid_file");
  }

  if (imagesInProgress >= MAX_CONCURRENT_IMAGES) throw new PrivateFileError("unavailable");
  imagesInProgress++;

  try {
    const bytes = await readBounded(body.stream);
    if (!matchesSignature(bytes, codec)) throw new PrivateFileError("invalid_file");

    const image = sharp(bytes, { failOn: "warning", limitInputPixels: MAX_PIXELS });
    const { width, height, format, pages } = await image.metadata();
    if (
      format !== codec ||
      !width ||
      !height ||
      width > MAX_DIMENSION ||
      height > MAX_DIMENSION ||
      (pages ?? 1) !== 1
    ) {
      throw new PrivateFileError("invalid_file");
    }
    const oriented = image.autoOrient().timeout({ seconds: PROCESS_TIMEOUT_SECONDS });
    if (codec === "jpeg") oriented.jpeg({ quality: 95, chromaSubsampling: "4:4:4" });
    else if (codec === "webp") oriented.webp({ lossless: true });
    else oriented.png();

    const normalized = await oriented.toBuffer();
    if (normalized.length > MAX_EVIDENCE_BYTES) throw new PrivateFileError("too_large");
    return { bytes: normalized, mimeType, extension };
  } catch (error) {
    if (error instanceof PrivateFileError) throw error;
    throw new PrivateFileError("invalid_file");
  } finally {
    imagesInProgress--;
  }
}
