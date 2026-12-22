import type { CompanyResourceType } from "@open-base/core/company/revision/lib/company-resource-type"
import {
  CompanyChangeValue,
  type CompanyChangeInput,
} from "@open-base/core/company/revision/domain/values/company-change.value"
import {
  CompanyResourceValidationError,
  CompanyForbiddenError,
} from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"

const resourceTypes: ReadonlyArray<CompanyResourceType> = ["account-employee-link"]

type Props = Readonly<{ entry: CompanyChangeValue }>

export class AccountLinkChangeEntity {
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

  static isValid(value: unknown): value is AccountLinkChangeEntity {
    return typeof value === "object" && value !== null && #entry in value
  }

  static plan(
    action: "create" | "update" | "delete",
    actor: CompanyActorValue,
    change: Omit<CompanyChangeInput, "actorAccountId">,
  ) {
    const organizationId = change.resources[0]?.organizationId ?? ""

    if (
      !actor.canAccessOrganization(organizationId) ||
      !actor.hasCapability("company:write") ||
      !actor.hasPermission("account_link:write")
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

    if (!command.matches(action, resourceTypes)) {
      return new CompanyResourceValidationError("invalid_change")
    }

    return new AccountLinkChangeEntity({ entry: command })
  }
}
