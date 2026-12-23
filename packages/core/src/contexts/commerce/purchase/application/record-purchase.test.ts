import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { VerifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { IsContractActive } from "@open-base/core/commerce/contract/interface/queries/is-contract-active"
import { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
import { IsPartyActive } from "@open-base/core/external/counterparty/interface/queries/is-party-active"
import { PurchaseRepository } from "@open-base/core/commerce/purchase/infrastructure/repositories/purchase.repository"
import { expect, test } from "vitest"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"
import { RecordPurchase } from "@open-base/core/commerce/purchase/application/record-purchase"
import { PurchaseEntity } from "@open-base/core/commerce/purchase/domain/entities/purchase.entity"
import {
  approvalFor,
  ordered,
  requested,
  requester,
} from "@open-base/core/commerce/purchase/test/purchase-command.test-support"

type PurchaseSnapshot = ReturnType<typeof PurchaseRepository.revisionOf>

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

const guard = fakeWriteEffect({ kind: "approval-guard" })

function fake(state: {
  replay?: { snapshot: PurchaseSnapshot; revision: number }
  latest?: PurchaseSnapshot
  recordedAt?: string
}) {
  const saved: PurchaseEntity[] = []
  return {
    saved,
    repository: {
      load: async () => ({
        replay: state.replay ?? null,
        latest: state.latest ?? null,
        recordedAt: state.recordedAt ?? null,
      }),
      save: async (purchase: PurchaseEntity) => {
        saved.push(purchase)
        return { id: purchase.id, revision: purchase.expectedRevision + 1 }
      },
    },
  }
}

function dependencies(
  accountId: string = requester,
  state: { isActive?: boolean; isCurrent?: boolean; isContractActive?: boolean } = {},
) {
  const calls: unknown[][] = []
  const checked: unknown[] = []
  const approval = repositoryFake(VerifyApprovedSubmission, {
    execute: async (input) => {
      calls.push([input.number, input.author, input.submittedAt])
      return { approval: approvalFor(PurchaseEntity.approvalPayload(requested)!), guard }
    },
  })
  const deps = {
    approval,
    isPartyActive: repositoryFake(IsPartyActive, {
      execute: async (props) => {
        checked.push(props)
        return state.isActive ?? true
      },
    }),
    isCustomerVersionCurrent: repositoryFake(IsCustomerVersionCurrent, {
      execute: async (props) => {
        checked.push(props)
        return state.isCurrent ?? true
      },
    }),
    isContractActive: repositoryFake(IsContractActive, {
      execute: async (props) => {
        checked.push(props)
        return state.isContractActive ?? true
      },
    }),
  }
  const request = { accountId, at: new Date("2026-05-10T00:00:00Z"), procedure: "test" }
  return { deps, request, calls, checked }
}

function requestSnapshot() {
  const entity = PurchaseEntity.change(null, requested, {
    accountId: requester,
    approval: null,
    noticeDigest: null,
  })
  if (entity instanceof ApplicationError) {
    throw entity
  }
  return PurchaseRepository.revisionOf(entity)
}

test("依頼は今日の取引先を確かめて保存する", async () => {
  const { repository, saved } = fake({})
  const { deps, request, calls, checked } = dependencies()
  expect(
    await new RecordPurchase(unitContext, {
      purchaseRepository: repositoryFake(PurchaseRepository, repository),
      ...deps,
    }).execute({
      ...requested,
      ...request,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: requested.id,
    revision: 1,
  })
  expect(calls).toEqual([])
  expect(saved).toHaveLength(1)
  expect(checked).toEqual([
    { id: requested.counterparty_id, role: "supplier", date: "2026-05-10" },
    {
      id: requested.counterparty_id,
      revision: requested.counterparty_revision,
      name: requested.counterparty_name,
    },
  ])
})

test("発注は依頼した人と依頼の版の時刻で承認を確かめる", async () => {
  const latest = requestSnapshot()
  const { repository, saved } = fake({ latest, recordedAt: "2026-05-01T00:00:00Z" })
  const { deps, request, calls } = dependencies(crypto.randomUUID())
  const command = ordered()
  expect(
    await new RecordPurchase(unitContext, {
      purchaseRepository: repositoryFake(PurchaseRepository, repository),
      ...deps,
    }).execute({
      ...command,
      ...request,
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: requested.id,
    revision: 2,
  })
  expect(calls).toEqual([[7, requester, "2026-05-01T00:00:00Z"]])
  expect(saved[0]?.noticeDigest).toBe(await toSha256Hex(PurchaseEntity.noticeDocument(command)!))
  expect(saved[0]?.requestedBy).toBe(requester)
})

test("同じ冪等キーの再送は、取引先と契約が使えなくなった後も保存済みの版を返し、内容の違いを拒否する", async () => {
  const snapshot = requestSnapshot()
  const { repository, saved } = fake({ replay: { snapshot, revision: 1 } })
  const unavailable = dependencies(requester, {
    isActive: false,
    isCurrent: false,
    isContractActive: false,
  })
  const never = {
    ...unavailable.deps,
    approval: repositoryFake(VerifyApprovedSubmission, {}),
  }
  expect(
    await new RecordPurchase(unitContext, {
      purchaseRepository: repositoryFake(PurchaseRepository, repository),
      ...never,
    }).execute({
      ...requested,
      ...dependencies().request,
      key: "key",
    }),
  ).toEqual({
    id: requested.id,
    revision: 1,
  })
  expectFailure(
    await new RecordPurchase(unitContext, {
      purchaseRepository: repositoryFake(PurchaseRepository, repository),
      ...never,
    }).execute({
      ...requested,
      name: "Other",
      ...dependencies().request,
      key: "key",
    }),
    ConflictError,
    "idempotency_key_reused",
  )
  expect(unavailable.checked).toEqual([])
  expect(saved).toEqual([])
})

test("古い版を前提にした書込みは承認を確かめる前に競合として返す", async () => {
  const latest = {
    ...requestSnapshot(),
    expected_revision: 1,
    change: { type: "revised" as const },
  }
  const { repository } = fake({ latest, recordedAt: "2026-05-01T00:00:00Z" })
  const { deps, calls } = dependencies()
  expectFailure(
    await new RecordPurchase(unitContext, {
      purchaseRepository: repositoryFake(PurchaseRepository, repository),
      ...deps,
    }).execute({
      ...ordered(),
      ...dependencies().request,
      key: "key",
    }),
    ConflictError,
    "purchase_revision_conflict",
  )
  expect(calls).toEqual([])
})

test("利用中でない取引先、古い取引先の版、有効でない契約を理由ごとに断って保存しない", async () => {
  const contract = { id: crypto.randomUUID(), revision: 1 }
  for (const [state, code] of [
    [{ isActive: false }, "purchase_supplier_inactive"],
    [{ isCurrent: false }, "purchase_supplier_outdated"],
    [{ isContractActive: false }, "purchase_contract_unavailable"],
  ] as const) {
    const { repository, saved } = fake({})
    const { deps, request } = dependencies(requester, state)
    expectFailure(
      await new RecordPurchase(unitContext, {
        purchaseRepository: repositoryFake(PurchaseRepository, repository),
        ...deps,
      }).execute({ ...requested, contract, ...request, key: crypto.randomUUID() }),
      ConflictError,
      code,
    )
    expect(saved).toEqual([])
  }
})
