import { requireAuthDeployment } from "@/lib/auth-deployment";
import { isAPIError } from "better-auth/api";

import { auth } from "@/lib/auth";
import { allowAuthRequest } from "@/lib/auth-throttle";
import { json, parse, requireOrigin, respond } from "@/lib/profiles/http";
import { loginSchema } from "@/lib/validations/auth";

export function POST(request: Request) {
  return respond(async () => {
    requireAuthDeployment();
    requireOrigin(request);
    const { email, password } = parse(loginSchema, await json(request));
    if (!(await allowAuthRequest("login", email))) {
      return Response.json({ message: "Too many attempts. Try again later." }, { status: 429 });
    }

    try {
      const { headers } = await auth.api.signInEmail({
        body: { email, password },
        headers: request.headers,
        returnHeaders: true,
      });
      return Response.json({ ok: true }, { headers });
    } catch (error) {
      if (!isAPIError(error) || ![401, 403].includes(error.statusCode)) throw error;
      return Response.json(
        {
          message: "Unable to sign in. Check your credentials and verify your email.",
        },
        { status: 401 },
      );
    }
  });
}
