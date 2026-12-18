import { requireVerificationInbox } from "@/lib/email/transport";
import { requireAuthDeployment } from "@/lib/auth-deployment";
import { z } from "zod";

import { mailAuth } from "@/lib/auth-http";
import { allowAuthRequest } from "@/lib/auth-throttle";
import { json, parse, requireOrigin, respond } from "@/lib/profiles/http";

const resend = z.strictObject({ email: z.string().trim().max(254).pipe(z.email()) });
const accepted = { message: "If verification is needed, a new link will be sent." };

export function POST(request: Request) {
  return respond(async () => {
    requireAuthDeployment();
    requireOrigin(request);
    const { email } = parse(resend, await json(request));
    await requireVerificationInbox(email);
    if (await allowAuthRequest("resend", email)) {
      // Use the public resend flow even when the caller has an existing session.
      await mailAuth.api.sendVerificationEmail({ body: { email } });
    }
    return accepted;
  }, 202);
}
