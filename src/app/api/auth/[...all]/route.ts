import { toNextJsHandler } from "better-auth/next-js";

import { auth } from "@/lib/auth";
import { requireAuthDeployment } from "@/lib/auth-deployment";
import { respond } from "@/lib/profiles/http";

const handlers = toNextJsHandler(auth);

export function GET(request: Request) {
  return respond(async () => {
    requireAuthDeployment();
    return handlers.GET(request);
  });
}

export function POST(request: Request) {
  return respond(async () => {
    requireAuthDeployment();
    return handlers.POST(request);
  });
}
