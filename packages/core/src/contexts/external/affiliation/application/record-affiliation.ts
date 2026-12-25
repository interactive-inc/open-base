import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import { AffiliationChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-change.value"
import { AffiliationEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation.entity"
import { CheckAffiliationPeriodsService } from "@open-base/core/external/affiliation/domain/services/check-affiliation-periods.service"

const checkAffiliationPeriodsService = new CheckAffiliationPeriodsService()

type Deps = Readonly<{
  affiliationsRepository: AffiliationRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  person_id: string
  organization_id: string
  department_id: string | null
  department_name?: string | null | undefined
  title: string | null
  starts_on: string | null
  ends_on: string | null
  ending: { type: "left" } | { type: "transferred"; next_id: string } | { type: "unknown" } | null
  status: "active" | "voided"
  reason?: string | undefined
  key: string
  /** 最初の版で、人物が記録されているか。 */
  isPersonKnown: boolean
  /** 最初の版で、組織が記録されているか。 */
  isOrganizationKnown: boolean
  /** 有効な所属が指す部署が存在した期間。部署を指さないか、その組織に部署が無ければ null。 */
  departmentPeriods: ReadonlyArray<HalfOpenPeriod> | null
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
    const command = new AffiliationChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      person_id: props.person_id,
      organization_id: props.organization_id,
      department_id: props.department_id,
      department_name: props.department_name,
      title: props.title,
      starts_on: props.starts_on,
      ends_on: props.ends_on,
      ending: props.ending,
      status: props.status,
      reason: props.reason,
    })

    const loaded = await this.deps.affiliationsRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isRecordOf(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const affiliation = loaded.latest
      ? loaded.latest.change(command)
      : AffiliationEntity.open(command)

    if (affiliation instanceof ApplicationError) {
      return affiliation
    }

    if (!loaded.latest) {
      if (!props.isPersonKnown) {
        return new NotFoundError("person_not_found")
      }

      if (!props.isOrganizationKnown) {
        return new NotFoundError("organization_not_found")
      }
    }

    if (props.department_id !== null && props.status === "active") {
      if (!props.departmentPeriods) {
        return new NotFoundError("department_not_found")
      }

      if (!checkAffiliationPeriodsService.isWithinDepartment(command, props.departmentPeriods)) {
        return new ConflictError("affiliation_department_period_uncovered")
      }
    }

    const affiliations = await this.deps.affiliationsRepository.readOfPerson(props.person_id)

    if (affiliations instanceof ApplicationError) {
      return affiliations
    }

    const failure = checkAffiliationPeriodsService.checkPersonAffiliations(
      command,
      affiliations.map((other) => other.version),
    )

    if (failure) {
      return failure
    }

    return this.deps.affiliationsRepository.save(affiliation, props.key)
  }
}
