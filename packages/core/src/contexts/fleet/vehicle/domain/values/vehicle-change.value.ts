import { sourceVerificationSchema } from "@open-base/core/lib/validation/source-verification.schema"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  registration_number: string
  kind: "automobile" | "large_motorcycle" | "standard_motorcycle" | "moped"
  name: string
  capacity: number
  home_base: string
  holding: "other" | "owned" | "leased"
  holding_reference: string | null
  inspection_expires_on: string | null
  compulsory_insurance_expires_on: string | null
  voluntary_insurance_expires_on: string | null
  status: "in_service" | "out_of_service" | "disposed"
  effective_on: string
  reason: string | null
  verification?: z.infer<typeof sourceVerificationSchema> | undefined
}>

/**
 * 利用者が送る社用車の一つの版。登録番号は自動車登録番号か車両番号を書いたまま持ち、形式を判定しない。
 * 自動車検査証の有効期間の満了の日と保険の満了の日は記録した日のまま持ち、切れているかで使用を止めない。
 * `effective_on` はこの版の内容が効く日。
 */
export class VehicleChangeValue {
  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().min(0).max(2147483646),
      registration_number: z.string().trim().min(1).max(32),
      /**
       * `automobile` は二輪の自動車以外の自動車、`large_motorcycle` は大型自動二輪車、`standard_motorcycle` は
       * 普通自動二輪車、`moped` は原動機付自転車。安全運転管理者の選任の台数の数え方（道路交通法施行規則9条の8）に
       * 使える区分だけを持ち、数えるかは判定しない。
       */
      kind: z.enum(["automobile", "large_motorcycle", "standard_motorcycle", "moped"]),
      name: z.string().trim().min(1).max(200),
      capacity: z.number().int().min(1).max(200),
      home_base: z.string().trim().min(1).max(200),
      /** 会社が車両を使う根拠。所有、リース、その他（借用など）。 */
      holding: z.enum(["owned", "leased", "other"]),
      /** 契約や台帳の外の識別子。中身を読まず、そのまま残す。 */
      holding_reference: z
        .string()
        .regex(/^[A-Za-z0-9._:-]{1,128}$/u, "opaque reference")
        .nullable(),
      inspection_expires_on: z.iso.date().nullable(),
      compulsory_insurance_expires_on: z.iso.date().nullable(),
      voluntary_insurance_expires_on: z.iso.date().nullable(),
      /** `in_service` は使用中、`out_of_service` は一時的に使わない、`disposed` は手放した。 */
      status: z.enum(["in_service", "out_of_service", "disposed"]),
      effective_on: z.iso.date(),
      /** 理由。省ける。書いたときは版に残す。 */
      reason: z.string().trim().min(1).max(1000).nullable().default(null),
      /** この版の内容を、何で、いつ確かめたか。 */
      verification: sourceVerificationSchema.optional(),
    })
    .refine((value) => value.holding === "owned" || value.holding_reference !== null, {
      message: "holding reference required",
      path: ["holding_reference"],
    })

  readonly id
  readonly expected_revision
  readonly registration_number
  readonly kind
  readonly name
  readonly capacity
  readonly home_base
  readonly holding
  readonly holding_reference
  readonly inspection_expires_on
  readonly compulsory_insurance_expires_on
  readonly voluntary_insurance_expires_on
  readonly status
  readonly effective_on
  readonly reason
  readonly verification

  constructor(props: Props) {
    const change = VehicleChangeValue.schema.parse(props)

    this.id = change.id
    this.expected_revision = change.expected_revision
    this.registration_number = change.registration_number
    this.kind = change.kind
    this.name = change.name
    this.capacity = change.capacity
    this.home_base = change.home_base
    this.holding = change.holding
    this.holding_reference = change.holding_reference
    this.inspection_expires_on = change.inspection_expires_on
    this.compulsory_insurance_expires_on = change.compulsory_insurance_expires_on
    this.voluntary_insurance_expires_on = change.voluntary_insurance_expires_on
    this.status = change.status
    this.effective_on = change.effective_on
    this.reason = change.reason
    this.verification = change.verification
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }
}
