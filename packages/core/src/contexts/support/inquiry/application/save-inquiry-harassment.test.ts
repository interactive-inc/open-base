import { expect, test } from "vitest"
import {
  saveInquiryHarassment,
  type InquiryHarassmentPreparation,
} from "@open-base/core/support/inquiry/application/save-inquiry-harassment"
import {
  guardOf,
  stateOf,
} from "@open-base/core/support/inquiry/application/application.test-support"
import type { InquiryHarassmentEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-harassment.entity"
import type { InquiryHarassmentCommand } from "@open-base/core/support/inquiry/domain/inquiry-command"
import {
  harassmentOf,
  inquiryOf,
  today,
} from "@open-base/core/support/inquiry/domain/inquiry.test-support"

const inquiry = inquiryOf()
const role = "custom:harassment-desk"

function fake(
  state: {
    latest?: InquiryHarassmentCommand
    otherCase?: boolean
    employeeMissing?: boolean
    roleValid?: boolean
  } = {},
) {
  const saved: Array<{
    entity: InquiryHarassmentEntity
    references: readonly D1PreparedStatement[]
  }> = []
  const asked: string[] = []
  const context = {
    inquiries: { readState: async () => stateOf(inquiry) },
    harassment: {
      load: async () => ({ replay: null, latest: state.latest ?? null }),
      hasOtherCase: async () => state.otherCase ?? false,
      save: async (
        entity: InquiryHarassmentEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ entity, references })
        return { id: entity.snapshot.id, revision: entity.snapshot.expected_revision + 1 }
      },
    },
  }
  const preparation: InquiryHarassmentPreparation = {
    canReadEscalated: false,
    today,
    escalationRole: role,
    checkEmployee: async (id) => {
      asked.push(`employee:${id}`)
      return state.employeeMissing ? "employee_not_found" : [guardOf("employee")]
    },
    checkEscalationRole: async (key) => {
      asked.push(`role:${key}`)
      return state.roleValid ?? true
    },
  }
  return { context, preparation, saved, asked }
}

test("申し出は一つの問い合わせに一つで、申し出た従業員を名簿で確かめる", async () => {
  const flag = harassmentOf(inquiry.id)
  const { context, preparation, saved, asked } = fake()
  expect(await saveInquiryHarassment(context, flag, "key", preparation)).toEqual({
    id: flag.id,
    revision: 1,
  })
  expect(asked).toEqual([`employee:${flag.raised_by_employee_id}`])
  expect(saved[0]?.references).toEqual([guardOf("employee")])
  for (const [state, failure] of [
    [{ otherCase: true }, "inquiry_harassment_exists"],
    [{ employeeMissing: true }, "employee_not_found"],
  ] as const) {
    const other = fake(state)
    expect(await saveInquiryHarassment(other.context, flag, "key", other.preparation)).toBe(failure)
    expect(other.saved).toEqual([])
  }
})

test("引き上げは従業員を確かめ直さず、引き上げ先のロールが事案を読めることを確かめる", async () => {
  const latest = harassmentOf(inquiry.id)
  const escalation = {
    ...latest,
    expected_revision: 1,
    action: "escalated" as const,
    escalated_to: role,
  }
  const { context, preparation, asked } = fake({ latest })
  expect(await saveInquiryHarassment(context, escalation, "key", preparation)).toEqual({
    id: latest.id,
    revision: 2,
  })
  expect(asked).toEqual([`role:${role}`])
  const invalid = fake({ latest, roleValid: false })
  expect(await saveInquiryHarassment(invalid.context, escalation, "key", invalid.preparation)).toBe(
    "inquiry_escalation_role_invalid",
  )
  expect(invalid.saved).toEqual([])
})
