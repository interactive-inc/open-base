import {
  affiliationCommandSchema,
  type AffiliationCommand,
} from "@open-base/core/external/affiliation/domain/affiliation-command"
import { AffiliationEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation.entity"
import {
  checkPersonAffiliations,
  isWithinDepartment,
} from "@open-base/core/external/affiliation/domain/policies/check-affiliation-periods.policy"
import type { HalfOpenPeriod } from "@open-base/core/lib/period/half-open-period"
import type { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"

type Context = Readonly<{
  affiliations: Pick<AffiliationRepository, "load" | "readOfPerson" | "save">
}>

/** 合成側が人物と組織の公開操作から用意する。所属は人物と組織のcontextを直接読まない。 */
export type AffiliationPreparation = Readonly<{
  /** 人物が記録されているか。 */
  isKnownPerson: (personId: string) => Promise<boolean>
  /** 組織が記録されているか。 */
  isKnownOrganization: (organizationId: string) => Promise<boolean>
  /** 組織の部署が存在した期間と、読んだ部署の版。部署がその組織に無ければ null。 */
  readDepartmentPeriods: (
    organizationId: string,
    departmentId: string,
  ) => Promise<Readonly<{ revision: number; periods: ReadonlyArray<HalfOpenPeriod> }> | null>
  /** 人物が記録されていることを、保存と同じバッチで確かめる文。 */
  requireKnownPerson: (personId: string) => D1PreparedStatement
  /** 組織が記録されていることを、保存と同じバッチで確かめる文。 */
  requireKnownOrganization: (organizationId: string) => D1PreparedStatement
  /** 読んだ部署の版が保存の時にも最新であることを、保存と同じバッチで確かめる文。 */
  requireDepartmentRevision: (
    organizationId: string,
    departmentId: string,
    revision: number,
  ) => D1PreparedStatement
}>

/**
 * 所属の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。最初の版では人物と組織が記録
 * されていることを確かめる。部署を指す所属は、部署の期間に含まれることを部署の公開操作で読み、読んだ部署の版を保存と
 * 同じバッチで確かめる。人物の所属をすべて読んで、同じ組織と部署の期間の重なりと異動先を確かめ、同時の保存はtrigger
 * が後の方を取り消す。人物と組織の版は変えない。
 */
export async function saveAffiliation(
  c: Context,
  input: AffiliationCommand,
  key: string,
  preparation: AffiliationPreparation,
) {
  const command = affiliationCommandSchema.parse(input)
  const { replay, latest } = await c.affiliations.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const affiliation = AffiliationEntity.change(latest, command)
  if (typeof affiliation === "string") return affiliation
  const references: D1PreparedStatement[] = []
  if (!latest) {
    if (!(await preparation.isKnownPerson(command.person_id))) return "person_not_found"
    if (!(await preparation.isKnownOrganization(command.organization_id)))
      return "organization_not_found"
    references.push(
      preparation.requireKnownPerson(command.person_id),
      preparation.requireKnownOrganization(command.organization_id),
    )
  }
  if (command.department_id !== null && command.status === "active") {
    const department = await preparation.readDepartmentPeriods(
      command.organization_id,
      command.department_id,
    )
    if (!department) return "department_not_found"
    if (!isWithinDepartment(command, department.periods))
      return "affiliation_department_period_uncovered"
    references.push(
      preparation.requireDepartmentRevision(
        command.organization_id,
        command.department_id,
        department.revision,
      ),
    )
  }
  const affiliations = await c.affiliations.readOfPerson(command.person_id)
  if (affiliations === "overflow") return "affiliation_limit"
  const failure = checkPersonAffiliations(command, affiliations)
  if (failure) return failure
  return c.affiliations.save(affiliation, key, references)
}
