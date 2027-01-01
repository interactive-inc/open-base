import { type ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { AnnouncementEntity } from "@open-base/core/knowledge/announcement/domain/entities/announcement.entity"

/** 告知の対象の指定。 */
type Audience =
  | Readonly<{ type: "all" }>
  | Readonly<{
      type: "organization_units"
      organization_unit_ids: readonly string[]
      position_titles?: readonly string[] | undefined
    }>
  | Readonly<{ type: "employees"; employee_ids: readonly string[] }>

/** 掲載した日に在籍する従業員と主務の組織。Company の公開操作から合成側が渡す。 */
type Candidate = Readonly<{
  employeeId: string
  organizationUnitId: string | null
  positionTitle?: string | null
}>

export class SelectAnnouncementRecipientsService {
  /**
   * 対象の指定から対象者の従業員を選び、識別子の順に並べる。指定した従業員が一人でも在籍していなければ、その人を黙って外さずに拒否する。
   * 誰も当たらないときと上限を超えるときも拒否する。
   */
  selectAnnouncementRecipients(
    audience: Audience,
    candidates: ReadonlyArray<Candidate>,
  ): string[] | ApplicationError {
    const selected = (() => {
      switch (audience.type) {
        case "all":
          return candidates
        case "organization_units": {
          const units = new Set(audience.organization_unit_ids)
          const positions = audience.position_titles ? new Set(audience.position_titles) : null

          return candidates.filter(
            (candidate) =>
              candidate.organizationUnitId !== null &&
              units.has(candidate.organizationUnitId) &&
              (!positions ||
                (candidate.positionTitle != null && positions.has(candidate.positionTitle))),
          )
        }
        case "employees": {
          const active = new Set(candidates.map((candidate) => candidate.employeeId))

          if (!audience.employee_ids.every((employeeId) => active.has(employeeId))) {
            return null
          }

          const wanted = new Set(audience.employee_ids)

          return candidates.filter((candidate) => wanted.has(candidate.employeeId))
        }
      }
    })()

    if (selected === null) {
      return new ConflictError("announcement_audience_unavailable")
    }

    if (selected.length === 0) {
      return new ConflictError("announcement_audience_empty")
    }

    if (selected.length > AnnouncementEntity.MAX_RECIPIENTS) {
      return new ConflictError("announcement_audience_too_large")
    }

    return [...new Set(selected.map((candidate) => candidate.employeeId))].sort()
  }
}
