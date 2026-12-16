import "server-only";

const failures = {
  unauthenticated: { status: 401, message: "Sign in to continue." },
  forbidden: { status: 403, message: "Access denied." },
  not_found: { status: 404, message: "Resource not found." },
  unavailable: { status: 503, message: "Authorization is temporarily unavailable." },
} as const;

type AuthorizationCode = keyof typeof failures;

export function privateResponseHeaders(source?: HeadersInit) {
  const headers = new Headers(source);
  for (const name of [
    "Cache-Control",
    "Vercel-CDN-Cache-Control",
    "CDN-Cache-Control",
    "Surrogate-Control",
  ]) {
    headers.set(name, "private, no-store");
  }
  return headers;
}

export class AuthorizationError extends Error {
  constructor(readonly code: AuthorizationCode) {
    super(failures[code].message);
    this.name = "AuthorizationError";
  }
}

export async function checkAuthorization<T>(authorize: () => Promise<T>) {
  try {
    return { ok: true, value: await authorize() } as const;
  } catch (error) {
    const code =
      error instanceof AuthorizationError && Object.hasOwn(failures, error.code)
        ? error.code
        : "unavailable";
    return { ok: false, error: { code, ...failures[code] } } as const;
  }
}

/** Use inside a server action so a denied call never invokes the mutation. */
export async function withActionAuthorization<T, U>(
  authorize: () => Promise<T>,
  action: (value: T) => Promise<U>,
) {
  const result = await checkAuthorization(authorize);
  if (!result.ok) return result;
  return { ok: true, value: await action(result.value) } as const;
}

/** Run the protected handler only after its authorization guard succeeds. */
export async function withApiAuthorization<T>(
  authorize: () => Promise<T>,
  handler: (value: T) => Response | Promise<Response>,
): Promise<Response> {
  const result = await checkAuthorization(authorize);
  if (result.ok) {
    const response = await handler(result.value);
    // Some responses have immutable headers. Copy before applying the private response policy.
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: privateResponseHeaders(response.headers),
    });
  }
  const { status, ...body } = result.error;
  return Response.json(body, { status, headers: privateResponseHeaders() });
}
