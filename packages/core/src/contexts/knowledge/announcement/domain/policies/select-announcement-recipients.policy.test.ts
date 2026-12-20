import { expect, test } from "vitest"
import { selectAnnouncementRecipients } from "@open-base/core/knowledge/announcement/domain/policies/select-announcement-recipients.policy"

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
  expect(selectAnnouncementRecipients({ type: "all" }, candidates)).toEqual([a, b, c])
  expect(
    selectAnnouncementRecipients(
      { type: "organization_units", organization_unit_ids: [unit] },
      candidates,
    ),
  ).toEqual([c])
  expect(
    selectAnnouncementRecipients({ type: "employees", employee_ids: [c, a] }, candidates),
  ).toEqual([a, c])
})

test("在籍していない人の指定、誰も当たらない指定、上限を超える指定を拒否する", () => {
  expect(
    selectAnnouncementRecipients(
      { type: "employees", employee_ids: [a, crypto.randomUUID()] },
      candidates,
    ),
  ).toBe("announcement_audience_unavailable")
  expect(
    selectAnnouncementRecipients(
      { type: "organization_units", organization_unit_ids: [crypto.randomUUID()] },
      candidates,
    ),
  ).toBe("announcement_audience_empty")
  expect(selectAnnouncementRecipients({ type: "all" }, [])).toBe("announcement_audience_empty")
  const many = Array.from({ length: 1001 }, () => ({
    employeeId: crypto.randomUUID(),
    organizationUnitId: null,
  }))
  expect(selectAnnouncementRecipients({ type: "all" }, many)).toBe(
    "announcement_audience_too_large",
  )
})
