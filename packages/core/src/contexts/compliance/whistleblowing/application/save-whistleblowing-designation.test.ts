import { expect, test } from "vitest"
import { saveWhistleblowingDesignation } from "@open-base/core/compliance/whistleblowing/application/save-whistleblowing-designation"
import { guardOf } from "@open-base/core/compliance/whistleblowing/application/application.test-support"
import type { WhistleblowingDesignationEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-designation.entity"
import { whistleblowingApprovalPayloadOf } from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-approval"
import type { WhistleblowingDesignation } from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import {
  approvalOf,
  designationOf,
  designee,
  proposer,
  stateOf,
  today,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing.test-support"

function fake(
  state: {
    current?: WhistleblowingDesignation | null
    replay?: { snapshot: WhistleblowingDesignation; revision: number }
    open?: boolean
  } = {},
) {
  const saved: Array<{
    designation: WhistleblowingDesignationEntity
    references: readonly D1PreparedStatement[]
  }> = []
  const designations = {
    load: async () => ({
      replay: state.replay ?? null,
      state: state.current ? stateOf(state.current) : null,
    }),
    hasOpenFor: async () => state.open ?? false,
    requireRevision: (id: string, revision: number) => guardOf(`${id}:${revision}`),
    save: async (
      designation: WhistleblowingDesignationEntity,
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
      approval: approvalOf(whistleblowingApprovalPayloadOf(designationOf(), 1)!, number),
      guard: guardOf("approval"),
    }
  },
}

test("案は在籍を同じバッチで確かめて残し、同じ従業員の終わっていない指定があれば拒否する", async () => {
  const { context, saved } = fake()
  expect(await saveWhistleblowingDesignation(context, designationOf(), "key", preparation)).toEqual(
    {
      id: designationOf().id,
      revision: 1,
    },
  )
  expect(saved[0]?.references).toEqual([guardOf("employee")])
  expect(
    await saveWhistleblowingDesignation(
      fake({ open: true }).context,
      designationOf(),
      "key",
      preparation,
    ),
  ).toBe("whistleblowing_designation_open")
  expect(
    await saveWhistleblowingDesignation(
      fake().context,
      designationOf({ employee_id: crypto.randomUUID() }),
      "key",
      preparation,
    ),
  ).toBe("employee_not_found")
})

test("指定は案を書いた人とその時刻で承認を確かめ、承認の照合と版の確認を同じバッチに並べる", async () => {
  const current = designationOf()
  const { context, saved } = fake({ current })
  const designated = designationOf({
    expected_revision: 1,
    status: "designated",
    change: { type: "designated", application_number: 7 },
  })
  expect(await saveWhistleblowingDesignation(context, designated, "key", preparation)).toEqual({
    id: current.id,
    revision: 2,
  })
  expect(authorized.at(-1)).toEqual([7, proposer, "2027-04-01T00:00:00.000Z"])
  expect(saved[0]?.references).toEqual([
    guardOf(`${current.id}:1`),
    guardOf("approval"),
    guardOf("employee"),
  ])
})

test("人の本人でなければ、読んだ版が古ければ、再送の内容が違えば拒否する", async () => {
  expect(
    await saveWhistleblowingDesignation(fake().context, designationOf(), "key", {
      ...preparation,
      decidedByHuman: false,
    }),
  ).toBe("whistleblowing_designation_human_required")
  expect(
    await saveWhistleblowingDesignation(
      fake({ current: designationOf() }).context,
      designationOf(),
      "key",
      preparation,
    ),
  ).toBe("catalog_write_conflict")
  const replayed = fake({ replay: { snapshot: designationOf(), revision: 1 } })
  expect(
    await saveWhistleblowingDesignation(replayed.context, designationOf(), "key", preparation),
  ).toEqual({ id: designationOf().id, revision: 1 })
  expect(
    await saveWhistleblowingDesignation(
      replayed.context,
      designationOf({ reason: "Other" }),
      "key",
      preparation,
    ),
  ).toBe("idempotency_key_reused")
})
