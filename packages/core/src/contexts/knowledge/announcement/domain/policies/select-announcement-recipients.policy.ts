import { z } from "zod"
import {
  MAX_ANNOUNCEMENT_RECIPIENTS,
  type AnnouncementAudience,
} from "@open-base/core/knowledge/announcement/domain/announcement-command"

/** 掲載した日に固定した対象者。アカウントの無い従業員も対象者に入り、通知だけが届かない。 */
export const announcementRecipientSchema = z.strictObject({
  employee_id: z.uuid(),
  account_id: z.uuid().nullable(),
})
export type AnnouncementRecipient = z.infer<typeof announcementRecipientSchema>

/** 掲載した日に在籍する従業員と主務の組織。Company の公開操作から合成側が渡す。 */
export type AnnouncementCandidate = Readonly<{
  employeeId: string
  organizationUnitId: string | null
}>

export type AnnouncementAudienceFailure =
  | "announcement_audience_empty"
  | "announcement_audience_unavailable"
  | "announcement_audience_too_large"

/**
 * 対象の指定から対象者の従業員を選び、識別子の順に並べる。指定した従業員が一人でも在籍していなければ、その人を黙って外さずに拒否する。
 * 誰も当たらないときと上限を超えるときも拒否する。
 */
export function selectAnnouncementRecipients(
  audience: AnnouncementAudience,
  candidates: ReadonlyArray<AnnouncementCandidate>,
): string[] | AnnouncementAudienceFailure {
  const selected = (() => {
    switch (audience.type) {
      case "all":
        return candidates
      case "organization_units": {
        const units = new Set(audience.organization_unit_ids)
        return candidates.filter(
          (candidate) =>
            candidate.organizationUnitId !== null && units.has(candidate.organizationUnitId),
        )
      }
      case "employees": {
        const active = new Set(candidates.map((candidate) => candidate.employeeId))
        if (!audience.employee_ids.every((employeeId) => active.has(employeeId))) return null
        const wanted = new Set(audience.employee_ids)
        return candidates.filter((candidate) => wanted.has(candidate.employeeId))
      }
    }
  })()
  if (selected === null) return "announcement_audience_unavailable"
  if (selected.length === 0) return "announcement_audience_empty"
  if (selected.length > MAX_ANNOUNCEMENT_RECIPIENTS) return "announcement_audience_too_large"
  return [...new Set(selected.map((candidate) => candidate.employeeId))].sort()
}
