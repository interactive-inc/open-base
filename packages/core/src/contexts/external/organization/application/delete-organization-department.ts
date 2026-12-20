import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"

type Context = Readonly<{ departments: Pick<OrganizationDepartmentRepository, "delete"> }>

/** 合成側が他の業務の公開操作から用意する。 */
export type DepartmentDeletionPreparation = Readonly<{
  /** 所属と連絡先のどの版もこの部署を指していないことを確かめる文。 */
  unreferenced: (departmentId: string) => readonly D1PreparedStatement[]
}>

/**
 * 社外の組織の部署を全ての版ごと消す。廃止した部署も誤って作った部署も消せる。指定の組織の部署でなければ無い部署として
 * 扱う。別の部署のどの版かが親か統合先として指す部署と、メモ、所属、連絡先が指す部署は消さない。読んだ最新の版を前提に
 * し、消したことは監査に残す。再送は無い部署として返す。
 */
export async function deleteOrganizationDepartment(
  c: Context,
  input: CatalogDeletionCommand,
  organizationId: string,
  preparation: DepartmentDeletionPreparation,
) {
  const command = catalogDeletionCommandSchema.parse(input)
  const result = await c.departments.delete(
    command,
    organizationId,
    preparation.unreferenced(command.id),
  )
  if (result === "catalog_record_unavailable") return "department_not_found"
  if (result === "catalog_revision_conflict") return "department_revision_conflict"
  if (typeof result === "string") return "department_referenced"
  return result
}
