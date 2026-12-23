import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import type { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"
import type { OrganizationNoteRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-note.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { OrganizationNoteChangeValue } from "@open-base/core/external/organization/domain/values/organization-note-change.value"
import { OrganizationNoteEntity } from "@open-base/core/external/organization/domain/entities/organization-note.entity"

type Deps = Readonly<{
  organizationsRepository: OrganizationRepository
  departmentsRepository: OrganizationDepartmentRepository
  notesRepository: OrganizationNoteRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  organization_id: string
  department_id: string | null
  body: string
  status: "active" | "retracted"
  reason?: string | undefined
  key: string
}>

/**
 * 社外の組織か部署へのメモの版を一つ足す。最初の版では対象の組織と部署が記録されていることを確かめる。対象は
 * 最初の版から変えない。本文は監査に入れず、保存の監査は識別子と版だけを持つ。
 */
export class RecordOrganizationNote {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new OrganizationNoteChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      organization_id: props.organization_id,
      department_id: props.department_id,
      body: props.body,
      status: props.status,
      reason: props.reason,
    })

    const loaded = await this.deps.notesRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const note = loaded.latest
      ? loaded.latest.change(command)
      : OrganizationNoteEntity.open(command)

    if (note instanceof ApplicationError) {
      return note
    }

    if (!loaded.latest) {
      if (!(await this.deps.organizationsRepository.exists(props.organization_id))) {
        return new NotFoundError("organization_not_found")
      }

      if (
        props.department_id !== null &&
        !(await this.deps.departmentsRepository.exists(props.organization_id, props.department_id))
      ) {
        return new NotFoundError("department_not_found")
      }
    }

    return this.deps.notesRepository.save(note, props.key)
  }
}
