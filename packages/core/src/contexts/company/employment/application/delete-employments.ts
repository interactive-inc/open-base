import type { OpenCompanyRevisionRepository } from "@open-base/core/company/revision/interface/operations/open-company-revision-repository"
import type { EmploymentChangeRepository } from "@open-base/core/company/employment/infrastructure/repositories/employment-change.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { EmploymentChangeEntity } from "@open-base/core/company/employment/domain/entities/employment-change.entity"
import { type CompanyChangeInput } from "@open-base/core/company/revision/domain/values/company-change.value"
import {
  CompanyResourceValidationError,
  CompanyForbiddenError,
} from "@open-base/core/company/kernel/domain/errors"
import type { EmploymentActor } from "@open-base/core/company/employment/domain/values/employment-actor.value"
import type { CompanyResourceWriteResult } from "@open-base/core/company/revision/domain/values/company-resource-write-result.value"

type Result =
  | CompanyResourceWriteResult
  | Readonly<{ kind: "forbidden" }>
  | Readonly<{ kind: "invalid"; error: CompanyResourceValidationError }>

type Deps = Readonly<{
  employmentChangeRepository: EmploymentChangeRepository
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
  actor: EmploymentActor
}>

/** 雇用契約を削除する。 */
export class DeleteEmployments {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<Result> {
    const aggregate = EmploymentChangeEntity.plan("delete", props.actor, omitKeys(props, ["actor"]))

    if (aggregate instanceof CompanyForbiddenError) {
      return { kind: "forbidden" }
    }

    if (aggregate instanceof Error) {
      return { kind: "invalid", error: aggregate }
    }

    try {
      return await this.deps.employmentChangeRepository.save(
        this.deps.companyRevisionRepository.append,
        aggregate,
      )
    } catch (cause) {
      return { kind: "unavailable", cause }
    }
  }
}
