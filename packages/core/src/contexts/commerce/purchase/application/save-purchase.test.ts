import { expect, test } from "vitest"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"
import {
  savePurchase,
  type PurchasePreparation,
} from "@open-base/core/commerce/purchase/application/save-purchase"
import {
  PurchaseEntity,
  purchaseApprovalPayload,
  purchaseNoticeDocument,
  type PurchaseSnapshot,
} from "@open-base/core/commerce/purchase/domain/entities/purchase.entity"
import {
  approvalFor,
  ordered,
  requested,
  requester,
} from "@open-base/core/commerce/purchase/domain/purchase-command.test-support"

const guard = { kind: "approval-guard" } as unknown as D1PreparedStatement
const reference = { kind: "reference" } as unknown as D1PreparedStatement

function fake(state: {
  replay?: { snapshot: PurchaseSnapshot; revision: number }
  latest?: PurchaseSnapshot
  recordedAt?: string
}) {
  const saved: { purchase: PurchaseEntity; references: readonly D1PreparedStatement[] }[] = []
  return {
    saved,
    repository: {
      load: async () => ({
        replay: state.replay ?? null,
        latest: state.latest ?? null,
        recordedAt: state.recordedAt ?? null,
      }),
      save: async (
        purchase: PurchaseEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ purchase, references })
        return { id: purchase.snapshot.id, revision: purchase.snapshot.expected_revision + 1 }
      },
    },
  }
}

function preparation(overrides: Partial<PurchasePreparation> = {}) {
  const calls: unknown[][] = []
  const prepare: PurchasePreparation = {
    accountId: requester,
    authorize: async (...args) => {
      calls.push(args)
      return { approval: approvalFor(purchaseApprovalPayload(requested)!), guard }
    },
    references: (purchase) => (purchase.checksReferences ? [reference] : []),
    ...overrides,
  }
  return { prepare, calls }
}

function requestSnapshot() {
  const entity = PurchaseEntity.change(null, requested, {
    accountId: requester,
    approval: null,
    noticeDigest: null,
  })
  if (typeof entity === "string") throw new Error(entity)
  return entity.snapshot
}

test("依頼は取引先と契約の照合を同じバッチに並べて保存する", async () => {
  const { repository, saved } = fake({})
  const { prepare, calls } = preparation()
  expect(await savePurchase(repository, requested, crypto.randomUUID(), prepare)).toEqual({
    id: requested.id,
    revision: 1,
  })
  expect(calls).toEqual([])
  expect(saved[0]?.references).toEqual([reference])
})

test("発注は依頼した人と依頼の版の時刻で承認を確かめ、承認の照合を先に並べる", async () => {
  const latest = requestSnapshot()
  const { repository, saved } = fake({ latest, recordedAt: "2026-05-01T00:00:00Z" })
  const { prepare, calls } = preparation({ accountId: crypto.randomUUID() })
  const command = ordered()
  expect(await savePurchase(repository, command, crypto.randomUUID(), prepare)).toEqual({
    id: requested.id,
    revision: 2,
  })
  expect(calls).toEqual([[7, requester, "2026-05-01T00:00:00Z"]])
  expect(saved[0]?.references).toEqual([guard, reference])
  expect(saved[0]?.purchase.snapshot.notice_digest).toBe(
    await toSha256Hex(purchaseNoticeDocument(command)!),
  )
  expect(saved[0]?.purchase.snapshot.requested_by).toBe(requester)
})

test("同じ冪等キーの再送は保存済みの版を返し、内容の違いを拒否する", async () => {
  const snapshot = requestSnapshot()
  const { repository, saved } = fake({ replay: { snapshot, revision: 1 } })
  const never = preparation({
    authorize: async () => {
      throw new Error("must not authorize")
    },
    references: () => {
      throw new Error("must not prepare")
    },
  }).prepare
  expect(await savePurchase(repository, requested, "key", never)).toEqual({
    id: requested.id,
    revision: 1,
  })
  expect(await savePurchase(repository, { ...requested, name: "Other" }, "key", never)).toBe(
    "idempotency_key_reused",
  )
  expect(saved).toEqual([])
})

test("古い版を前提にした書込みは承認を確かめる前に競合として返す", async () => {
  const latest = {
    ...requestSnapshot(),
    expected_revision: 1,
    change: { type: "revised" as const },
  }
  const { repository } = fake({ latest, recordedAt: "2026-05-01T00:00:00Z" })
  const { prepare, calls } = preparation()
  expect(await savePurchase(repository, ordered(), "key", prepare)).toBe(
    "purchase_revision_conflict",
  )
  expect(calls).toEqual([])
})
