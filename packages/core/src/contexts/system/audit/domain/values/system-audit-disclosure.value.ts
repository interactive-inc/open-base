import { type SystemAuditDisclosurePolicyEntity } from "@open-base/core/system/audit/domain/entities/system-audit-disclosure-policy.entity"
import { SystemAuditDisclosureError } from "@open-base/core/system/audit/domain/errors"

/** 開示の可否を項目ごとに決められる列。並びは伏せた項目を返す順になる。 */
const allFields = Object.freeze([
  "actor_account_id",
  "target_id",
  "reason_code",
  "authorization_json",
  "before_json",
  "after_json",
  "metadata_json",
] as const)

type Field = (typeof allFields)[number]

type Props = Readonly<{ fields: ReadonlyArray<Field>; targetTypes: ReadonlyArray<string> | null }>

/** 全体とAccountの開示条件を共に満たす項目・対象だけを公開する。 */
export class SystemAuditDisclosureValue {
  readonly fields: ReadonlyArray<Field>
  readonly targetTypes: ReadonlyArray<string> | null

  private constructor(props: Props) {
    this.fields = Object.freeze([...props.fields])
    this.targetTypes = props.targetTypes === null ? null : Object.freeze([...props.targetTypes])
    Object.freeze(this)
  }

  /** 開示条件が一つも無いときの範囲。全ての項目と対象を見せる。 */
  static unrestricted(): SystemAuditDisclosureValue {
    return new SystemAuditDisclosureValue({ fields: allFields, targetTypes: null })
  }

  /** この範囲では値を伏せる項目。 */
  get redactedFields(): ReadonlyArray<Field> {
    return allFields.filter((field) => !this.fields.includes(field))
  }

  static evaluate(
    input: Readonly<{
      policies: ReadonlyArray<SystemAuditDisclosurePolicyEntity>
      accountId: string
      purpose: string | null
      at: Date
    }>,
  ): SystemAuditDisclosureValue | SystemAuditDisclosureError {
    if (!Number.isSafeInteger(input.at.getTime()) || input.at.getTime() < 0) {
      return new SystemAuditDisclosureError("invalid")
    }

    let fields: ReadonlyArray<Field> = allFields
    let targetTypes: ReadonlyArray<string> | null = null
    const scopes = new Set<string>()

    for (const policy of input.policies) {
      if ((policy.scope !== "*" && policy.scope !== input.accountId) || scopes.has(policy.scope)) {
        return new SystemAuditDisclosureError("unavailable")
      }

      scopes.add(policy.scope)

      if (Date.parse(policy.recordedAt) > input.at.getTime()) {
        return new SystemAuditDisclosureError("forbidden")
      }

      if (!policy.enabled) {
        continue
      }

      if (
        (policy.expiresAt !== null && input.at.getTime() >= Date.parse(policy.expiresAt)) ||
        (policy.allowedPurposes !== null &&
          (input.purpose === null || !policy.allowedPurposes.includes(input.purpose)))
      ) {
        return new SystemAuditDisclosureError("forbidden")
      }

      fields = fields.filter((field) => policy.allowedFields.includes(field))

      if (policy.allowedTargetTypes !== null) {
        targetTypes =
          targetTypes === null
            ? policy.allowedTargetTypes
            : targetTypes.filter((target) => policy.allowedTargetTypes?.includes(target))
      }
    }

    return new SystemAuditDisclosureValue({ fields, targetTypes })
  }
}
