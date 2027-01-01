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
  partial_won_yen?: number | null | undefined
  owner_employee_id: string | null
  organization_unit_id: string | null
  /** 商談に関わる社外の人物。先頭が主な相手。 */
  stakeholders: ReadonlyArray<Readonly<{ person_id: string; role: string | null }>>
  /** 元になったリード。省いた版は前の版のものを引き継ぎ、null で外す。 */
  lead_id?: string | null | undefined
  /** きっかけになったキャンペーン。省いた版は前の版のものを引き継ぎ、null で外す。 */
  campaign_id?: string | null | undefined
  /** 商談が始まった日。省いた版は前の版のものを引き継ぎ、null で外す。 */
  opened_on?: string | null | undefined
  /** 商談の説明。省いた版は前の版のものを引き継ぎ、null で外す。 */
  description?: string | null | undefined
  /** 取り消した商談か。省いた版は前の版の状態のままにする。 */
  status?: "active" | "cancelled" | undefined
  loss_reason?: string | undefined
  reason?: string | undefined
  key: string
  /** 会社の暦日。 */
  today: string
  /** 取引先が利用中で、今日、顧客の役割が有効か。取引先が無ければ使わない。 */
  isCustomerActive: boolean
  /** 担当の従業員が今日在籍しているか。担当を変えるときだけ使う。 */
  isOwnerActive: boolean
  /** 担当の部署が今日あるか。部署を変えるときだけ使う。 */
  isOrganizationUnitActive: boolean
  /** 関係者の人物が全て記録されているか。 */
  areStakeholdersKnown: boolean
  /** リードが記録されているか。リードを書いた版だけで使う。 */
  isLeadKnown: boolean
  /** キャンペーンが記録されているか。キャンペーンを書いた版だけで使う。 */
  isCampaignKnown: boolean
}>

/**
 * 商談の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。段階は最新の版を読んで確かめる。
 * 取引先が利用中かは、取引先を決めるときと、失注でない段階へ移すときと、失注でない商談を取り消しから戻すときに確かめる。
 * 担当の従業員と部署は変えるときだけ確かめるので、退職した人や無くなった部署が担当の商談も、ほかの項目を直せる。リードと
 * キャンペーンは、書いた版でだけ記録があることを確かめる。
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
      partial_won_yen: props.partial_won_yen,
      owner_employee_id: props.owner_employee_id,
      organization_unit_id: props.organization_unit_id,
      stakeholders: props.stakeholders,
      lead_id: props.lead_id,
      campaign_id: props.campaign_id,
      opened_on: props.opened_on,
      description: props.description,
      status: props.status,
      loss_reason: props.loss_reason,
      reason: props.reason,
    })

    const loaded = await this.deps.opportunityRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isRecordOf(command, loaded.beforeReplay)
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

    if (typeof props.opened_on === "string" && props.opened_on > props.today) {
      return new ConflictError("opportunity_opened_in_future")
    }

    if (typeof props.lead_id === "string" && !props.isLeadKnown) {
      return new ConflictError("opportunity_lead_unavailable")
    }

    if (typeof props.campaign_id === "string" && !props.isCampaignKnown) {
      return new ConflictError("opportunity_campaign_unavailable")
    }

    return this.deps.opportunityRepository.save(opportunity, props.key)
  }
}
