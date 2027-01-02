import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import type { OrganizationRegistrationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-registration.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"
import { OrganizationEntity } from "@open-base/core/external/organization/domain/entities/organization.entity"

type Deps = Readonly<{
  organizationsRepository: OrganizationRepository
  registrationsRepository: OrganizationRegistrationRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  name_kana?: string | null | undefined
  aliases: string[]
  corporate_number: string | null
  status: "active" | "inactive"
  links?: { kind: string; id: string }[] | undefined
  website?: string | null | undefined
  region?: string | null | undefined
  industry?: string | null | undefined
  employee_count?: number | null | undefined
  capital_yen?: number | null | undefined
  established_year?: number | null | undefined
  representative_name?: string | null | undefined
  annual_revenue_yen?: number | null | undefined
  fiscal_year_end_month?: number | null | undefined
  reason?: string | undefined
  verification?:
    | {
        evidence: "registry" | "document" | "self_reported" | "website" | "business_card" | "other"
        checked_on: string
      }
    | undefined
  key: string
  /** 会社の今日。確かめた日が今日より後の版を断る。 */
  today: string
}>

/**
 * 社外の組織の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。版を足さなかった登録に使った
 * 冪等キーも、受付を読んで拒否する。法人番号を新しく持たせる版では、別の組織が同じ番号を持たないことを読んで確かめる。
 * 外部リンク、ウェブサイトや業種など、省いた項目は前の版の値を引き継ぐ。新しく持たせる外部リンクは、別の組織の最新の版が
 * 持たないことを読んで確かめ、保存の時にはtriggerが確かめる。
 */
export class RecordOrganization {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new OrganizationChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      name_kana: props.name_kana,
      aliases: props.aliases,
      corporate_number: props.corporate_number,
      status: props.status,
      links: props.links,
      website: props.website,
      region: props.region,
      industry: props.industry,
      employee_count: props.employee_count,
      capital_yen: props.capital_yen,
      established_year: props.established_year,
      representative_name: props.representative_name,
      annual_revenue_yen: props.annual_revenue_yen,
      fiscal_year_end_month: props.fiscal_year_end_month,
      reason: props.reason,
      verification: props.verification,
    })

    const loaded = await this.deps.organizationsRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isRecordOf(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (await this.deps.registrationsRepository.find(props.key)) {
      return new ConflictError("idempotency_key_reused")
    }

    const organization = loaded.latest
      ? loaded.latest.change(command)
      : OrganizationEntity.open(command)

    if (organization instanceof ApplicationError) {
      return organization
    }

    if (command.verification && command.verification.checked_on > props.today) {
      return new ConflictError("organization_checked_in_future")
    }

    const claimed = organization.claimedCorporateNumber(loaded.latest)

    if (
      claimed &&
      (await this.deps.organizationsRepository.isCorporateNumberTaken(props.id, claimed))
    ) {
      return new ConflictError("organization_corporate_number_taken")
    }

    const links = organization.claimedLinks(loaded.latest)

    if (
      links.length > 0 &&
      (await this.deps.organizationsRepository.findByLinks(links)).some(
        (holder) => holder.id !== props.id,
      )
    ) {
      return new ConflictError("organization_link_taken")
    }

    return this.deps.organizationsRepository.save(organization, props.key)
  }
}
