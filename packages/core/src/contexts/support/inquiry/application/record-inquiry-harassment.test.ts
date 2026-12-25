import { ConflictError, NotFoundError, UnavailableError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import { InquiryHarassmentRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-harassment.repository"
import { type InquiryHarassmentValue } from "@open-base/core/support/inquiry/domain/values/inquiry-harassment.value"
import { expect, test } from "vitest"
import { RecordInquiryHarassment } from "@open-base/core/support/inquiry/application/record-inquiry-harassment"
import { stateOf } from "@open-base/core/support/inquiry/test/application.test-support"
import type { InquiryHarassmentEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-harassment.entity"
import {
  harassmentOf,
  inquiryOf,
  savedHarassmentOf,
  today,
} from "@open-base/core/support/inquiry/test/inquiry.test-support"

const inquiry = inquiryOf()
const role = "custom:harassment-desk"

function fake(
  state: {
    latest?: Readonly<InquiryHarassmentValue>
    replay?: Readonly<InquiryHarassmentValue>
    otherCase?: boolean
    employeeMissing?: boolean
  } = {},
) {
  const saved: InquiryHarassmentEntity[] = []
  const context = {
    inquiriesRepository: repositoryFake(InquiryRepository, {
      readState: async () => stateOf(inquiry),
    }),
    harassmentRepository: repositoryFake(InquiryHarassmentRepository, {
      load: async () => ({
        replay: state.replay ? savedHarassmentOf(state.replay) : null,
        latest: state.latest ? savedHarassmentOf(state.latest) : null,
      }),
      hasOtherCase: async () => state.otherCase ?? false,
      save: async (entity: InquiryHarassmentEntity) => {
        saved.push(entity)
        return { id: entity.id, revision: entity.baseRevision + 1 }
      },
    }),
  }
  const values = {
    canReadEscalated: false,
    today,
    escalationRole: role,
    isKnownEmployee: !state.employeeMissing,
    canRoleReadEscalated: true,
  }
  return { context, values, saved }
}

test("申し出は一つの問い合わせに一つで、申し出た従業員を名簿で確かめる", async () => {
  const flag = harassmentOf(inquiry.id)
  const { context, values, saved } = fake()
  expect(
    await new RecordInquiryHarassment(unitContext, context).execute({
      ...values,
      ...flag,
      key: "key",
    }),
  ).toEqual({
    id: flag.id,
    revision: 1,
  })
  expect(saved).toHaveLength(1)
  for (const [state, kind, failure] of [
    [{ otherCase: true }, ConflictError, "inquiry_harassment_exists"],
    [{ employeeMissing: true }, NotFoundError, "employee_not_found"],
  ] as const) {
    const other = fake(state)
    const result = await new RecordInquiryHarassment(unitContext, other.context).execute({
      ...other.values,
      ...flag,
      key: "key",
    })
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
  const { context, values } = fake({ latest, employeeMissing: true })
  expect(
    await new RecordInquiryHarassment(unitContext, context).execute({
      ...values,
      ...escalation,
      key: "key",
    }),
  ).toEqual({
    id: latest.id,
    revision: 2,
  })

  for (const [canRoleReadEscalated, kind, code] of [
    [false, ConflictError, "inquiry_escalation_role_invalid"],
    [
      new UnavailableError("role_directory_unavailable"),
      UnavailableError,
      "role_directory_unavailable",
    ],
  ] as const) {
    const refused = fake({ latest })
    expect(
      await new RecordInquiryHarassment(unitContext, refused.context).execute({
        ...refused.values,
        ...escalation,
        canRoleReadEscalated,
        key: "key",
      }),
    ).toMatchObject({ constructor: kind, code })
    expect(refused.saved).toEqual([])
  }
})

test("同じ冪等キーの再送は、従業員の確認より先に保存済みの版を返し、内容が違えば拒否する", async () => {
  const flag = harassmentOf(inquiry.id)
  const { context, values, saved } = fake({
    replay: flag,
    employeeMissing: true,
  })
  const recordInquiryHarassment = new RecordInquiryHarassment(unitContext, context)
  expect(await recordInquiryHarassment.execute({ ...values, ...flag, key: "key" })).toEqual({
    id: flag.id,
    revision: 1,
  })
  expect(
    await recordInquiryHarassment.execute({ ...values, ...flag, reason: "Other", key: "key" }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})
