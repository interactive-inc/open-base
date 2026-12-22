import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { HealthDesignationRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-designation.repository"
import { type HealthDesignation } from "@open-base/core/safety/health/lib/health-designation-rules"
import { expect, test } from "vitest"
import { RecordHealthDesignation } from "@open-base/core/safety/health/application/record-health-designation"
import { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import type { HealthDesignationEntity } from "@open-base/core/safety/health/domain/entities/health-designation.entity"
import { healthApprovalRules } from "@open-base/core/safety/health/lib/health-approval-rules"
import {
  approvalOf,
  designationOf,
  designationStateOf,
  proposer,
  today,
} from "@open-base/core/safety/health/test/health.test-support"

function fake(
  state: {
    current?: HealthDesignation | null
    replay?: { snapshot: HealthDesignation; revision: number }
    open?: boolean
  } = {},
) {
  const saved: HealthDesignationEntity[] = []
  const designations = {
    load: async () => ({
      replay: state.replay ?? null,
      state: state.current ? designationStateOf(state.current) : null,
    }),
    hasOpenFor: async () => state.open ?? false,
    save: async (designation: HealthDesignationEntity) => {
      saved.push(designation)
      return { id: designation.id, revision: designation.baseRevision + 1 }
    },
  }
  return {
    context: { designationsRepository: repositoryFake(HealthDesignationRepository, designations) },
    saved,
  }
}

const at = new Date("2027-04-10T01:00:00Z")
const authorized: unknown[] = []
const modules = {
  approval: repositoryFake(VerifyApprovedSubmission, {
    execute: async (input) => {
      authorized.push(input)
      return {
        approval: approvalOf(
          healthApprovalRules.healthApprovalPayloadOf(designationOf(), 1)!,
          input.number,
        ),
        guard: fakeWriteEffect({ name: "approval" }),
      }
    },
  }),
}
const requested = {
  key: "key",
  today,
  actorEmployeeId: crypto.randomUUID(),
  decidedByHuman: true,
  isEmployeeActiveWithAccount: true,
  accountId: proposer,
  at,
  procedure: "health_review@1",
}

test("案は在籍を確かめて残し、同じ従業員の終わっていない指定があれば拒否する", async () => {
  const { context, saved } = fake()
  expect(
    await new RecordHealthDesignation(unitContext, { ...context, ...modules }).execute({
      ...designationOf(),
      ...requested,
    }),
  ).toEqual({
    id: designationOf().id,
    revision: 1,
  })
  expect(saved.map((designation) => designation.status)).toEqual(["proposed"])
  expect(
    await new RecordHealthDesignation(unitContext, {
      ...fake({ open: true }).context,
      ...modules,
    }).execute({
      ...designationOf(),
      ...requested,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "health_designation_open" })
  expect(
    await new RecordHealthDesignation(unitContext, { ...fake().context, ...modules }).execute({
      ...designationOf(),
      ...requested,
      isEmployeeActiveWithAccount: false,
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "employee_not_found" })
})

test("指定は案を書いた人と時刻で承認を確かめ、承認を使えなければ残さない", async () => {
  const { context, saved } = fake({ current: designationOf() })
  const designated = designationOf({
    expected_revision: 1,
    status: "designated",
    change: { type: "designated", application_number: 7 },
  })
  expect(
    await new RecordHealthDesignation(unitContext, { ...context, ...modules }).execute({
      ...designated,
      ...requested,
    }),
  ).toEqual({
    id: designated.id,
    revision: 2,
  })
  expect(authorized.at(-1)).toEqual({
    number: 7,
    author: proposer,
    submittedAt: "2027-04-01T00:00:00.000Z",
    accountId: proposer,
    procedure: "health_review@1",
    at,
  })
  expect(saved.map((designation) => designation.status)).toEqual(["designated"])
  for (const [failure, expected] of [
    [new UnavailableError("approval_unavailable"), "health_designation_approval_unavailable"],
    [new ConflictError("approval_invalid"), "health_designation_approval_invalid"],
  ] as const) {
    const refused = fake({ current: designationOf() })
    expect(
      await new RecordHealthDesignation(unitContext, {
        ...refused.context,
        ...modules,
        approval: repositoryFake(VerifyApprovedSubmission, { execute: async () => failure }),
      }).execute({ ...designated, ...requested }),
    ).toMatchObject({ constructor: failure.constructor, code: expected })
    expect(refused.saved).toEqual([])
  }
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否し、版の食い違いは競合", async () => {
  const replay = { snapshot: designationOf(), revision: 1 }
  expect(
    await new RecordHealthDesignation(unitContext, {
      ...fake({ replay }).context,
      ...modules,
    }).execute({
      ...designationOf(),
      ...requested,
      isEmployeeActiveWithAccount: false,
    }),
  ).toEqual({ id: designationOf().id, revision: 1 })
  expect(
    await new RecordHealthDesignation(unitContext, {
      ...fake({ replay }).context,
      ...modules,
    }).execute({
      ...designationOf({ reason: "Other." }),
      ...requested,
      isEmployeeActiveWithAccount: false,
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(
    await new RecordHealthDesignation(unitContext, {
      ...fake({ current: designationOf() }).context,
      ...modules,
    }).execute({ ...designationOf(), ...requested }),
  ).toMatchObject({ constructor: ConflictError, code: "catalog_write_conflict" })
})

test("AIの要求は指定の案も記録しない", async () => {
  expect(
    await new RecordHealthDesignation(unitContext, {
      ...fake().context,
      ...modules,
    }).execute({ ...designationOf(), ...requested, decidedByHuman: false }),
  ).toMatchObject({ constructor: ForbiddenError, code: "health_designation_human_required" })
})
