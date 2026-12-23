import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { testLiteralId } from "@tests/system/system-test-id.test-support"
import { describe, expect, test } from "vitest"
import { InvalidSystemProposalError } from "@open-base/core/system/workflow/domain/errors"
import { ProposalEntity } from "@open-base/core/system/workflow/domain/entities/proposal.entity"

const accountId = new AccountIdValue({ value: "d5858208-e680-4db8-a05d-8bf4f900c24e" }).value

describe("ProposalEntity", () => {
  test("同じJSON意味を同じcanonical bodyとSHA-256 digestへ固定する", async () => {
    const left = await ProposalEntity.create({
      id: testLiteralId("proposal-1"),
      seriesId: testLiteralId("series-1"),
      version: 1,
      procedureKey: "change",
      procedureRevision: 3,
      body: { z: 2, a: { y: true, x: null } },
      createdByAccountId: accountId,
      supersedesProposalId: null,
      createdAt: new Date(100),
    })
    const right = await ProposalEntity.create({
      id: testLiteralId("proposal-2"),
      seriesId: testLiteralId("series-2"),
      version: 1,
      procedureKey: "change",
      procedureRevision: 3,
      body: { a: { x: null, y: true }, z: 2 },
      createdByAccountId: accountId,
      supersedesProposalId: null,
      createdAt: new Date(100),
    })

    expect(left).toBeInstanceOf(ProposalEntity)
    expect(right).toBeInstanceOf(ProposalEntity)
    if (!(left instanceof ProposalEntity) || !(right instanceof ProposalEntity)) {
      return
    }
    expect(left.bodyJson).toBe('{"a":{"x":null,"y":true},"z":2}')
    expect(left.digest).toBe(right.digest)
    expect(left.digest).toMatch(/^[0-9a-f]{64}$/)
  })

  test("__proto__の値が異なる本文を異なるcanonical bodyとdigestへ固定する", async () => {
    const input = {
      id: testLiteralId("proposal-1"),
      seriesId: testLiteralId("series-1"),
      version: 1,
      procedureKey: "change",
      procedureRevision: 3,
      createdByAccountId: accountId,
      supersedesProposalId: null,
      createdAt: new Date(100),
    }
    const left = await ProposalEntity.create({
      ...input,
      body: JSON.parse('{"value":1,"__proto__":{"requested":"first"}}'),
    })
    const right = await ProposalEntity.create({
      ...input,
      body: JSON.parse('{"value":1,"__proto__":{"requested":"second"}}'),
    })

    expect(left).toBeInstanceOf(ProposalEntity)
    expect(right).toBeInstanceOf(ProposalEntity)
    if (!(left instanceof ProposalEntity) || !(right instanceof ProposalEntity)) {
      return
    }
    expect(left.bodyJson).not.toBe(right.bodyJson)
    expect(left.digest).not.toBe(right.digest)
    expect(left.bodyJson).toBe('{"__proto__":{"requested":"first"},"value":1}')
    expect(right.bodyJson).toBe('{"__proto__":{"requested":"second"},"value":1}')
    const stored = {
      id: left.id,
      seriesId: left.seriesId,
      version: left.version,
      procedureKey: left.procedureKey,
      procedureRevision: left.procedureRevision,
      bodyJson: left.bodyJson,
      digest: left.digest,
      createdByAccountId: left.createdByAccountId,
      supersedesProposalId: left.supersedesProposalId,
      createdAt: left.createdAt,
    }
    const restored = await ProposalEntity.restore(stored)
    expect(restored).toBeInstanceOf(ProposalEntity)
    if (!(restored instanceof ProposalEntity)) {
      return
    }
    expect(restored.bodyJson).toBe(left.bodyJson)
    expect(restored.digest).toBe(left.digest)
    const replaced = await ProposalEntity.restore({
      ...stored,
      bodyJson: right.bodyJson,
    })
    expect(replaced).toBeInstanceOf(InvalidSystemProposalError)
    if (replaced instanceof InvalidSystemProposalError) {
      expect(replaced.code).toBe("digest_mismatch")
    }
  })

  test("restore時にbody差替えとdigest不一致を拒否する", async () => {
    const result = await ProposalEntity.restore({
      id: testLiteralId("proposal-1"),
      seriesId: testLiteralId("series-1"),
      version: 1,
      procedureKey: "change",
      procedureRevision: 1,
      bodyJson: '{"safe":true}',
      digest: "a".repeat(64),
      createdByAccountId: accountId,
      supersedesProposalId: null,
      createdAt: new Date(100),
    })

    expect(result).toBeInstanceOf(InvalidSystemProposalError)
    if (result instanceof InvalidSystemProposalError) {
      expect(result.code).toBe("digest_mismatch")
    }
  })

  test("版とsupersedesのshapeを検査する", async () => {
    const result = await ProposalEntity.create({
      id: testLiteralId("proposal-1"),
      seriesId: testLiteralId("series-1"),
      version: 0,
      procedureKey: "change",
      procedureRevision: 1,
      body: {},
      createdByAccountId: accountId,
      supersedesProposalId: "",
      createdAt: new Date(100),
    })

    expect(result).toBeInstanceOf(InvalidSystemProposalError)
  })

  test("提案のIDはUUIDだけを受け付ける", async () => {
    const input = {
      seriesId: testLiteralId("series-1"),
      version: 1,
      procedureKey: "change",
      procedureRevision: 3,
      body: {},
      createdByAccountId: accountId,
      supersedesProposalId: null,
      createdAt: new Date(100),
    }
    const id = crypto.randomUUID()
    const proposal = await ProposalEntity.create({ ...input, id })

    expect(proposal).toMatchObject({ id })
    expect(await ProposalEntity.create({ ...input, id: "unknown" })).toBeInstanceOf(
      InvalidSystemProposalError,
    )
  })
})
