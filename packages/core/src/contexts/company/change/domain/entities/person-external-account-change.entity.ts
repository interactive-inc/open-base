import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import {
  CompanyResourceValidationError,
  CompanyForbiddenError,
} from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

/** 利用者が送った変更。記録する人は、送られた値ではなく認証した主体から決める。 */
type CompanyChangeRequest = Readonly<{
  commandId: string
  expectedRevision: number
  reason: string
  recordedAt: number
  resources: ReadonlyArray<CompanyResourceDraft>
}>

type Props = Readonly<{ entry: CompanyChangeValue }>

export class PersonExternalAccountChangeEntity {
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

  /** 登録、変更、取消は、どれも従業員の基本情報を直す資格で行う。人を増やしたり消したりはしないため。 */
  static apply(actor: CompanyActorValue, change: CompanyChangeRequest) {
    const organizationId = change.resources[0]?.organizationId ?? ""

    if (
      !actor.canAccessOrganization(organizationId) ||
      !actor.hasPermission("employee:write:basic")
    ) {
      return new CompanyForbiddenError()
    }

    const command = CompanyChangeValue.create({
      ...change,
      actorAccountId: actor.accountId,
    })

    if (command instanceof CompanyResourceValidationError) {
      return command
    }

    if (command.resources.some((resource) => resource.type !== "person-external-account")) {
      return new CompanyResourceValidationError("invalid_change")
    }

    return new PersonExternalAccountChangeEntity({ entry: command })
  }
}
