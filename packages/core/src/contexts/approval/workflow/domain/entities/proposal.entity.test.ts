import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import { testLiteralId } from "@tests/system/system-test-id.test-support"
import { describe, expect, test } from "vitest"
import { InvalidSystemProposalError } from "@open-base/core/approval/workflow/domain/errors"
import { ProposalEntity } from "@open-base/core/approval/workflow/domain/entities/proposal.entity"

const input = {
  id: testLiteralId("proposal-1"),
  seriesId: testLiteralId("series-1"),
  version: 1,
  procedureKey: "change",
  procedureRevision: 3,
  body: { z: 2, a: { y: true, x: null } } as unknown,
  createdByAccountId: new AccountIdValue({ value: "d5858208-e680-4db8-a05d-8bf4f900c24e" }).value,
  supersedesProposalId: null,
  createdAt: new Date(100),
}

async function create(overrides: Partial<Parameters<typeof ProposalEntity.create>[0]> = {}) {
  const proposal = await ProposalEntity.create({ ...input, ...overrides })
  if (proposal instanceof Error) {
    throw proposal
  }
  return proposal
}

describe("ProposalEntity", () => {
  test("本文は出した形のまま持ち、キーの順が違っても同じ要約値にする", async () => {
    const left = await create()
    const right = await create({
      id: testLiteralId("proposal-2"),
      body: { a: { x: null, y: true }, z: 2 },
      createdAt: new Date(200),
    })

    expect(left.bodyJson).toBe('{"z":2,"a":{"y":true,"x":null}}')
    expect(right.bodyJson).toBe('{"a":{"x":null,"y":true},"z":2}')
    expect(left.digest).toMatch(/^[0-9a-f]{64}$/)
    expect(left.digest).toBe(right.digest)
  })

  test("本文が同じでも、系列、版、手続き、手続きの版、出した人のどれかが違えば要約値も違う", async () => {
    const proposals = await Promise.all([
      create(),
      create({ seriesId: testLiteralId("series-2") }),
      create({ version: 2, supersedesProposalId: input.id }),
      create({ version: 3, supersedesProposalId: input.id }),
      create({ procedureKey: "change.other" }),
      create({ procedureRevision: 4 }),
      create({ createdByAccountId: "45712a13-6a79-4dff-b2b0-d518052d6101" }),
    ])

    expect(new Set(proposals.map((proposal) => proposal.digest)).size).toBe(proposals.length)
  })

  test("__proto__の値が異なる本文を、異なる本文と要約値として扱う", async () => {
    const [left, right] = await Promise.all([
      create({ body: JSON.parse('{"value":1,"__proto__":{"requested":"first"}}') }),
      create({ body: JSON.parse('{"value":1,"__proto__":{"requested":"second"}}') }),
    ])

    expect(left.bodyJson).toBe('{"value":1,"__proto__":{"requested":"first"}}')
    expect(right.bodyJson).toBe('{"value":1,"__proto__":{"requested":"second"}}')
    expect(left.digest).not.toBe(right.digest)
  })

  test.each([
    { id: "unknown" },
    { version: 0 },
    { version: 2 },
    { supersedesProposalId: testLiteralId("proposal-0") },
    { procedureKey: "Change" },
    { createdAt: new Date(Number.NaN) },
    { body: { missing: undefined } },
  ])("識別子、版と前の版の組、手続き、日時、本文の形を確かめる: %j", async (overrides) => {
    expect(await ProposalEntity.create({ ...input, ...overrides })).toBeInstanceOf(
      InvalidSystemProposalError,
    )
  })
})
