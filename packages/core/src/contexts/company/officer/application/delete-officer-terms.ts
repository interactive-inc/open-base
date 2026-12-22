import { CompanyForbiddenError } from "@open-base/core/company/kernel/domain/errors"
import type { OpenCompanyRevisionRepository } from "@open-base/core/company/revision/interface/operations/open-company-revision-repository"
import type { OfficerChangeRepository } from "@open-base/core/company/officer/infrastructure/repositories/officer-change.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { OfficerChangeEntity } from "@open-base/core/company/officer/domain/entities/officer-change.entity"
import type { CompanyChangeInput } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { CompanyResourceWriteResult } from "@open-base/core/company/revision/domain/values/company-resource-write-result.value"

type Result =
  | CompanyResourceWriteResult
  | Readonly<{ kind: "forbidden" }>
  | Readonly<{ kind: "invalid"; error: CompanyResourceValidationError }>

type Deps = Readonly<{
  officerChangeRepository: OfficerChangeRepository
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

/**
 * 誤って登録した役員等の任期を取り消す版を記録する。権限と任期の規則を保存の前に確かめ、会社版の競合、同じ冪等キーの再送、
 * 参照先の不在は保存する側の結果をそのまま返す。
 */
export class DeleteOfficerTerms {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<Result> {
    const aggregate = OfficerChangeEntity.plan("void", props.actor, omitKeys(props, ["actor"]))

    if (aggregate instanceof CompanyForbiddenError) {
      return { kind: "forbidden" }
    }

    if (aggregate instanceof Error) {
      return { kind: "invalid", error: aggregate }
    }

    try {
      return await this.deps.officerChangeRepository.save(
        this.deps.companyRevisionRepository.append,
        aggregate,
      )
    } catch (cause) {
      return { kind: "unavailable", cause }
    }
  }
}
