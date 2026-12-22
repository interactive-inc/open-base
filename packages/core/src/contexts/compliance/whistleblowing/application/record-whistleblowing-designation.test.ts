import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import { WhistleblowingEmployeeAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-employee.adapter"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { WhistleblowingDesignationRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-designation.repository"
import { type WhistleblowingDesignation } from "@open-base/core/compliance/whistleblowing/lib/whistleblowing-designation-rules"
import { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { expect, test } from "vitest"
import { RecordWhistleblowingDesignation } from "@open-base/core/compliance/whistleblowing/application/record-whistleblowing-designation"
import type { WhistleblowingDesignationEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-designation.entity"
import { whistleblowingApprovalRules } from "@open-base/core/compliance/whistleblowing/lib/whistleblowing-approval-rules"
import {
  approvalOf,
  designationOf,
  designee,
  proposer,
  stateOf,
  today,
  failureOf,
} from "@open-base/core/compliance/whistleblowing/test/whistleblowing.test-support"

function fake(
  state: {
    current?: WhistleblowingDesignation | null
    replay?: { snapshot: WhistleblowingDesignation; revision: number }
    open?: boolean
  } = {},
) {
  const saved: WhistleblowingDesignationEntity[] = []
  const designations = {
    load: async () => ({
      replay: state.replay ?? null,
      state: state.current ? stateOf(state.current) : null,
    }),
    hasOpenFor: async () => state.open ?? false,
    save: async (designation: WhistleblowingDesignationEntity) => {
      saved.push(designation)
      return { id: designation.id, revision: designation.baseRevision + 1 }
    },
  }
  return {
    context: {
      designationsRepository: repositoryFake(WhistleblowingDesignationRepository, designations),
    },
    saved,
  }
}

const at = new Date("2027-04-10T01:00:00Z")
const human = {
  today,
  actorEmployeeId: crypto.randomUUID(),
  decidedByHuman: true,
  accountId: "account",
  procedure: "whistleblowing-designation",
  at,
}

const authorized: Array<[number, string, string]> = []
const dependencies = {
  employeeAdapter: repositoryFake(WhistleblowingEmployeeAdapter, {
    requireEmployee: async (employeeId) =>
      employeeId === designee ? null : new NotFoundError("employee_not_found"),
  }),
  approval: repositoryFake(VerifyApprovedSubmission, {
    execute: async (props) => {
      authorized.push([props.number, props.author, props.submittedAt])
      return {
        approval: approvalOf(
          whistleblowingApprovalRules.whistleblowingApprovalPayloadOf(designationOf(), 1)!,
          props.number,
        ),
        guard: fakeWriteEffect({ name: "approval" }),
      }
    },
  }),
}

test("案は在籍を確かめて残し、同じ従業員の終わっていない指定があれば拒否する", async () => {
  const { context, saved } = fake()
  expect(
    await new RecordWhistleblowingDesignation(unitContext, { ...context, ...dependencies }).execute(
      {
        ...designationOf(),
        key: "key",
        ...human,
      },
    ),
  ).toEqual({
    id: designationOf().id,
    revision: 1,
  })
  expect(saved.map((designation) => designation.baseRevision)).toEqual([0])
  expect(
    failureOf(
      await new RecordWhistleblowingDesignation(unitContext, {
        ...fake({ open: true }).context,
        ...dependencies,
      }).execute({ ...designationOf(), key: "key", ...human }),
    ),
  ).toEqual([ConflictError, "whistleblowing_designation_open"])
  expect(
    failureOf(
      await new RecordWhistleblowingDesignation(unitContext, {
        ...fake().context,
        ...dependencies,
      }).execute({
        ...designationOf({ employee_id: crypto.randomUUID() }),
        key: "key",
        ...human,
      }),
    ),
  ).toEqual([NotFoundError, "employee_not_found"])
})

test("指定は案を書いた人とその時刻で承認を確かめ、読んだ版を渡して保存する", async () => {
  const current = designationOf()
  const { context, saved } = fake({ current })
  const designated = designationOf({
    expected_revision: 1,
    status: "designated",
    change: { type: "designated", application_number: 7 },
  })
  expect(
    await new RecordWhistleblowingDesignation(unitContext, { ...context, ...dependencies }).execute(
      {
        ...designated,
        key: "key",
        ...human,
      },
    ),
  ).toEqual({
    id: current.id,
    revision: 2,
  })
  expect(authorized.at(-1)).toEqual([7, proposer, "2027-04-01T00:00:00.000Z"])
  expect(saved.map((designation) => designation.baseRevision)).toEqual([1])
})

test("人の本人でなければ、読んだ版が古ければ、再送の内容が違えば拒否する", async () => {
  expect(
    failureOf(
      await new RecordWhistleblowingDesignation(unitContext, {
        ...fake().context,
        ...dependencies,
      }).execute({ ...designationOf(), key: "key", ...human, decidedByHuman: false }),
    ),
  ).toEqual([ForbiddenError, "whistleblowing_designation_human_required"])
  expect(
    failureOf(
      await new RecordWhistleblowingDesignation(unitContext, {
        ...fake({ current: designationOf() }).context,
        ...dependencies,
      }).execute({ ...designationOf(), key: "key", ...human }),
    ),
  ).toEqual([ConflictError, "catalog_write_conflict"])
  const replayed = fake({ replay: { snapshot: designationOf(), revision: 1 } })
  expect(
    await new RecordWhistleblowingDesignation(unitContext, {
      ...replayed.context,
      ...dependencies,
    }).execute({
      ...designationOf(),
      key: "key",
      ...human,
    }),
  ).toEqual({ id: designationOf().id, revision: 1 })
  expect(
    failureOf(
      await new RecordWhistleblowingDesignation(unitContext, {
        ...replayed.context,
        ...dependencies,
      }).execute({
        ...designationOf({ reason: "Other" }),
        key: "key",
        ...human,
      }),
    ),
  ).toEqual([ConflictError, "idempotency_key_reused"])
})

test("承認が無いか確かめられなければ、理由ごとの符号で断って書かない", async () => {
  const designated = designationOf({
    expected_revision: 1,
    status: "designated",
    change: { type: "designated", application_number: 7 },
  })
  for (const [cause, expected] of [
    [new ConflictError("approval_invalid"), [ConflictError, "whistleblowing_approval_invalid"]],
    [
      new UnavailableError("approval_unavailable"),
      [UnavailableError, "whistleblowing_approval_unavailable"],
    ],
  ] as const) {
    const { context, saved } = fake({ current: designationOf() })
    expect(
      failureOf(
        await new RecordWhistleblowingDesignation(unitContext, {
          ...context,
          ...dependencies,
          approval: repositoryFake(VerifyApprovedSubmission, { execute: async () => cause }),
        }).execute({ ...designated, key: "key", ...human }),
      ),
    ).toEqual(expected)
    expect(saved).toEqual([])
  }
})
