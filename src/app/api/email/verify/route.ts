import { requireAuthDeployment } from "@/lib/auth-deployment";
import { z } from "zod";

import { allowAuthRequest } from "@/lib/auth-throttle";
import { verifyMailbox } from "@/lib/auth-verification";
import { json, parse, requireOrigin, respond } from "@/lib/profiles/http";

const verification = z.strictObject({
  token: z
    .string()
    .max(4096)
    .regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/),
});

export function POST(request: Request) {
  return respond(async () => {
    requireAuthDeployment();
    requireOrigin(request);
    const { token } = parse(verification, await json(request));
    if (!(await allowAuthRequest("verify"))) {
      return Response.json({ message: "Too many attempts. Try again later." }, { status: 429 });
    }

    try {
      await verifyMailbox(token);
    } catch {
      return Response.json(
        {
          message: "This link could not be used. Request a new verification email and try again.",
        },
        { status: 400 },
      );
    }
    return { message: "Email verified. Sign in to continue." };
  });
}
