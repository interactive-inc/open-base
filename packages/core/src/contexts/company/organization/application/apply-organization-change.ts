import type { OpenCompanyRevisionRepository } from "@open-base/core/company/revision/interface/operations/open-company-revision-repository"
import type { OrganizationChangeRepository } from "@open-base/core/company/organization/infrastructure/repositories/organization-change.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { OrganizationChangeEntity } from "@open-base/core/company/organization/domain/entities/organization-change.entity"
import { type CompanyChangeInput } from "@open-base/core/company/revision/domain/values/company-change.value"
import {
  CompanyResourceValidationError,
  CompanyForbiddenError,
} from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { CompanyResourceWriteResult } from "@open-base/core/company/revision/domain/values/company-resource-write-result.value"

type Result =
  | CompanyResourceWriteResult
  | Readonly<{ kind: "forbidden" }>
  | Readonly<{ kind: "invalid"; error: CompanyResourceValidationError }>

type Deps = Readonly<{
  organizationChangeRepository: OrganizationChangeRepository
  companyRevisionRepository: OpenCompanyRevisionRepository
}>

type Props = Readonly<{
  reason: string
  commandId: string
  expectedRevision: number
  recordedAt: number
  evidenceReferences?: CompanyChangeInput["evidenceReferences"]
  corrections?: CompanyChangeInput["corrections"]
  resources: CompanyChangeInput["resources"]
  actor: CompanyActorValue
}>

/** 組織変更を適用する。 */
export class ApplyOrganizationChange {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<Result> {
    const aggregate = OrganizationChangeEntity.apply(props.actor, omitKeys(props, ["actor"]))

    if (aggregate instanceof CompanyForbiddenError) {
      return { kind: "forbidden" }
    }

    if (aggregate instanceof Error) {
      return { kind: "invalid", error: aggregate }
    }

    try {
      return await this.deps.organizationChangeRepository.save(
        this.deps.companyRevisionRepository.append,
        aggregate,
      )
    } catch (cause) {
      return { kind: "unavailable", cause }
    }
  }
}
