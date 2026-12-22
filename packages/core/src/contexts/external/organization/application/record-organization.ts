import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { OrganizationEntity } from "@open-base/core/external/organization/domain/entities/organization.entity"

type Deps = Readonly<{
  organizationsRepository: OrganizationRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  aliases: string[]
  corporate_number: string | null
  status: "active" | "inactive"
  links?: { kind: string; id: string }[] | undefined
  reason?: string | undefined
  key: string
}>

/**
 * 社外の組織の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。法人番号を新しく持たせる
 * 版では、別の組織が同じ番号を持たないことを読んで確かめ、保存と同じバッチでも確かめる。外部リンクを省いた版は前の版の
 * 外部リンクを引き継ぐ。新しく持たせる外部リンクは、別の組織の最新の版が持たないことを読んで確かめ、保存の時には
 * triggerが確かめる。
 */
export class RecordOrganization {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.organizationsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      return OrganizationEntity.isSameRequest(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const organization = OrganizationEntity.change(latest, omitKeys(props, ["key"]))

    if (organization instanceof ApplicationError) {
      return organization
    }

    const claimed = organization.claimedCorporateNumber(latest)

    if (
      claimed &&
      (await this.deps.organizationsRepository.isCorporateNumberTaken(props.id, claimed))
    ) {
      return new ConflictError("organization_corporate_number_taken")
    }

    const links = organization.claimedLinks(latest)

    if (
      links.length > 0 &&
      (await this.deps.organizationsRepository.findByLinks(links)).some(
        (holder) => holder.id !== props.id,
      )
    ) {
      return new ConflictError("organization_link_taken")
    }

    const references = claimed
      ? [this.deps.organizationsRepository.requireCorporateNumberFree(props.id, claimed)]
      : []

    return this.deps.organizationsRepository.save(organization, props.key, references)
  }
}
