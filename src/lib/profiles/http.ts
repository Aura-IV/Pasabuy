import "server-only";

import type { ZodType } from "zod";

import { checkAuthorization, privateResponseHeaders } from "@/lib/authorization/errors";

class InputError extends Error {
  constructor(
    readonly status: number,
    readonly fields?: Record<string, string[] | undefined>,
  ) {
    super("Invalid request.");
  }
}

export async function respond(work: () => Promise<unknown>, status = 200) {
  const result = await checkAuthorization(async () => {
    try {
      return { value: await work() };
    } catch (error) {
      if (error instanceof InputError) return { inputError: error };
      throw error;
    }
  });
  const headers = privateResponseHeaders();
  if (!result.ok) {
    const { status, ...body } = result.error;
    return Response.json(body, { status, headers });
  }
  if (result.value.inputError) {
    const { status, message, fields } = result.value.inputError;
    return Response.json({ message, fields }, { status, headers });
  }
  if (result.value.value instanceof Response) {
    const response = result.value.value;
    return new Response(response.body, {
      status: response.status,
      headers: privateResponseHeaders(response.headers),
    });
  }
  return status === 204
    ? new Response(null, { status, headers })
    : Response.json(result.value.value, { status, headers });
}

export function requireOrigin(request: Request) {
  const configured = process.env.BETTER_AUTH_URL;
  const origin = request.headers.get("origin");
  if (!configured || !origin || origin !== new URL(configured).origin) {
    throw new InputError(403);
  }
}

export function parse<T>(schema: ZodType<T>, value: unknown) {
  const result = schema.safeParse(value);
  if (!result.success) throw new InputError(400, result.error.flatten().fieldErrors);
  return result.data;
}

export async function json(request: Request): Promise<unknown> {
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json"
  ) {
    throw new InputError(415);
  }
  const reader = request.body?.getReader();
  if (!reader) throw new InputError(400);

  const decoder = new TextDecoder("utf-8", { fatal: true });
  let input = "";
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 8192) {
        await reader.cancel();
        throw new InputError(413);
      }
      input += decoder.decode(value, { stream: true });
    }
    return JSON.parse(input + decoder.decode()) as unknown;
  } catch (error) {
    if (error instanceof InputError) throw error;
    throw new InputError(400);
  } finally {
    reader.releaseLock();
  }
}
