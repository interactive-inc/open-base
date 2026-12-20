import {
  affiliationRoleCommandSchema,
  type AffiliationRoleCommand,
} from "@open-base/core/external/affiliation/domain/affiliation-command"
import { AffiliationRoleEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation-role.entity"
import type { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"
import type { AffiliationRoleRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation-role.repository"

type Context = Readonly<{
  affiliations: Pick<AffiliationRepository, "readStatus">
  roles: Pick<AffiliationRoleRepository, "load" | "isRoleTaken" | "save">
}>

/**
 * 所属に、相手側の決裁の流れでの役割の版を一つ足す。最初の版では所属が記録されていて取り消されていないことを
 * 確かめる。同じ所属で同じ役割を二つ持たない。記録した人は版を記録したアカウントで残り、自社が把握した情報として
 * 根拠と確かめた日を持つ。
 */
export async function saveAffiliationRole(
  c: Context,
  input: AffiliationRoleCommand,
  key: string,
  today: string,
) {
  const command = affiliationRoleCommandSchema.parse(input)
  const { replay, latest } = await c.roles.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const role = AffiliationRoleEntity.change(latest, command, today)
  if (typeof role === "string") return role
  if (!latest) {
    const status = await c.affiliations.readStatus(command.affiliation_id)
    if (status === null) return "affiliation_not_found"
    if (status === "voided") return "affiliation_voided"
  }
  if (
    command.status === "active" &&
    (await c.roles.isRoleTaken(command.affiliation_id, command.role, command.id))
  )
    return "affiliation_role_taken"
  return c.roles.save(role, key, [])
}
