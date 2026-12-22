import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ReadDepartmentPeriods } from "@open-base/core/external/organization/interface/queries/read-department-periods"
import type { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import type { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { AffiliationEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation.entity"
import { CheckAffiliationPeriodsService } from "@open-base/core/external/affiliation/domain/services/check-affiliation-periods.service"

const checkAffiliationPeriodsService = new CheckAffiliationPeriodsService()

type Deps = Readonly<{
  affiliationsRepository: AffiliationRepository
  isKnownPerson: IsKnownPerson
  isKnownOrganization: IsKnownOrganization
  readDepartmentPeriods: ReadDepartmentPeriods
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  person_id: string
  organization_id: string
  department_id: string | null
  title: string | null
  starts_on: string
  ends_on: string | null
  ending: { type: "left" } | { type: "transferred"; next_id: string } | { type: "unknown" } | null
  status: "active" | "voided"
  reason?: string | undefined
  key: string
}>

/**
 * 所属の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。最初の版では人物と組織が記録
 * されていることを確かめる。部署を指す所属は、部署の期間に含まれることも確かめる。人物の所属をすべて読んで、同じ組織と
 * 部署の期間の重なりと異動先を確かめ、同時の保存はtriggerが後の方を取り消す。人物と組織の版は変えない。
 */
export class RecordAffiliation {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.affiliationsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const affiliation = AffiliationEntity.change(latest, omitKeys(props, ["key"]))

    if (affiliation instanceof ApplicationError) {
      return affiliation
    }

    if (!latest) {
      if (!(await this.deps.isKnownPerson.execute({ id: props.person_id }))) {
        return new NotFoundError("person_not_found")
      }

      if (!(await this.deps.isKnownOrganization.execute({ id: props.organization_id }))) {
        return new NotFoundError("organization_not_found")
      }
    }

    if (props.department_id !== null && props.status === "active") {
      const department = await this.deps.readDepartmentPeriods.execute({
        organizationId: props.organization_id,
        id: props.department_id,
      })

      if (!department) {
        return new NotFoundError("department_not_found")
      }

      if (
        !checkAffiliationPeriodsService.isWithinDepartment(
          omitKeys(props, ["key"]),
          department.periods,
        )
      ) {
        return new ConflictError("affiliation_department_period_uncovered")
      }
    }

    const affiliations = await this.deps.affiliationsRepository.readOfPerson(props.person_id)

    if (affiliations instanceof ApplicationError) {
      return affiliations
    }

    const failure = checkAffiliationPeriodsService.checkPersonAffiliations(
      omitKeys(props, ["key"]),
      affiliations,
    )

    if (failure) {
      return failure
    }

    return this.deps.affiliationsRepository.save(affiliation, props.key)
  }
}
