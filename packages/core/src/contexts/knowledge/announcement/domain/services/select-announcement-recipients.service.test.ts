import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { SelectAnnouncementRecipientsService } from "@open-base/core/knowledge/announcement/domain/services/select-announcement-recipients.service"

const selectAnnouncementRecipientsService = new SelectAnnouncementRecipientsService()

const unit = crypto.randomUUID()
const other = crypto.randomUUID()
const [a, b, c] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()].sort() as [
  string,
  string,
  string,
]
const candidates = [
  { employeeId: c, organizationUnitId: unit },
  { employeeId: a, organizationUnitId: other },
  { employeeId: b, organizationUnitId: null },
]

test("全員、主務の組織、従業員の指定から、在籍者だけを識別子の順に選ぶ", () => {
  expect(
    selectAnnouncementRecipientsService.selectAnnouncementRecipients({ type: "all" }, candidates),
  ).toEqual([a, b, c])
  expect(
    selectAnnouncementRecipientsService.selectAnnouncementRecipients(
      { type: "organization_units", organization_unit_ids: [unit] },
      candidates,
    ),
  ).toEqual([c])
  expect(
    selectAnnouncementRecipientsService.selectAnnouncementRecipients(
      { type: "employees", employee_ids: [c, a] },
      candidates,
    ),
  ).toEqual([a, c])
})

test("在籍していない人の指定、誰も当たらない指定、上限を超える指定を拒否する", () => {
  const announcementAudienceUnavailable =
    selectAnnouncementRecipientsService.selectAnnouncementRecipients(
      { type: "employees", employee_ids: [a, crypto.randomUUID()] },
      candidates,
    )
  expect(announcementAudienceUnavailable).toBeInstanceOf(ConflictError)
  expect(announcementAudienceUnavailable).toMatchObject({
    code: "announcement_audience_unavailable",
  })
  const announcementAudienceEmpty =
    selectAnnouncementRecipientsService.selectAnnouncementRecipients(
      { type: "organization_units", organization_unit_ids: [crypto.randomUUID()] },
      candidates,
    )
  expect(announcementAudienceEmpty).toBeInstanceOf(ConflictError)
  expect(announcementAudienceEmpty).toMatchObject({ code: "announcement_audience_empty" })
  const announcementAudienceEmpty2 =
    selectAnnouncementRecipientsService.selectAnnouncementRecipients({ type: "all" }, [])
  expect(announcementAudienceEmpty2).toBeInstanceOf(ConflictError)
  expect(announcementAudienceEmpty2).toMatchObject({ code: "announcement_audience_empty" })
  const many = Array.from({ length: 1001 }, () => ({
    employeeId: crypto.randomUUID(),
    organizationUnitId: null,
  }))
  const announcementAudienceTooLarge =
    selectAnnouncementRecipientsService.selectAnnouncementRecipients({ type: "all" }, many)
  expect(announcementAudienceTooLarge).toBeInstanceOf(ConflictError)
  expect(announcementAudienceTooLarge).toMatchObject({ code: "announcement_audience_too_large" })
})

test("役職名は主務の組織と両方一致する人に限り、空のときは全員に戻さない", () => {
  const audience = {
    type: "organization_units" as const,
    organization_unit_ids: [unit],
    position_titles: ["責任者"],
  }
  const people = [
    { employeeId: a, organizationUnitId: unit, positionTitle: "責任者" },
    { employeeId: b, organizationUnitId: other, positionTitle: "責任者" },
    { employeeId: c, organizationUnitId: unit, positionTitle: null },
  ]
  expect(
    selectAnnouncementRecipientsService.selectAnnouncementRecipients(audience, people),
  ).toEqual([a])
  expect(
    selectAnnouncementRecipientsService.selectAnnouncementRecipients(audience, candidates),
  ).toBeInstanceOf(ConflictError)
})
