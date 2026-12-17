import { json, parse, requireOrigin, respond } from "@/lib/profiles/http";
import { getProfile, updateProfile } from "@/lib/profiles/service";
import { profileUpdate } from "@/lib/profiles/validation";

export function GET(request: Request) {
  return respond(() => getProfile(request.headers));
}

export function PATCH(request: Request) {
  return respond(async () => {
    requireOrigin(request);
    return updateProfile(request.headers, parse(profileUpdate, await json(request)));
  });
}
