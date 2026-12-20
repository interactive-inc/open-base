import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"

type Context = Readonly<{ organizations: Pick<OrganizationRepository, "delete"> }>

/** 合成側が他の業務の公開操作から用意する。 */
export type OrganizationDeletionPreparation = Readonly<{
  /** 所属、連絡先、取引先、問い合わせ、個人情報の請求、株主名簿のどの版もこの組織を指していないことを確かめる文。 */
  unreferenced: (organizationId: string) => readonly D1PreparedStatement[]
}>

/**
 * 社外の組織を全ての版ごと消す。組織は危険度の低い記録なので、利用停止の組織も誤って登録した組織も消せる。部署、メモ、
 * 他の業務の記録が指している組織は消さず、指す側を先に消すまで断る。読んだ最新の版を前提にし、消したことは監査に残す。
 * 外部リンクの写しと登録の受付も消えるので、同じ冪等キーで登録を送り直すと新しい組織として扱う。再送は無い組織として
 * 返す。
 */
export async function deleteOrganization(
  c: Context,
  input: CatalogDeletionCommand,
  preparation: OrganizationDeletionPreparation,
) {
  const command = catalogDeletionCommandSchema.parse(input)
  const result = await c.organizations.delete(command, preparation.unreferenced(command.id))
  if (result === "catalog_record_unavailable") return "organization_not_found"
  if (result === "catalog_revision_conflict") return "organization_revision_conflict"
  if (typeof result === "string") return "organization_referenced"
  return result
}
