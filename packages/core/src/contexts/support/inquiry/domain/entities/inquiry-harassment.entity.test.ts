import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { InquiryHarassmentValue } from "@open-base/core/support/inquiry/domain/values/inquiry-harassment.value"
import { InquiryHarassmentEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-harassment.entity"
import {
  harassmentOf,
  nextId,
  savedHarassmentOf,
  today,
} from "@open-base/core/support/inquiry/test/inquiry.test-support"

type Fields = ReturnType<typeof harassmentOf>

/** 前の版があれば続きの版を、無ければ最初の版を作る。 */
function change(
  previous: Fields | null,
  input: Fields,
  today: string,
  escalationRole: string | null,
) {
  const command = new InquiryHarassmentValue(input)
  return previous
    ? savedHarassmentOf(previous).change(command, { today, escalationRole })
    : InquiryHarassmentEntity.open(command, { today })
}

const role = "custom:harassment-desk"
const flag = harassmentOf(nextId())
const escalation = {
  ...flag,
  expected_revision: 1,
  action: "escalated" as const,
  escalated_to: role,
}

test("申し出を先に記録し、申し出た日は今日より後にしない", () => {
  expect(change(null, flag, today, null)).toBeInstanceOf(InquiryHarassmentEntity)
  const inquiryHarassmentRaisedInFuture = change(
    null,
    { ...flag, raised_on: "2027-04-11" },
    today,
    null,
  )
  expect(inquiryHarassmentRaisedInFuture).toBeInstanceOf(ConflictError)
  expect(inquiryHarassmentRaisedInFuture).toMatchObject({
    code: "inquiry_harassment_raised_in_future",
  })
  const inquiryHarassmentTransitionInvalid = change(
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
  const escalated = change(flag, escalation, today, role)
  expect(escalated).toMatchObject({ escalates: true })
  const inquiryEscalationRoleUnset = change(flag, escalation, today, null)
  expect(inquiryEscalationRoleUnset).toBeInstanceOf(ConflictError)
  expect(inquiryEscalationRoleUnset).toMatchObject({ code: "inquiry_escalation_role_unset" })
  const inquiryEscalationRoleMismatch = change(flag, escalation, today, "custom:other")
  expect(inquiryEscalationRoleMismatch).toBeInstanceOf(ConflictError)
  expect(inquiryEscalationRoleMismatch).toMatchObject({ code: "inquiry_escalation_role_mismatch" })
  const inquiryHarassmentSubjectFixed = change(
    flag,
    { ...escalation, raised_on: "2027-04-01" },
    today,
    role,
  )
  expect(inquiryHarassmentSubjectFixed).toBeInstanceOf(ConflictError)
  expect(inquiryHarassmentSubjectFixed).toMatchObject({ code: "inquiry_harassment_subject_fixed" })
  const inquiryHarassmentTransitionInvalid = change(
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
  expect(() => change(null, harassmentOf(nextId(), { escalated_to: role }), today, role)).toThrow()
})
