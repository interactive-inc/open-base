import {
  organizationNoteCommandSchema,
  type OrganizationNoteCommand,
} from "@open-base/core/external/organization/domain/organization-command"
import { OrganizationNoteEntity } from "@open-base/core/external/organization/domain/entities/organization-note.entity"
import type { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import type { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"
import type { OrganizationNoteRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-note.repository"

type Context = Readonly<{
  organizations: Pick<OrganizationRepository, "exists">
  departments: Pick<OrganizationDepartmentRepository, "exists">
  notes: Pick<OrganizationNoteRepository, "load" | "save">
}>

/**
 * 社外の組織か部署へのメモの版を一つ足す。最初の版では対象の組織と部署が記録されていることを確かめる。対象は
 * 最初の版から変えない。本文は監査に入れず、保存の監査は識別子と版だけを持つ。
 */
export async function saveOrganizationNote(
  c: Context,
  input: OrganizationNoteCommand,
  key: string,
) {
  const command = organizationNoteCommandSchema.parse(input)
  const { replay, latest } = await c.notes.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const note = OrganizationNoteEntity.change(latest, command)
  if (typeof note === "string") return note
  if (!latest) {
    if (!(await c.organizations.exists(command.organization_id))) return "organization_not_found"
    if (
      command.department_id !== null &&
      !(await c.departments.exists(command.organization_id, command.department_id))
    )
      return "department_not_found"
  }
  return c.notes.save(note, key, [])
}
