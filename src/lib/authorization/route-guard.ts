import "server-only";

import { AuthorizationError, checkAuthorization, privateResponseHeaders } from "./errors";
import type { createAuthorization } from "./index";
import { isIssuedActor } from "./session";
import type { Role } from "./types";

type PageRule = { path: string; roles?: readonly Role[] };
type PageAuthorization = Pick<ReturnType<typeof createAuthorization>, "requireActiveAccount">;

const within = (path: string, root: string) => path === root || path.startsWith(`${root}/`);

export function createPageGuards(protectedPages: readonly PageRule[]) {
  const publicRoots = ["/login", "/register", "/api", "/marketplace", "/_next"];
  const uniquePaths = new Set<string>();
  const rules = protectedPages.map((rule) => {
    if (
      !/^\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$(?![\s\S])/.test(rule.path) ||
      publicRoots.some((root) => within(rule.path, root)) ||
      uniquePaths.has(rule.path)
    ) {
      throw new Error("Invalid protected page policy.");
    }
    uniquePaths.add(rule.path);
    return { path: rule.path, roles: rule.roles && [...rule.roles] };
  });

  function match(pathname: string) {
    if (!/^\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*\/?$(?![\s\S])/i.test(pathname)) return [];
    const normalized = pathname.toLowerCase();
    return rules.filter(({ path }) => within(normalized, path));
  }

  return {
    /** Adapter for Next.js Proxy. A positive cookie hint conveys no authority. */
    preflight(request: Request, hasSessionHint: () => boolean): Response | undefined {
      if (
        (request.method !== "GET" && request.method !== "HEAD") ||
        !match(new URL(request.url).pathname).length ||
        hasSessionHint()
      ) {
        return undefined;
      }
      // Fixed relative target. Never use caller-supplied redirect parameters or origins.
      return new Response(null, {
        status: 307,
        headers: privateResponseHeaders({ Location: "/login" }),
      });
    },

    /** Call from the protected leaf page with the registered application pathname. */
    authorizePage(pathname: string, authorization: PageAuthorization) {
      return checkAuthorization(async () => {
        const matchedRules = match(pathname);
        if (!matchedRules.length) throw new AuthorizationError("forbidden");
        const actor = await authorization.requireActiveAccount();
        if (
          !isIssuedActor(actor) ||
          matchedRules.some(({ roles }) => roles && !roles.includes(actor.role))
        ) {
          throw new AuthorizationError("forbidden");
        }
        return actor;
      });
    },
  };
}
