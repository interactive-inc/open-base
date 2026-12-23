import { CompanyForbiddenError } from "@open-base/core/company/kernel/domain/errors"
import type { CompanyChangeRepository } from "@open-base/core/company/change/infrastructure/repositories/company-change.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { OfficerChangeEntity } from "@open-base/core/company/change/domain/entities/officer-change.entity"
import type { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { CompanyResourceWriteResult } from "@open-base/core/company/revision/domain/values/company-resource-write-result.value"
import type { EvidenceReference } from "@open-base/core/company/revision/domain/values/evidence-reference.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

type Result =
  | CompanyResourceWriteResult
  | Readonly<{ kind: "forbidden" }>
  | Readonly<{ kind: "invalid"; error: CompanyResourceValidationError }>

type Deps = Readonly<{
  companyChangeRepository: CompanyChangeRepository
}>

type Props = Readonly<{
  reason: string
  commandId: string
  expectedRevision: number
  recordedAt: number
  evidenceReferences?: ReadonlyArray<EvidenceReference>
  corrections?: ReadonlyArray<CompanyResourceCorrection>
  resources: ReadonlyArray<CompanyResourceDraft>
  actor: CompanyActorValue
}>

/**
 * 役員等の任期の次の版を記録する。退任、予定の日の変更、訂正する版と証拠を添えた訂正を含む。権限と任期の規則を保存の前に確かめ、会社版の競合、同じ冪等キーの再送、
 * 参照先の不在は保存する側の結果をそのまま返す。
 */
export class UpdateOfficerTerms {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<Result> {
    const aggregate = OfficerChangeEntity.plan("revise", props.actor, omitKeys(props, ["actor"]))

    if (aggregate instanceof CompanyForbiddenError) {
      return { kind: "forbidden" }
    }

    if (aggregate instanceof Error) {
      return { kind: "invalid", error: aggregate }
    }

    try {
      return await this.deps.companyChangeRepository.save(aggregate)
    } catch (cause) {
      return { kind: "unavailable", cause }
    }
  }
}
