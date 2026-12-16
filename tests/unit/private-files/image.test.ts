import sharp from "sharp";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { MAX_EVIDENCE_BYTES, validateEvidenceImage } from "@/lib/private-files/image";

vi.mock("server-only", () => ({}));

function body(bytes: Uint8Array, filename = "receipt.png", mimeType = "image/png") {
  return {
    filename,
    mimeType,
    stream: new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    }),
  };
}

describe("private evidence image validation", () => {
  let png: Buffer;
  const source = () =>
    sharp({ create: { width: 4, height: 3, channels: 3, background: "#2255aa" } });

  beforeAll(async () => {
    png = await source().png().toBuffer();
  });

  it.each([
    ["jpeg", "jpg", "image/jpeg"],
    ["png", "png", "image/png"],
    ["webp", "webp", "image/webp"],
  ] as const)("normalizes %s into a decodable image", async (format, extension, mime) => {
    const input = await source().toFormat(format).toBuffer();
    const result = await validateEvidenceImage(body(input, `receipt.${extension}`, mime));
    expect(result).toMatchObject({ extension, mimeType: mime });
    expect(await sharp(result.bytes).metadata()).toMatchObject({ width: 4, height: 3, format });
  });

  it("rejects an empty stream", async () => {
    await expect(validateEvidenceImage(body(Buffer.alloc(0)))).rejects.toMatchObject({
      code: "invalid_file",
    });
  });

  it("enforces the actual streamed byte limit across chunks", async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(MAX_EVIDENCE_BYTES));
        controller.enqueue(new Uint8Array(1));
        controller.close();
      },
    });
    await expect(
      validateEvidenceImage({ filename: "receipt.png", mimeType: "image/png", stream }),
    ).rejects.toMatchObject({ code: "too_large" });
  });

  it("times out a stalled body, rejects concurrent excess, and releases both slots", async () => {
    vi.useFakeTimers();
    try {
      const cancel = vi.fn(() => new Promise<void>(() => {}));
      const startStalled = () =>
        validateEvidenceImage({
          filename: "receipt.png",
          mimeType: "image/png",
          stream: new ReadableStream({ cancel }),
        });
      const first = expect(startStalled()).rejects.toMatchObject({ code: "upload_timeout" });
      const second = expect(startStalled()).rejects.toMatchObject({ code: "upload_timeout" });
      await expect(validateEvidenceImage(body(png))).rejects.toMatchObject({ code: "unavailable" });
      await vi.advanceTimersByTimeAsync(10_000);
      await Promise.all([first, second]);
      expect(cancel).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
    await expect(validateEvidenceImage(body(png))).resolves.toMatchObject({ extension: "png" });
  });

  it("preserves WebP decoded pixels and avoids JPEG chroma subsampling", async () => {
    const raw = Buffer.from([253, 8, 15, 2, 254, 9, 8, 25, 253, 241, 240, 16]);
    const webp = await sharp(raw, { raw: { width: 2, height: 2, channels: 3 } })
      .webp({ lossless: true })
      .toBuffer();
    const webpResult = await validateEvidenceImage(body(webp, "receipt.webp", "image/webp"));
    expect(await sharp(webpResult.bytes).raw().toBuffer()).toEqual(raw);

    const jpeg = await source().jpeg().toBuffer();
    const jpegResult = await validateEvidenceImage(body(jpeg, "receipt.jpg", "image/jpeg"));
    expect((await sharp(jpegResult.bytes).metadata()).chromaSubsampling).toBe("4:4:4");
  });

  it("sets a native processing timeout before encoding", async () => {
    const timeout = vi.spyOn(sharp.prototype, "timeout");
    try {
      await validateEvidenceImage(body(png));
      expect(timeout).toHaveBeenCalledExactlyOnceWith({ seconds: 5 });
    } finally {
      timeout.mockRestore();
    }
  });

  it("rejects output that grew beyond the byte limit during normalization", async () => {
    const width = 1200;
    const height = 1200;
    const pixels = Buffer.alloc(width * height * 3);
    let state = 12345;
    for (let i = 0; i < pixels.length; i++) {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      pixels[i] = state >>> 24;
    }
    const compressed = await sharp(pixels, { raw: { width, height, channels: 3 } })
      .webp({ quality: 70 })
      .toBuffer();
    expect(compressed.length).toBeLessThan(MAX_EVIDENCE_BYTES);
    await expect(
      validateEvidenceImage(body(compressed, "receipt.webp", "image/webp")),
    ).rejects.toMatchObject({ code: "too_large" });
  });

  it.each([
    ["receipt.svg", "image/svg+xml"],
    ["receipt.html", "text/html"],
    ["receipt.pdf", "application/pdf"],
    ["receipt.exe", "image/png"],
    ["receipt.zip", "image/png"],
    ["receipt.jpg", "image/jpeg"],
    ["../receipt.png", "image/png"],
    ["a\\receipt.png", "image/png"],
    ["a\r\nb.png", "image/png"],
  ])("rejects unsupported, mismatched or unsafe claims for %j", async (filename, mime) => {
    await expect(validateEvidenceImage(body(png, filename, mime))).rejects.toMatchObject({
      code: "invalid_file",
    });
  });

  it("rejects a malformed PNG with a valid header", async () => {
    await expect(validateEvidenceImage(body(png.subarray(0, 36)))).rejects.toMatchObject({
      code: "invalid_file",
    });
  });

  it("rejects an excessive dimension", async () => {
    const input = await sharp({
      create: { width: 4097, height: 1, channels: 3, background: "#000" },
    })
      .png()
      .toBuffer();
    await expect(validateEvidenceImage(body(input))).rejects.toMatchObject({
      code: "invalid_file",
    });
  });

  it("rejects an excessive decoded pixel count", async () => {
    const input = await sharp({
      create: { width: 3000, height: 3000, channels: 3, background: "#000" },
    })
      .png()
      .toBuffer();
    await expect(validateEvidenceImage(body(input))).rejects.toMatchObject({
      code: "invalid_file",
    });
  });

  it("drops input metadata and appended bytes when encoding", async () => {
    const original = await source().jpeg().withMetadata().toBuffer();
    const marker = Buffer.from("SYNTHETIC_TRAILING_BYTES");
    const image = await validateEvidenceImage(
      body(Buffer.concat([original, marker]), "receipt.jpg", "image/jpeg"),
    );
    expect((await sharp(image.bytes).metadata()).exif).toBeUndefined();
    expect(image.bytes.includes(marker)).toBe(false);
  });
});
