import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import type { CompanyResourceType } from "@open-base/core/company/revision/lib/company-resource-type"

export type ResourceHead = Readonly<{ type: CompanyResourceType; id: string; revision: number }>

type Props = Readonly<{ change: CompanyChangeValue }>

/** 一社の一つのコマンドが確定する、分割できない台帳の一版。 */
export class CompanyRevisionEntity {
  readonly #change: CompanyChangeValue
  readonly organizationId: string
  readonly commandId: string
  readonly revision: number

  private constructor(props: Props) {
    this.#change = props.change
    this.organizationId = props.change.organizationId
    this.commandId = props.change.commandId
    this.revision = props.change.expectedRevision + 1
    Object.freeze(this)
  }

  static isValid(value: unknown): value is CompanyRevisionEntity {
    return typeof value === "object" && value !== null && #change in value
  }

  static create(input: CompanyChangeValue) {
    if (!CompanyChangeValue.isValid(input) || !Number.isSafeInteger(input.expectedRevision + 1)) {
      return new CompanyResourceValidationError("invalid_change")
    }

    return new CompanyRevisionEntity({ change: input })
  }

  get change() {
    return this.#change
  }

  /** 同一の資源を一度の訂正で複数回改訂するときも、版の飛び越しを許さない。 */
  conflict(heads: readonly ResourceHead[]) {
    const revisions = new Map(
      heads.map((head) => [JSON.stringify([head.type, head.id]), head.revision]),
    )

    for (const item of this.#change.resources) {
      const key = JSON.stringify([item.type, item.id])
      const actualRevision = revisions.get(key) ?? 0

      if (item.revision !== actualRevision + 1) {
        return { kind: "resource_conflict" as const, type: item.type, id: item.id, actualRevision }
      }

      revisions.set(key, item.revision)
    }

    return null
  }
}
