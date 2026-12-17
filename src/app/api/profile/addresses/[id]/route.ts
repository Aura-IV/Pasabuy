import { json, parse, requireOrigin, respond } from "@/lib/profiles/http";
import { deleteAddress, getAddress, updateAddress } from "@/lib/profiles/service";
import { addressId, addressUpdate } from "@/lib/profiles/validation";

type Context = { params: Promise<{ id: string }> };

export function GET(request: Request, { params }: Context) {
  return respond(async () => getAddress(request.headers, parse(addressId, (await params).id)));
}

export function PATCH(request: Request, { params }: Context) {
  return respond(async () => {
    requireOrigin(request);
    return updateAddress(
      request.headers,
      parse(addressId, (await params).id),
      parse(addressUpdate, await json(request)),
    );
  });
}

export function DELETE(request: Request, { params }: Context) {
  return respond(async () => {
    requireOrigin(request);
    await deleteAddress(request.headers, parse(addressId, (await params).id));
  }, 204);
}
