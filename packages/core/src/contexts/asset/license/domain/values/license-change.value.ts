import { sourceVerificationSchema } from "@open-base/core/lib/validation/source-verification.schema"
import { z } from "zod"
import { sameJson } from "@open-base/core/lib/utils"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  unit: string
  seats: number
  renews_on: string | null
  owner_id: string
  contract: { id: string; revision: number; counterparty_id: string } | null
  action: "register" | "amend" | "end"
  reason?: string | undefined
  verification?: z.infer<typeof sourceVerificationSchema> | undefined
}>

/** 利用者が送るソフトウェアの契約の一つの版。登録、変更、終了を `action` で区別する。 */
export class LicenseChangeValue {
  /** 一つの契約で数える席数の上限。 */
  private static readonly MAX_SEATS = 100000

  private static readonly schema = z.strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    /** サービスの名前。 */
    name: z.string().trim().min(1).max(200),
    /** 契約の単位。プランの名前や、席を数える単位を書く。 */
    unit: z.string().trim().min(1).max(100),
    seats: z.number().int().min(1).max(LicenseChangeValue.MAX_SEATS),
    renews_on: z.iso
      .date()
      .refine((value) => value >= "1900-01-01", "date out of range")
      .nullable(),
    /** 契約の担当者の従業員。 */
    owner_id: z.string().regex(/^\S{1,128}$/),
    /** 参照する契約の版。契約の台帳は取引先と版で照合するので、契約の相手の取引先も持つ。 */
    contract: z
      .strictObject({
        id: z.uuid().lowercase(),
        revision: z.number().int().min(1).max(2147483647),
        counterparty_id: z.uuid().lowercase(),
      })
      .nullable(),
    action: z.enum(["register", "amend", "end"]),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(1000).optional(),
    /** この版の内容を、何で、いつ確かめたか。 */
    verification: sourceVerificationSchema.optional(),
  })

  readonly id
  readonly expected_revision
  readonly name
  readonly unit
  readonly seats
  readonly renews_on
  readonly owner_id
  readonly contract
  readonly action
  readonly reason?
  readonly verification

  constructor(props: Props) {
    const change = LicenseChangeValue.schema.parse(props)

    this.id = change.id
    this.expected_revision = change.expected_revision
    this.name = change.name
    this.unit = change.unit
    this.seats = change.seats
    this.renews_on = change.renews_on
    this.owner_id = change.owner_id
    this.contract = change.contract
    this.action = change.action
    this.reason = change.reason
    this.verification = change.verification
    Object.freeze(this.contract)
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 前の版と違う担当者を指すか。指す版だけで、担当者の在籍を確かめる。 */
  changesOwner(previous: LicenseChangeValue | null) {
    return this.action !== "end" && previous?.owner_id !== this.owner_id
  }

  /** 前の版と違う契約を新しく指すか。指す版だけで、契約が有効なことを確かめる。 */
  changesContract(previous: LicenseChangeValue | null) {
    return (
      this.action !== "end" &&
      this.contract !== null &&
      !sameJson(this.contract, previous?.contract ?? null)
    )
  }

  /** 名前、単位、席数、更新日、担当者、契約が同じか。終了の版は、これらを変えられない。 */
  hasSameTerms(other: LicenseChangeValue) {
    return (
      this.id === other.id &&
      this.name === other.name &&
      this.unit === other.unit &&
      this.seats === other.seats &&
      this.renews_on === other.renews_on &&
      this.owner_id === other.owner_id &&
      sameJson(this.contract, other.contract)
    )
  }
}
