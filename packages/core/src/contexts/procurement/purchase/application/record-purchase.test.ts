import { omitKeys } from "@open-base/core/lib/utils"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { PurchaseRepository } from "@open-base/core/procurement/purchase/infrastructure/repositories/purchase.repository"
import { expect, test } from "vitest"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"
import { RecordPurchase } from "@open-base/core/procurement/purchase/application/record-purchase"
import { PurchaseChangeValue } from "@open-base/core/procurement/purchase/domain/values/purchase-change.value"
import { PurchaseEntity } from "@open-base/core/procurement/purchase/domain/entities/purchase.entity"
import {
  submissionFor,
  ordered,
  requested,
  requester,
} from "@open-base/core/procurement/purchase/test/purchase-command.test-support"

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

function fake(state: { replay?: PurchaseEntity; latest?: PurchaseEntity; recordedAt?: string }) {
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
        return { id: purchase.id, revision: purchase.revision }
      },
    },
  }
}

/** 入口が読んだ取引先と契約の状態。 */
const facts = {
  isSupplierActive: true,
  isSupplierCurrent: true,
  isContractActive: true,
  isRecipientKnown: true,
  areProjectsKnown: true,
  areOrganizationsActive: true,
  areItemsUsable: true,
  areTaxCategoriesKnown: true,
  journal: null,
}

function requestOf(accountId: string = requester) {
  return {
    accountId,
    procedure: "purchase_review@1",
    submission: submissionFor(new PurchaseChangeValue(requested).approvalPayload!),
    isApprovalWaivedUnderContract: false,
    ...facts,
  }
}

function requestEntity() {
  const entity = PurchaseEntity.open(new PurchaseChangeValue(requested), {
    accountId: requester,
    approval: null,
    isApprovalWaivedUnderContract: false,
    noticeDigest: null,
  })
  if (entity instanceof ApplicationError) {
    throw entity
  }
  return entity
}

test("依頼は承認を確かめずに保存する", async () => {
  const { repository, saved } = fake({})
  const request = requestOf()
  expect(
    await new RecordPurchase(unitContext, {
      purchaseRepository: repositoryFake(PurchaseRepository, repository),
    }).execute({
      ...requested,
      ...omitKeys(request, []),
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: requested.id,
    revision: 1,
  })
  expect(saved).toHaveLength(1)
})

test("発注は依頼した人と依頼の版の時刻で承認を確かめる", async () => {
  const latest = requestEntity()
  const { repository, saved } = fake({ latest, recordedAt: "2026-05-01T00:00:00Z" })
  const request = requestOf(crypto.randomUUID())
  const command = ordered()
  expect(
    await new RecordPurchase(unitContext, {
      purchaseRepository: repositoryFake(PurchaseRepository, repository),
    }).execute({
      ...command,
      ...omitKeys(request, []),
      key: crypto.randomUUID(),
    }),
  ).toEqual({
    id: requested.id,
    revision: 2,
  })
  expect(saved[0]?.noticeDigest).toBe(
    await toSha256Hex(new PurchaseChangeValue(command).noticeDocument!),
  )
  expect(saved[0]?.requestedBy).toBe(requester)
})

test("同じ冪等キーの再送は、取引先と契約が使えなくなった後も保存済みの版を返し、内容の違いを拒否する", async () => {
  const { repository, saved } = fake({ replay: requestEntity() })
  const request = {
    ...requestOf(),
    isSupplierActive: false,
    isSupplierCurrent: false,
    isContractActive: false,
  }
  expect(
    await new RecordPurchase(unitContext, {
      purchaseRepository: repositoryFake(PurchaseRepository, repository),
    }).execute({
      ...requested,
      ...omitKeys(request, []),
      key: "key",
    }),
  ).toEqual({
    id: requested.id,
    revision: 1,
  })
  expectFailure(
    await new RecordPurchase(unitContext, {
      purchaseRepository: repositoryFake(PurchaseRepository, repository),
    }).execute({
      ...requested,
      name: "Other",
      ...omitKeys(request, []),
      key: "key",
    }),
    ConflictError,
    "idempotency_key_reused",
  )
  expect(saved).toEqual([])
})

test("古い版を前提にした書込みは承認を確かめる前に競合として返す", async () => {
  const request = requestEntity()
  const latest = new PurchaseEntity({
    ...omitKeys(request, []),
    version: new PurchaseChangeValue({
      ...omitKeys(request.version, []),
      expected_revision: 1,
      change: { type: "revised" },
    }),
  })
  const { repository } = fake({ latest, recordedAt: "2026-05-01T00:00:00Z" })
  expectFailure(
    await new RecordPurchase(unitContext, {
      purchaseRepository: repositoryFake(PurchaseRepository, repository),
    }).execute({
      ...ordered(),
      ...requestOf(),
      key: "key",
    }),
    ConflictError,
    "purchase_revision_conflict",
  )
})

test("利用中でない取引先、古い取引先の版、有効でない契約、記録の無い宛先を理由ごとに断って保存しない", async () => {
  const contract = { id: crypto.randomUUID(), revision: 1 }
  const command = { ...requested, contract, recipient_person_id: crypto.randomUUID() }
  for (const [change, code] of [
    [{ isSupplierActive: false }, "purchase_supplier_inactive"],
    [{ isSupplierCurrent: false }, "purchase_supplier_outdated"],
    [{ isContractActive: false }, "purchase_contract_unavailable"],
    [{ isRecipientKnown: false }, "purchase_recipient_unavailable"],
  ] as const) {
    const { repository, saved } = fake({})
    const request = requestOf()
    expectFailure(
      await new RecordPurchase(unitContext, {
        purchaseRepository: repositoryFake(PurchaseRepository, repository),
      }).execute({ ...command, ...request, ...change, key: crypto.randomUUID() }),
      ConflictError,
      code,
    )
    expect(saved).toEqual([])
  }
})
