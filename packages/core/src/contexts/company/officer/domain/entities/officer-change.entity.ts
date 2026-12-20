import {
  CompanyChangeValue,
  type CompanyChangeInput,
} from "@open-base/core/company/revision/domain/values/company-change.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { validateOfficerTerm } from "@open-base/core/company/officer/domain/policies/validate-officer-term.policy"

export type OfficerChangeAction = "register" | "revise" | "void"

const changeAction = { register: "create", revise: "update", void: "delete" } as const

/**
 * 役員等の任期の版を一つの会社版にまとめた変更。書けるのは `officer:write` を持つ主体だけで、会社の変更資格や
 * 従業員の編集資格からは導かない。登録は最初の版、改訂は退任や訂正を含む次の版、取消は取り消す版だけを持つ。
 */
export class OfficerChangeEntity {
  readonly #entry: CompanyChangeValue
  readonly commandId: string
  readonly organizationId: string

  private constructor(entry: CompanyChangeValue) {
    this.#entry = entry
    this.commandId = entry.commandId
    this.organizationId = entry.organizationId
    Object.freeze(this)
  }

  get entry() {
    return this.#entry
  }

  static isValid(value: unknown): value is OfficerChangeEntity {
    return typeof value === "object" && value !== null && #entry in value
  }

  static plan(
    action: OfficerChangeAction,
    actor: CompanyActorValue,
    change: Omit<CompanyChangeInput, "actorAccountId">,
  ): OfficerChangeEntity | CompanyResourceValidationError | "forbidden" {
    const organizationId = change.resources[0]?.organizationId ?? ""
    if (!actor.canAccessOrganization(organizationId) || !actor.hasPermission("officer:write"))
      return "forbidden"
    const command = CompanyChangeValue.create({ ...change, actorAccountId: actor.accountId })
    if (command instanceof CompanyResourceValidationError) return command
    if (!command.matches(changeAction[action], ["officer"]))
      return new CompanyResourceValidationError("invalid_change")
    if (action === "register" && command.corrections.length > 0)
      return new CompanyResourceValidationError("invalid_change")
    for (const resource of command.resources) {
      const invalid = validateOfficerTerm(resource)
      if (invalid !== null) return invalid
    }
    return new OfficerChangeEntity(command)
  }
}
