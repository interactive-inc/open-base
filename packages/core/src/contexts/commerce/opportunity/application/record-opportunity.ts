import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"
import type { OpportunityStageRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity-stage.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpportunityEntity } from "@open-base/core/commerce/opportunity/domain/entities/opportunity.entity"
import { OpportunityChangeValue } from "@open-base/core/commerce/opportunity/domain/values/opportunity-change.value"

type Deps = Readonly<{
  opportunityRepository: OpportunityRepository
  opportunityStageRepository: OpportunityStageRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  customer_id: string | null
  stage_id: string
  close_on: string | null
  amount_yen?: number | null | undefined
  owner_employee_id: string | null
  organization_unit_id: string | null
  /** 商談に関わる社外の人物。先頭が主な相手。 */
  stakeholders: ReadonlyArray<Readonly<{ person_id: string; role: string | null }>>
  loss_reason?: string | undefined
  reason?: string | undefined
  key: string
  /** 取引先が利用中で、今日、顧客の役割が有効か。取引先が無ければ使わない。 */
  isCustomerActive: boolean
  /** 担当の従業員が今日在籍しているか。担当を変えるときだけ使う。 */
  isOwnerActive: boolean
  /** 担当の部署が今日あるか。部署を変えるときだけ使う。 */
  isOrganizationUnitActive: boolean
  /** 関係者の人物が全て記録されているか。 */
  areStakeholdersKnown: boolean
}>

/**
 * 商談の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。段階は最新の版を読んで確かめる。
 * 取引先が利用中かは、取引先を決めるときと、失注でない段階へ移すときに確かめる。担当の従業員と部署は変えるときだけ
 * 確かめるので、退職した人や無くなった部署が担当の商談も、ほかの項目を直せる。
 */
export class RecordOpportunity {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new OpportunityChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      customer_id: props.customer_id,
      stage_id: props.stage_id,
      close_on: props.close_on,
      amount_yen: props.amount_yen ?? null,
      owner_employee_id: props.owner_employee_id,
      organization_unit_id: props.organization_unit_id,
      stakeholders: props.stakeholders,
      loss_reason: props.loss_reason,
      reason: props.reason,
    })

    const loaded = await this.deps.opportunityRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("opportunity_revision_conflict")
    }

    const stage = await this.deps.opportunityStageRepository.latest(props.stage_id)

    if (stage === null) {
      return new ConflictError("opportunity_stage_unavailable")
    }

    const opportunity = loaded.latest
      ? loaded.latest.change(command, stage)
      : OpportunityEntity.open(command, stage)

    if (opportunity instanceof ApplicationError) {
      return opportunity
    }

    const previous = loaded.latest?.version ?? null

    if (command.needsActiveCustomer(previous, stage.version) && !props.isCustomerActive) {
      return new ConflictError("opportunity_customer_unavailable")
    }

    if (command.changesOwner(previous) && !props.isOwnerActive) {
      return new ConflictError("opportunity_owner_unavailable")
    }

    if (command.changesOrganizationUnit(previous) && !props.isOrganizationUnitActive) {
      return new ConflictError("opportunity_organization_unavailable")
    }

    if (!props.areStakeholdersKnown) {
      return new ConflictError("opportunity_stakeholder_unavailable")
    }

    return this.deps.opportunityRepository.save(opportunity, props.key)
  }
}
