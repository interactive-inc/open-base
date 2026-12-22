import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { InquiryHarassmentEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-harassment.entity"
import {
  harassmentOf,
  nextId,
  today,
} from "@open-base/core/support/inquiry/test/inquiry.test-support"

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
  const inquiryHarassmentRaisedInFuture = InquiryHarassmentEntity.change(
    null,
    { ...flag, raised_on: "2027-04-11" },
    today,
    null,
  )
  expect(inquiryHarassmentRaisedInFuture).toBeInstanceOf(ConflictError)
  expect(inquiryHarassmentRaisedInFuture).toMatchObject({
    code: "inquiry_harassment_raised_in_future",
  })
  const inquiryHarassmentTransitionInvalid = InquiryHarassmentEntity.change(
    null,
    { ...escalation, expected_revision: 0 },
    today,
    role,
  )
  expect(inquiryHarassmentTransitionInvalid).toBeInstanceOf(ConflictError)
  expect(inquiryHarassmentTransitionInvalid).toMatchObject({
    code: "inquiry_harassment_transition_invalid",
  })
})

test("引き上げは設定したロールにだけ一度でき、申し出の内容は変えない", () => {
  const escalated = InquiryHarassmentEntity.change(flag, escalation, today, role)
  expect(escalated).toMatchObject({ escalates: true })
  const inquiryEscalationRoleUnset = InquiryHarassmentEntity.change(flag, escalation, today, null)
  expect(inquiryEscalationRoleUnset).toBeInstanceOf(ConflictError)
  expect(inquiryEscalationRoleUnset).toMatchObject({ code: "inquiry_escalation_role_unset" })
  const inquiryEscalationRoleMismatch = InquiryHarassmentEntity.change(
    flag,
    escalation,
    today,
    "custom:other",
  )
  expect(inquiryEscalationRoleMismatch).toBeInstanceOf(ConflictError)
  expect(inquiryEscalationRoleMismatch).toMatchObject({ code: "inquiry_escalation_role_mismatch" })
  const inquiryHarassmentSubjectFixed = InquiryHarassmentEntity.change(
    flag,
    { ...escalation, raised_on: "2027-04-01" },
    today,
    role,
  )
  expect(inquiryHarassmentSubjectFixed).toBeInstanceOf(ConflictError)
  expect(inquiryHarassmentSubjectFixed).toMatchObject({ code: "inquiry_harassment_subject_fixed" })
  const inquiryHarassmentTransitionInvalid = InquiryHarassmentEntity.change(
    escalation,
    { ...escalation, expected_revision: 2 },
    today,
    role,
  )
  expect(inquiryHarassmentTransitionInvalid).toBeInstanceOf(ConflictError)
  expect(inquiryHarassmentTransitionInvalid).toMatchObject({
    code: "inquiry_harassment_transition_invalid",
  })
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
