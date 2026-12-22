import {
  CompanyChangeValue,
  type CompanyChangeInput,
} from "@open-base/core/company/revision/domain/values/company-change.value"
import {
  CompanyResourceValidationError,
  CompanyForbiddenError,
} from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { OfficerTermValue } from "@open-base/core/company/officer/domain/values/officer-term.value"

type OfficerChangeAction = "register" | "revise" | "void"

const changeAction = { register: "create", revise: "update", void: "delete" } as const

type Props = Readonly<{ entry: CompanyChangeValue }>

/**
 * 役員等の任期の版を一つの会社版にまとめた変更。書けるのは `officer:write` を持つ主体だけで、会社の変更資格や
 * 従業員の編集資格からは導かない。登録は最初の版、改訂は退任や訂正を含む次の版、取消は取り消す版だけを持つ。
 */
export class OfficerChangeEntity {
  readonly #entry: CompanyChangeValue
  readonly commandId: string
  readonly organizationId: string

  private constructor(props: Props) {
    this.#entry = props.entry
    this.commandId = props.entry.commandId
    this.organizationId = props.entry.organizationId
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
  ): OfficerChangeEntity | CompanyResourceValidationError | CompanyForbiddenError {
    const organizationId = change.resources[0]?.organizationId ?? ""

    if (!actor.canAccessOrganization(organizationId) || !actor.hasPermission("officer:write")) {
      return new CompanyForbiddenError()
    }

    const command = CompanyChangeValue.create({ ...change, actorAccountId: actor.accountId })

    if (command instanceof CompanyResourceValidationError) {
      return command
    }

    if (!command.matches(changeAction[action], ["officer"])) {
      return new CompanyResourceValidationError("invalid_change")
    }

    if (action === "register" && command.corrections.length > 0) {
      return new CompanyResourceValidationError("invalid_change")
    }

    for (const resource of command.resources) {
      const invalid = OfficerTermValue.validate(resource)

      if (invalid !== null) {
        return invalid
      }
    }

    return new OfficerChangeEntity({ entry: command })
  }
}
