import { expect, test } from "vitest"
import { InquiryHarassmentEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-harassment.entity"
import {
  harassmentOf,
  nextId,
  today,
} from "@open-base/core/support/inquiry/domain/inquiry.test-support"

const role = "custom:harassment-desk"
const flag = harassmentOf(nextId())
const escalation = {
  ...flag,
  expected_revision: 1,
  action: "escalated" as const,
  escalated_to: role,
}

test("申し出を先に記録し、申し出た日は今日より後にしない", () => {
  expect(InquiryHarassmentEntity.change(null, flag, today, null)).toBeInstanceOf(
    InquiryHarassmentEntity,
  )
  expect(
    InquiryHarassmentEntity.change(null, { ...flag, raised_on: "2027-04-11" }, today, null),
  ).toBe("inquiry_harassment_raised_in_future")
  expect(
    InquiryHarassmentEntity.change(null, { ...escalation, expected_revision: 0 }, today, role),
  ).toBe("inquiry_harassment_transition_invalid")
})

test("引き上げは設定したロールにだけ一度でき、申し出の内容は変えない", () => {
  const escalated = InquiryHarassmentEntity.change(flag, escalation, today, role)
  expect(escalated).toMatchObject({ escalates: true })
  expect(InquiryHarassmentEntity.change(flag, escalation, today, null)).toBe(
    "inquiry_escalation_role_unset",
  )
  expect(InquiryHarassmentEntity.change(flag, escalation, today, "custom:other")).toBe(
    "inquiry_escalation_role_mismatch",
  )
  expect(
    InquiryHarassmentEntity.change(flag, { ...escalation, raised_on: "2027-04-01" }, today, role),
  ).toBe("inquiry_harassment_subject_fixed")
  expect(
    InquiryHarassmentEntity.change(
      escalation,
      { ...escalation, expected_revision: 2 },
      today,
      role,
    ),
  ).toBe("inquiry_harassment_transition_invalid")
  expect(() => harassmentOf(nextId(), { action: "escalated" })).not.toThrow()
  expect(() =>
    InquiryHarassmentEntity.change(
      null,
      harassmentOf(nextId(), { escalated_to: role }),
      today,
      role,
    ),
  ).toThrow()
})
