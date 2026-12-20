import {
  organizationCommandSchema,
  type OrganizationCommand,
} from "@open-base/core/external/organization/domain/organization-command"
import { OrganizationEntity } from "@open-base/core/external/organization/domain/entities/organization.entity"
import type { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"

type Context = Readonly<{
  organizations: Pick<
    OrganizationRepository,
    "load" | "save" | "isCorporateNumberTaken" | "requireCorporateNumberFree" | "findByLinks"
  >
}>

/**
 * 社外の組織の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。法人番号を新しく持たせる
 * 版では、別の組織が同じ番号を持たないことを読んで確かめ、保存と同じバッチでも確かめる。外部リンクを省いた版は前の版の
 * 外部リンクを引き継ぐ。新しく持たせる外部リンクは、別の組織の最新の版が持たないことを読んで確かめ、保存の時には
 * triggerが確かめる。
 */
export async function saveOrganization(c: Context, input: OrganizationCommand, key: string) {
  const command = organizationCommandSchema.parse(input)
  const { replay, latest } = await c.organizations.load(command.id, key)
  if (replay)
    return OrganizationEntity.isSameRequest(replay.snapshot, command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const organization = OrganizationEntity.change(latest, command)
  if (typeof organization === "string") return organization
  const claimed = organization.claimedCorporateNumber(latest)
  if (claimed && (await c.organizations.isCorporateNumberTaken(command.id, claimed)))
    return "organization_corporate_number_taken"
  const links = organization.claimedLinks(latest)
  if (
    links.length > 0 &&
    (await c.organizations.findByLinks(links)).some((holder) => holder.id !== command.id)
  )
    return "organization_link_taken"
  const references = claimed
    ? [c.organizations.requireCorporateNumberFree(command.id, claimed)]
    : []
  return c.organizations.save(organization, key, references)
}
