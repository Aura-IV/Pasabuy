import { parse, requireOrigin, respond } from "@/lib/profiles/http";
import { setDefaultAddress } from "@/lib/profiles/service";
import { addressId } from "@/lib/profiles/validation";

export function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    requireOrigin(request);
    return setDefaultAddress(request.headers, parse(addressId, (await params).id));
  });
}
