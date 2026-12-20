import { expect, test } from "vitest"
import { saveHealthDesignation } from "@open-base/core/safety/health/application/save-health-designation"
import { guardOf } from "@open-base/core/safety/health/application/application.test-support"
import type { HealthDesignationEntity } from "@open-base/core/safety/health/domain/entities/health-designation.entity"
import { healthApprovalPayloadOf } from "@open-base/core/safety/health/domain/health-approval"
import type { HealthDesignation } from "@open-base/core/safety/health/domain/health-command"
import {
  approvalOf,
  designationOf,
  designationStateOf,
  designee,
  proposer,
  today,
} from "@open-base/core/safety/health/domain/health.test-support"

function fake(
  state: {
    current?: HealthDesignation | null
    replay?: { snapshot: HealthDesignation; revision: number }
    open?: boolean
  } = {},
) {
  const saved: Array<{
    designation: HealthDesignationEntity
    references: readonly D1PreparedStatement[]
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
      references: readonly D1PreparedStatement[],
    ) => {
      saved.push({ designation, references })
      return { id: designation.snapshot.id, revision: designation.snapshot.expected_revision + 1 }
    },
  }
  return { context: { designations }, saved }
}

const authorized: Array<[number, string, string]> = []
const preparation = {
  today,
  actorEmployeeId: crypto.randomUUID(),
  decidedByHuman: true,
  checkEmployee: async (employeeId: string) =>
    employeeId === designee ? [guardOf("employee")] : ("employee_not_found" as const),
  authorize: async (number: number, author: string, submittedAt: string) => {
    authorized.push([number, author, submittedAt])
    return {
      approval: approvalOf(healthApprovalPayloadOf(designationOf(), 1)!, number),
      guard: guardOf("approval"),
    }
  },
}

test("案は在籍を同じバッチで確かめて残し、同じ従業員の終わっていない指定があれば拒否する", async () => {
  const { context, saved } = fake()
  expect(await saveHealthDesignation(context, designationOf(), "key", preparation)).toEqual({
    id: designationOf().id,
    revision: 1,
  })
  expect(saved[0]?.references).toEqual([guardOf("employee")])
  expect(
    await saveHealthDesignation(fake({ open: true }).context, designationOf(), "key", preparation),
  ).toBe("health_designation_open")
  expect(
    await saveHealthDesignation(
      fake().context,
      designationOf({ employee_id: crypto.randomUUID() }),
      "key",
      preparation,
    ),
  ).toBe("employee_not_found")
})

test("指定は案を書いた人と時刻で承認を確かめ、版と承認の文を同じバッチに並べる", async () => {
  const { context, saved } = fake({ current: designationOf() })
  const designated = designationOf({
    expected_revision: 1,
    status: "designated",
    change: { type: "designated", application_number: 7 },
  })
  expect(await saveHealthDesignation(context, designated, "key", preparation)).toEqual({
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
    await saveHealthDesignation(fake({ replay }).context, designationOf(), "key", preparation),
  ).toEqual({ id: designationOf().id, revision: 1 })
  expect(
    await saveHealthDesignation(
      fake({ replay }).context,
      designationOf({ reason: "Other." }),
      "key",
      preparation,
    ),
  ).toBe("idempotency_key_reused")
  expect(
    await saveHealthDesignation(
      fake({ current: designationOf() }).context,
      designationOf(),
      "key",
      preparation,
    ),
  ).toBe("catalog_write_conflict")
})

test("AIの要求は指定の案も記録しない", async () => {
  expect(
    await saveHealthDesignation(fake().context, designationOf(), "key", {
      ...preparation,
      decidedByHuman: false,
    }),
  ).toBe("health_designation_human_required")
})
