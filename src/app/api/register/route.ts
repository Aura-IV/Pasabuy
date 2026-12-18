import { requireVerificationInbox } from "@/lib/email/transport";
import { requireAuthDeployment } from "@/lib/auth-deployment";
import { mailAuth } from "@/lib/auth-http";
import { allowAuthRequest } from "@/lib/auth-throttle";
import { json, parse, requireOrigin, respond } from "@/lib/profiles/http";
import { registerSchema } from "@/lib/validations/auth";

const accepted = { message: "If verification is needed, check your inbox or request a new link." };

export function POST(request: Request) {
  return respond(async () => {
    requireAuthDeployment();
    requireOrigin(request);
    const { name, email, password } = parse(registerSchema, await json(request));
    await requireVerificationInbox(email);
    if (!(await allowAuthRequest("register", email))) return accepted;

    await mailAuth.api.signUpEmail({
      body: { name, email, password },
      headers: request.headers,
    });
    return accepted;
  }, 202);
}
