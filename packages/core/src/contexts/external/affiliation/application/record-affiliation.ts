import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { AffiliationEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation.entity"
import { CheckAffiliationPeriodsService } from "@open-base/core/external/affiliation/domain/services/check-affiliation-periods.service"
import type { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"

const checkAffiliationPeriodsService = new CheckAffiliationPeriodsService()

type Deps = Readonly<{
  affiliationsRepository: AffiliationRepository
}> &
  AffiliationChecks<WriteEffect>

/** 合成側が人物と組織の公開操作から用意する。所属は人物と組織のcontextを直接読まない。 */
export type AffiliationChecks<Effect extends object> = Readonly<{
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
  requireKnownPerson: (personId: string) => Effect
  /** 組織が記録されていることを、保存と同じバッチで確かめる文。 */
  requireKnownOrganization: (organizationId: string) => Effect
  /** 読んだ部署の版が保存の時にも最新であることを、保存と同じバッチで確かめる文。 */
  requireDepartmentRevision: (
    organizationId: string,
    departmentId: string,
    revision: number,
  ) => Effect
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
 * されていることを確かめる。部署を指す所属は、部署の期間に含まれることを部署の公開操作で読み、読んだ部署の版を保存と
 * 同じバッチで確かめる。人物の所属をすべて読んで、同じ組織と部署の期間の重なりと異動先を確かめ、同時の保存はtrigger
 * が後の方を取り消す。人物と組織の版は変えない。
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

    const references: WriteEffect[] = []

    if (!latest) {
      if (!(await this.deps.isKnownPerson(props.person_id))) {
        return new NotFoundError("person_not_found")
      }

      if (!(await this.deps.isKnownOrganization(props.organization_id))) {
        return new NotFoundError("organization_not_found")
      }

      references.push(
        this.deps.requireKnownPerson(props.person_id),
        this.deps.requireKnownOrganization(props.organization_id),
      )
    }

    if (props.department_id !== null && props.status === "active") {
      const department = await this.deps.readDepartmentPeriods(
        props.organization_id,
        props.department_id,
      )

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

      references.push(
        this.deps.requireDepartmentRevision(
          props.organization_id,
          props.department_id,
          department.revision,
        ),
      )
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

    return this.deps.affiliationsRepository.save(affiliation, props.key, references)
  }
}
