import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { InquiryDirectoryAdapter } from "@open-base/core/support/inquiry/infrastructure/adapters/inquiry-directory.adapter"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import { InquiryHarassmentRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-harassment.repository"
import { type InquiryHarassmentChange } from "@open-base/core/support/inquiry/domain/values/inquiry-harassment.value"
import { expect, test } from "vitest"
import {
  RecordInquiryHarassment,
  type InquiryHarassmentReferences,
} from "@open-base/core/support/inquiry/application/record-inquiry-harassment"
import { guardOf, stateOf } from "@open-base/core/support/inquiry/test/application.test-support"
import type { InquiryHarassmentEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-harassment.entity"
import {
  harassmentOf,
  inquiryOf,
  today,
} from "@open-base/core/support/inquiry/test/inquiry.test-support"

const inquiry = inquiryOf()
const role = "custom:harassment-desk"

function fake(
  state: {
    latest?: InquiryHarassmentChange
    otherCase?: boolean
    employeeMissing?: boolean
    roleValid?: boolean
  } = {},
) {
  const saved: Array<{
    entity: InquiryHarassmentEntity
    references: readonly object[]
  }> = []
  const asked: string[] = []
  const context = {
    directory: repositoryFake(InquiryDirectoryAdapter, {
      rolePermissions: async (key) => {
        asked.push(`role:${key}`)
        return state.roleValid === false ? [] : ["inquiry:escalated:read"]
      },
    }),
    inquiriesRepository: repositoryFake(InquiryRepository, {
      readState: async () => stateOf(inquiry),
    }),
    harassmentRepository: repositoryFake(InquiryHarassmentRepository, {
      load: async () => ({ replay: null, latest: state.latest ?? null }),
      hasOtherCase: async () => state.otherCase ?? false,
      save: async (
        entity: InquiryHarassmentEntity,
        _key: string,
        references: readonly object[],
      ) => {
        saved.push({ entity, references })
        return { id: entity.id, revision: entity.baseRevision + 1 }
      },
    }),
  }
  const preparation: InquiryHarassmentReferences<WriteEffect> = {
    canReadEscalated: false,
    today,
    escalationRole: role,
    checkEmployee: async (id) => {
      asked.push(`employee:${id}`)
      return state.employeeMissing ? new NotFoundError("employee_not_found") : [guardOf("employee")]
    },
  }
  return { context, preparation, saved, asked }
}

test("申し出は一つの問い合わせに一つで、申し出た従業員を名簿で確かめる", async () => {
  const flag = harassmentOf(inquiry.id)
  const { context, preparation, saved, asked } = fake()
  expect(
    await new RecordInquiryHarassment(unitContext, { ...context, ...preparation }).execute({
      ...flag,
      key: "key",
    }),
  ).toEqual({
    id: flag.id,
    revision: 1,
  })
  expect(asked).toEqual([`employee:${flag.raised_by_employee_id}`])
  expect(saved[0]?.references).toEqual([guardOf("employee")])
  for (const [state, kind, failure] of [
    [{ otherCase: true }, ConflictError, "inquiry_harassment_exists"],
    [{ employeeMissing: true }, NotFoundError, "employee_not_found"],
  ] as const) {
    const other = fake(state)
    const result = await new RecordInquiryHarassment(unitContext, {
      ...other.context,
      ...other.preparation,
    }).execute({ ...flag, key: "key" })
    expect(result).toBeInstanceOf(kind)
    expect(result).toMatchObject({ code: failure })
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
  expect(
    await new RecordInquiryHarassment(unitContext, { ...context, ...preparation }).execute({
      ...escalation,
      key: "key",
    }),
  ).toEqual({
    id: latest.id,
    revision: 2,
  })
  expect(asked).toEqual([`role:${role}`])
  const invalid = fake({ latest, roleValid: false })
  const inquiryEscalationRoleInvalid = await new RecordInquiryHarassment(unitContext, {
    ...invalid.context,
    ...invalid.preparation,
  }).execute({ ...escalation, key: "key" })
  expect(inquiryEscalationRoleInvalid).toBeInstanceOf(ConflictError)
  expect(inquiryEscalationRoleInvalid).toMatchObject({ code: "inquiry_escalation_role_invalid" })
  expect(invalid.saved).toEqual([])
})
