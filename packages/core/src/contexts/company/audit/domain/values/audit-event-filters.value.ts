import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { InvalidAuditQueryError } from "@open-base/core/company/audit/domain/errors"
import { bytesToBase64Url } from "@open-base/core/lib/utils"
import { z } from "zod"

const filtersSchema = z.strictObject({
  actorAccountId: z
    .custom<AccountIdValue["value"]>((value) => AccountIdValue.isValid(value))
    .optional(),
  action: z.string().optional(),
  targetType: z.string().optional(),
  targetId: z.string().optional(),
  outcome: z.enum(["succeeded", "denied", "failed"]).optional(),
  fromEpoch: z.number().int().safe().optional(),
  toEpoch: z.number().int().safe().optional(),
})

type Props = Readonly<{
  actorAccountId?: AccountIdValue["value"]
  action?: string
  targetType?: string
  targetId?: string
  outcome?: "succeeded" | "denied" | "failed"
  fromEpoch?: number
  toEpoch?: number
}>

/** 監査を絞り込む条件。期間は開始を含み、終了を含まない。 */
export class AuditEventFiltersValue {
  readonly actorAccountId: Props["actorAccountId"]
  readonly action: Props["action"]
  readonly targetType: Props["targetType"]
  readonly targetId: Props["targetId"]
  readonly outcome: Props["outcome"]
  readonly fromEpoch: Props["fromEpoch"]
  readonly toEpoch: Props["toEpoch"]

  private constructor(props: Props) {
    this.actorAccountId = props.actorAccountId
    this.action = props.action
    this.targetType = props.targetType
    this.targetId = props.targetId
    this.outcome = props.outcome
    this.fromEpoch = props.fromEpoch
    this.toEpoch = props.toEpoch
    Object.freeze(this)
  }

  static create(props: Props): AuditEventFiltersValue {
    const parsed = filtersSchema.safeParse(props)

    if (!parsed.success) {
      throw new InvalidAuditQueryError(parsed.error)
    }

    return new AuditEventFiltersValue(parsed.data)
  }

  /** ページの位置を同じ条件の続きにだけ使わせるための短い指紋。 */
  async fingerprint(): Promise<string> {
    const canonical = JSON.stringify({
      actorAccountId: this.actorAccountId ?? null,
      action: this.action ?? null,
      targetType: this.targetType ?? null,
      targetId: this.targetId ?? null,
      outcome: this.outcome ?? null,
      fromEpoch: this.fromEpoch ?? null,
      toEpoch: this.toEpoch ?? null,
    })

    const digest = new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(`open-base:audit:cursor-filters:v2\0${canonical}`),
      ),
    )

    return bytesToBase64Url(digest.slice(0, 16))
  }
}
