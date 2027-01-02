import { sourceVerificationSchema } from "@open-base/core/lib/validation/source-verification.schema"
import { z } from "zod"

const text = (max: number) => z.string().trim().min(1).max(max)

/** 社用車の一つの版。版0で登録し、手放すときは `status` を `disposed` にした版を足す。 */
export const vehicleInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    /** 自動車登録番号か車両番号。書いたまま持ち、形式を見ない。 */
    registration_number: text(32),
    kind: z.enum(["automobile", "large_motorcycle", "standard_motorcycle", "moped"]),
    name: text(200),
    /** 乗車定員。 */
    capacity: z.number().int().min(1).max(200),
    /** 使用の本拠。 */
    home_base: text(200),
    holding: z.enum(["owned", "leased", "other"]),
    /** リースなどの契約の、台帳の外の識別子。所有のほかは省けない。 */
    holding_reference: z
      .string()
      .regex(/^[A-Za-z0-9._:-]{1,128}$/u)
      .nullable(),
    inspection_expires_on: z.iso.date().nullable(),
    compulsory_insurance_expires_on: z.iso.date().nullable(),
    voluntary_insurance_expires_on: z.iso.date().nullable(),
    status: z.enum(["in_service", "out_of_service", "disposed"]),
    effective_on: z.iso.date(),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: text(1000).nullable().default(null),
    /** この版の内容を、何で、いつ確かめたか。省くと確かめていない版になる。前の版からは引き継がない。 */
    verification: sourceVerificationSchema.optional(),
  })
  .refine((value) => value.holding === "owned" || value.holding_reference !== null, {
    message: "holding reference required",
    path: ["holding_reference"],
  })
