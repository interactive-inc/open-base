import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import type { OrganizationRelationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-relation.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { OrganizationRelationChangeValue } from "@open-base/core/external/organization/domain/values/organization-relation-change.value"
import { OrganizationRelationEntity } from "@open-base/core/external/organization/domain/entities/organization-relation.entity"

type Deps = Readonly<{
  organizationsRepository: OrganizationRepository
  relationsRepository: OrganizationRelationRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  from_organization_id: string
  to_organization_id: string
  kind: "member_of" | "parent_of" | "branch_of"
  starts_on: string | null
  ends_on: string | null
  note: string | null
  key: string
}>

/**
 * 組織どうしの関係の版を一つ足す。最初の版では二つの組織が記録されていることを確かめる。同じ組と種類の関係は、期間を重ね
 * ない。同時に届いた重なりは、triggerが後の方を断る。親は一つに限らず、親をたどって元に戻ることも断らない。株式を持ち合う
 * 会社があるため。
 */
export class RecordOrganizationRelation {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new OrganizationRelationChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      from_organization_id: props.from_organization_id,
      to_organization_id: props.to_organization_id,
      kind: props.kind,
      starts_on: props.starts_on,
      ends_on: props.ends_on,
      note: props.note,
    })

    const loaded = await this.deps.relationsRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const relation = loaded.latest
      ? loaded.latest.change(command)
      : OrganizationRelationEntity.open(command)

    if (relation instanceof ApplicationError) {
      return relation
    }

    if (!loaded.latest) {
      if (!(await this.deps.organizationsRepository.exists(props.from_organization_id))) {
        return new ConflictError("organization_relation_from_unavailable")
      }

      if (!(await this.deps.organizationsRepository.exists(props.to_organization_id))) {
        return new ConflictError("organization_relation_to_unavailable")
      }
    }

    if (await this.deps.relationsRepository.isOverlapping(command)) {
      return new ConflictError("organization_relation_overlap")
    }

    return this.deps.relationsRepository.save(relation, props.key)
  }
}
