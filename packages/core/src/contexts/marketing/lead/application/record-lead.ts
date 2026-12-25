import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { LeadRepository } from "@open-base/core/marketing/lead/infrastructure/repositories/lead.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { LeadChangeValue } from "@open-base/core/marketing/lead/domain/values/lead-change.value"
import { LeadEntity } from "@open-base/core/marketing/lead/domain/entities/lead.entity"

type Deps = Readonly<{
  leadRepository: LeadRepository
}>

type MarketingEvent = Readonly<{
  on: string
  evidence: {
    kind: "form" | "document" | "email" | "verbal" | "business_card" | "other"
    reference: string | null
  }
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  company_name: string | null
  company_name_kana?: string | null | undefined
  organization_id: string | null
  person_name: string | null
  person_id: string | null
  department: string | null
  title: string | null
  phone: string | null
  mobile_phone: string | null
  fax: string | null
  email: string | null
  email_undeliverable_on?: string | null | undefined
  address: {
    postal_code: string | null
    region: string | null
    city: string | null
    lines: string[]
  } | null
  website: string | null
  industry: string | null
  employee_count: number | null
  source: string | null
  acquired_on: string | null
  status: "new" | "working" | "nurturing" | "excluded" | "converted"
  excluded_reason:
    | "duplicate"
    | "refused"
    | "unreachable"
    | "not_target"
    | "closed"
    | "other"
    | null
  duplicate_of_id: string | null
  call_refusal: { on: string; note: string | null } | null
  fax_refusal?: { on: string; note: string | null } | null | undefined
  marketing_email: { consent: MarketingEvent | null; refusal: MarketingEvent | null } | null
  owner_employee_id: string | null
  note: string | null
  reason?: string | undefined
  key: string
  /** 担当者が今日在籍しているか。担当者を新しく指すときだけ使う。 */
  isOwnerActive: boolean
  /** 指す組織が記録されているか。組織を新しく指すときだけ使う。 */
  isOrganizationKnown: boolean
  /** 指す人物が記録されているか。人物を新しく指すときだけ使う。 */
  isPersonKnown: boolean
  /** 会社の時間帯の今日。メールが届かなかった日の上限に使う。 */
  today: string
}>

/**
 * リードの版を一つ足す。登録、訂正、状態の変更、重複の印を、どれも次の版で表す。同じ冪等キーの再送は保存済みの版を返し、
 * 内容が違えば拒否する。重複の印の付いた版では、残した方が重複でなく、断られた記録も引き継いでいることと、このリードを
 * 残した方として指すリードが無いことを確かめる。
 */
export class RecordLead {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new LeadChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      company_name: props.company_name,
      company_name_kana: props.company_name_kana,
      organization_id: props.organization_id,
      person_name: props.person_name,
      person_id: props.person_id,
      department: props.department,
      title: props.title,
      phone: props.phone,
      mobile_phone: props.mobile_phone,
      fax: props.fax,
      email: props.email,
      email_undeliverable_on: props.email_undeliverable_on,
      address: props.address,
      website: props.website,
      industry: props.industry,
      employee_count: props.employee_count,
      source: props.source,
      acquired_on: props.acquired_on,
      status: props.status,
      excluded_reason: props.excluded_reason,
      duplicate_of_id: props.duplicate_of_id,
      call_refusal: props.call_refusal,
      fax_refusal: props.fax_refusal,
      marketing_email: props.marketing_email,
      owner_employee_id: props.owner_employee_id,
      note: props.note,
      reason: props.reason,
    })

    const loaded = await this.deps.leadRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isRecordOf(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const lead = loaded.latest
      ? loaded.latest.change(command, props.today)
      : LeadEntity.open(command, props.today)

    if (lead instanceof ApplicationError) {
      return lead
    }

    const previous = loaded.latest?.version ?? null

    if (command.changesOwner(previous) && !props.isOwnerActive) {
      return new ConflictError("lead_owner_unavailable")
    }

    if (command.changesOrganization(previous) && !props.isOrganizationKnown) {
      return new ConflictError("lead_organization_unavailable")
    }

    if (command.changesPerson(previous) && !props.isPersonKnown) {
      return new ConflictError("lead_person_unavailable")
    }

    if (command.duplicate_of_id !== null) {
      const survivor = await this.deps.leadRepository.find(command.duplicate_of_id)

      if (survivor === null || survivor.isDuplicate) {
        return new ConflictError("lead_survivor_unavailable")
      }

      if (!lead.isRefusalKeptBy(survivor)) {
        return new ConflictError("lead_survivor_lacks_refusal")
      }

      if (await this.deps.leadRepository.isSurvivor(command.id)) {
        return new ConflictError("lead_referenced")
      }
    }

    return this.deps.leadRepository.save(lead, props.key)
  }
}
