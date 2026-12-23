import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"
import type { AffiliationRoleRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation-role.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AffiliationRoleChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-role-change.value"
import { AffiliationRoleEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation-role.entity"

type Deps = Readonly<{
  affiliationsRepository: AffiliationRepository
  rolesRepository: AffiliationRoleRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  affiliation_id: string
  role: "drafter" | "approver" | "influencer" | "user"
  evidence: "other" | "document" | "meeting" | "business_card" | "self_reported" | "inferred"
  checked_on: string
  status: "active" | "retracted"
  reason?: string | undefined
  key: string
  today: string
}>

/**
 * 所属に、相手側の決裁の流れでの役割の版を一つ足す。最初の版では所属が記録されていて取り消されていないことを
 * 確かめる。同じ所属で同じ役割を二つ持たない。記録した人は版を記録したアカウントで残り、自社が把握した情報として
 * 根拠と確かめた日を持つ。
 */
export class RecordAffiliationRole {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new AffiliationRoleChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      affiliation_id: props.affiliation_id,
      role: props.role,
      evidence: props.evidence,
      checked_on: props.checked_on,
      status: props.status,
      reason: props.reason,
    })

    const loaded = await this.deps.rolesRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const role = loaded.latest
      ? loaded.latest.change(command, props.today)
      : AffiliationRoleEntity.open(command, props.today)

    if (role instanceof ApplicationError) {
      return role
    }

    if (!loaded.latest) {
      const status = await this.deps.affiliationsRepository.readStatus(props.affiliation_id)

      if (status === null) {
        return new NotFoundError("affiliation_not_found")
      }

      if (status === "voided") {
        return new ConflictError("affiliation_voided")
      }
    }

    if (
      props.status === "active" &&
      (await this.deps.rolesRepository.isRoleTaken(props.affiliation_id, props.role, props.id))
    ) {
      return new ConflictError("affiliation_role_taken")
    }

    return this.deps.rolesRepository.save(role, props.key)
  }
}
