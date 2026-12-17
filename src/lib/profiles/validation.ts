import { z } from "zod";

const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !value.includes("\0"));
const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9]{7,15}$/);

export const profileUpdate = z
  .strictObject({
    displayName: text(100).nullable(),
    phone: phone.nullable(),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0);

export const addressInput = z.strictObject({
  label: text(60),
  recipient: text(100),
  phone,
  line1: text(200),
  line2: text(200).nullable().optional(),
  barangay: text(100).nullable().optional(),
  city: text(100),
  province: text(100),
  postalCode: z
    .string()
    .trim()
    .regex(/^[0-9]{4}$/),
});

export const addressUpdate = addressInput
  .partial()
  .refine((value) => Object.keys(value).length > 0);

export const addressId = z
  .string()
  .regex(/^[1-9][0-9]{0,18}$/)
  .transform(BigInt)
  .refine((id) => id <= BigInt("9223372036854775807"));

export type ProfileUpdate = z.infer<typeof profileUpdate>;
export type AddressInput = z.infer<typeof addressInput>;
export type AddressUpdate = z.infer<typeof addressUpdate>;
