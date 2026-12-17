import { json, parse, requireOrigin, respond } from "@/lib/profiles/http";
import { createAddress, listAddresses } from "@/lib/profiles/service";
import { addressInput } from "@/lib/profiles/validation";

export function GET(request: Request) {
  return respond(() => listAddresses(request.headers));
}

export function POST(request: Request) {
  return respond(async () => {
    requireOrigin(request);
    return createAddress(request.headers, parse(addressInput, await json(request)));
  }, 201);
}
