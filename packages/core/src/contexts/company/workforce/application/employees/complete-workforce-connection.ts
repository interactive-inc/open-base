import type { WorkforceConnectionCompletionRepository } from "@open-base/core/company/workforce/infrastructure/repositories/employee/workforce-connection-completion.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { WorkforceConnectionCompletionEntity } from "@open-base/core/company/workforce/domain/entities/workforce-connection-completion.entity"
import { CompanyForbiddenError } from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

type Deps = Readonly<{
  workforceConnectionCompletionRepository: WorkforceConnectionCompletionRepository
}>

type Props = Readonly<{
  reason: string
  commandId: string
  actor: CompanyActorValue
  now: Date
}>

/** 全件の接続を確かめた会社管理者が、接続の完了を一度だけ記録する。 */
export class CompleteWorkforceConnection {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (
      !props.actor.canAccessOrganization(COMPANY_DEFAULT_ORGANIZATION_ID) ||
      !props.actor.hasCapability("company:admin")
    ) {
      return new CompanyForbiddenError()
    }

    const completion = WorkforceConnectionCompletionEntity.create({
      ...omitKeys(props, ["actor", "now"]),
      organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
      actorAccountId: props.actor.accountId,
      recordedAt: props.now.getTime(),
    })

    if (completion instanceof Error) {
      return completion
    }

    return this.deps.workforceConnectionCompletionRepository.complete(completion)
  }
}
