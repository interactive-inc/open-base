import { ConflictError, ForbiddenError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { HealthDesignationRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-designation.repository"
import { type HealthDesignation } from "@open-base/core/safety/health/lib/health-designation-rules"
import { expect, test } from "vitest"
import { RecordHealthDesignation } from "@open-base/core/safety/health/application/record-health-designation"
import { guardOf } from "@open-base/core/safety/health/test/application.test-support"
import type { HealthDesignationEntity } from "@open-base/core/safety/health/domain/entities/health-designation.entity"
import { healthApprovalRules } from "@open-base/core/safety/health/lib/health-approval-rules"
import {
  approvalOf,
  designationOf,
  designationStateOf,
  designee,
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
  const saved: Array<{
    designation: HealthDesignationEntity
    references: readonly object[]
  }> = []
  const designations = {
    load: async () => ({
      replay: state.replay ?? null,
      state: state.current ? designationStateOf(state.current) : null,
    }),
    hasOpenFor: async () => state.open ?? false,
    requireRevision: (id: string, revision: number) => guardOf(`${id}:${revision}`),
    save: async (
      designation: HealthDesignationEntity,
      _key: string,
      references: readonly object[],
    ) => {
      saved.push({ designation, references })
      return { id: designation.id, revision: designation.baseRevision + 1 }
    },
  }
  return {
    context: { designationsRepository: repositoryFake(HealthDesignationRepository, designations) },
    saved,
  }
}

const authorized: Array<[number, string, string]> = []
const preparation = {
  today,
  actorEmployeeId: crypto.randomUUID(),
  decidedByHuman: true,
  checkEmployee: async (employeeId: string) =>
    employeeId === designee ? [guardOf("employee")] : new NotFoundError("employee_not_found"),
  authorize: async (number: number, author: string, submittedAt: string) => {
    authorized.push([number, author, submittedAt])
    return {
      approval: approvalOf(
        healthApprovalRules.healthApprovalPayloadOf(designationOf(), 1)!,
        number,
      ),
      guard: guardOf("approval"),
    }
  },
}

test("案は在籍を同じバッチで確かめて残し、同じ従業員の終わっていない指定があれば拒否する", async () => {
  const { context, saved } = fake()
  expect(
    await new RecordHealthDesignation(unitContext, { ...context, ...preparation }).execute({
      ...designationOf(),
      key: "key",
    }),
  ).toEqual({
    id: designationOf().id,
    revision: 1,
  })
  expect(saved[0]?.references).toEqual([guardOf("employee")])
  expect(
    await new RecordHealthDesignation(unitContext, {
      ...fake({ open: true }).context,
      ...preparation,
    }).execute({
      ...designationOf(),
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "health_designation_open" })
  expect(
    await new RecordHealthDesignation(unitContext, { ...fake().context, ...preparation }).execute({
      ...designationOf({ employee_id: crypto.randomUUID() }),
      key: "key",
    }),
  ).toMatchObject({ constructor: NotFoundError, code: "employee_not_found" })
})

test("指定は案を書いた人と時刻で承認を確かめ、版と承認の文を同じバッチに並べる", async () => {
  const { context, saved } = fake({ current: designationOf() })
  const designated = designationOf({
    expected_revision: 1,
    status: "designated",
    change: { type: "designated", application_number: 7 },
  })
  expect(
    await new RecordHealthDesignation(unitContext, { ...context, ...preparation }).execute({
      ...designated,
      key: "key",
    }),
  ).toEqual({
    id: designated.id,
    revision: 2,
  })
  expect(authorized.at(-1)).toEqual([7, proposer, "2027-04-01T00:00:00.000Z"])
  expect(saved[0]?.references).toEqual([
    guardOf(`${designated.id}:1`),
    guardOf("approval"),
    guardOf("employee"),
  ])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否し、版の食い違いは競合", async () => {
  const replay = { snapshot: designationOf(), revision: 1 }
  expect(
    await new RecordHealthDesignation(unitContext, {
      ...fake({ replay }).context,
      ...preparation,
    }).execute({
      ...designationOf(),
      key: "key",
    }),
  ).toEqual({ id: designationOf().id, revision: 1 })
  expect(
    await new RecordHealthDesignation(unitContext, {
      ...fake({ replay }).context,
      ...preparation,
    }).execute({
      ...designationOf({ reason: "Other." }),
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(
    await new RecordHealthDesignation(unitContext, {
      ...fake({ current: designationOf() }).context,
      ...preparation,
    }).execute({ ...designationOf(), key: "key" }),
  ).toMatchObject({ constructor: ConflictError, code: "catalog_write_conflict" })
})

test("AIの要求は指定の案も記録しない", async () => {
  expect(
    await new RecordHealthDesignation(unitContext, {
      ...fake().context,
      ...preparation,
      decidedByHuman: false,
    }).execute({ ...designationOf(), key: "key" }),
  ).toMatchObject({ constructor: ForbiddenError, code: "health_designation_human_required" })
})
