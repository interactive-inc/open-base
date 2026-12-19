import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import type { CompanyResourceType } from "@open-base/core/company/revision/domain/catalogs/company-resource-type.catalog"

export type ResourceHead = Readonly<{ type: CompanyResourceType; id: string; revision: number }>

/** 一社の一つのコマンドが確定する、分割できない台帳の一版。 */
export class CompanyRevisionEntity {
  readonly #change: CompanyChangeValue
  readonly organizationId: string
  readonly commandId: string
  readonly revision: number

  private constructor(change: CompanyChangeValue) {
    this.#change = change
    this.organizationId = change.organizationId
    this.commandId = change.commandId
    this.revision = change.expectedRevision + 1
    Object.freeze(this)
  }

  static isValid(value: unknown): value is CompanyRevisionEntity {
    return typeof value === "object" && value !== null && #change in value
  }

  static create(input: CompanyChangeValue) {
    if (!CompanyChangeValue.isValid(input) || !Number.isSafeInteger(input.expectedRevision + 1))
      return new CompanyResourceValidationError("invalid_change")
    return new CompanyRevisionEntity(input)
  }

  get change() {
    return this.#change
  }

  /** 同一の資源を一度の訂正で複数回改訂するときも、版の飛び越しを許さない。 */
  conflict(heads: readonly ResourceHead[]) {
    const revisions = new Map(
      heads.map((head) => [JSON.stringify([head.type, head.id]), head.revision]),
    )
    for (const { type, id, revision } of this.#change.resources) {
      const key = JSON.stringify([type, id])
      const actualRevision = revisions.get(key) ?? 0
      if (revision !== actualRevision + 1)
        return { kind: "resource_conflict" as const, type, id, actualRevision }
      revisions.set(key, revision)
    }
    return null
  }
}
