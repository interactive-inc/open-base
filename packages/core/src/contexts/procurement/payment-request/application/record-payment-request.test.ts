import { expect, test } from "vitest"
import { ConflictError, NotFoundError, UnavailableError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { RecordPaymentRequest } from "@open-base/core/procurement/payment-request/application/record-payment-request"
import type { PaymentRequestEntity } from "@open-base/core/procurement/payment-request/domain/entities/payment-request.entity"
import { PaymentRequestRepository } from "@open-base/core/procurement/payment-request/infrastructure/repositories/payment-request.repository"
import {
  approver,
  nextFieldsOf,
  payeeAccountOf,
  paymentRequestEntityOf,
  paymentRequestOf,
  requester,
  submissionFor,
  transferTo,
} from "@open-base/core/procurement/payment-request/test/payment-request.test-support"

type Props = Parameters<RecordPaymentRequest["execute"]>[0]

function record(
  state: {
    latest?: PaymentRequestEntity
    replay?: PaymentRequestEntity
    isPurchaseTaken?: boolean
  } = {},
) {
  const saved: PaymentRequestEntity[] = []
  const paymentRequestRepository = repositoryFake(PaymentRequestRepository, {
    load: async () => ({
      replay: state.replay ?? null,
      latest: state.latest ?? null,
      recordedAt: state.latest ? "2027-04-20T00:00:00.000Z" : null,
    }),
    isPurchaseTaken: async () => state.isPurchaseTaken ?? false,
    save: async (request: PaymentRequestEntity) => {
      saved.push(request)
      return { id: request.id, revision: request.revision }
    },
  })
  const useCase = new RecordPaymentRequest(unitContext, { paymentRequestRepository })
  return {
    saved,
    execute: (fields: ReturnType<typeof paymentRequestOf>, extra: Partial<Props> = {}) =>
      useCase.execute({
        ...fields,
        key: "key",
        accountId: requester,
        canReadAll: false,
        canHandleAll: false,
        today: "2027-04-30",
        procedure: "payment_request_review@1",
        submission: null,
        bankAccounts: [],
        isPayeeCurrent: true,
        isBankAccountPayable: true,
        arePurchasesPayable: true,
        ...extra,
      }),
  }
}

const refused = (code: string) => ({ constructor: ConflictError, code })

const approved = { status: "approved" as const, application_number: 7, reason: "Approved" }
const voided = { status: "voided" as const, application_number: 7, reason: "Billed twice" }

test("下書きは、指した取引先、口座、購買のどれもが使えて、同じ購買の依頼がほかに無いときだけ受ける", async () => {
  const fields = paymentRequestOf()
  const { saved, execute } = record()
  expect(await execute(fields)).toEqual({ id: fields.id, revision: 1 })
  expect(saved[0]?.requestedBy).toBe(requester)

  expect(await execute(fields, { isPayeeCurrent: false })).toMatchObject(
    refused("payment_request_counterparty_outdated"),
  )
  expect(await execute(fields, { isBankAccountPayable: false })).toMatchObject(
    refused("payment_request_bank_account_unavailable"),
  )
  expect(await execute(fields, { arePurchasesPayable: false })).toMatchObject(
    refused("payment_request_purchase_unavailable"),
  )
  expect(await record({ isPurchaseTaken: true }).execute(fields)).toMatchObject(
    refused("payment_request_purchase_taken"),
  )
  expect(await execute({ ...fields, expected_revision: 1 })).toMatchObject(
    refused("payment_request_revision_conflict"),
  )
  expect(saved).toHaveLength(1)
})

test("承認は、依頼した人が出し、依頼した人以外が承認した申請だけで記録する", async () => {
  const account = payeeAccountOf()
  const latest = paymentRequestEntityOf(transferTo(account))
  const fields = nextFieldsOf(latest, approved)
  const accounts = [account]
  const manager = {
    accountId: approver,
    canReadAll: true,
    canHandleAll: true,
    bankAccounts: accounts,
    isPayeeCurrent: false,
  }
  const { saved, execute } = record({ latest })

  for (const submission of [
    null,
    submissionFor(latest, { accounts, decider: requester }),
    submissionFor(latest, { accounts, author: approver, decider: requester }),
    // 下書きの版を記録する前に出した申請は、別の内容を承認している。
    submissionFor(latest, { accounts, createdAt: "2027-04-19T00:00:00Z" }),
    submissionFor(paymentRequestEntityOf()),
  ]) {
    expect(await execute(fields, { ...manager, submission })).toMatchObject(
      refused("payment_request_approval_invalid"),
    )
  }
  const submission = submissionFor(latest, { accounts })
  expect(
    await execute(fields, { ...manager, submission, procedure: "payment_request_review@2" }),
  ).toMatchObject(refused("payment_request_approval_invalid"))
  expect(await execute(fields, { ...manager, submission, procedure: undefined })).toMatchObject({
    constructor: UnavailableError,
    code: "payment_request_approval_unavailable",
  })

  // 申請してから承認を記録するまでに、口座の番号が変わったか、購買の支払が済んだ。
  expect(
    await execute(fields, { ...manager, submission, isBankAccountPayable: false }),
  ).toMatchObject(refused("payment_request_bank_account_unavailable"))
  expect(
    await execute(fields, { ...manager, submission, arePurchasesPayable: false }),
  ).toMatchObject(refused("payment_request_purchase_unavailable"))
  expect(saved).toEqual([])

  expect(await execute(fields, { ...manager, submission })).toEqual({
    id: latest.id,
    revision: 2,
  })
  expect(saved[0]).toMatchObject({ requestedBy: requester, version: { application_number: 7 } })
})

test("証憑の無い依頼は承認を記録できない", async () => {
  const latest = paymentRequestEntityOf({ evidence: [] })
  expect(await record({ latest }).execute(nextFieldsOf(latest, approved))).toMatchObject(
    refused("payment_request_evidence_required"),
  )
})

test("取り消しは、取り消す人が出した承認で記録し、口座と購買が使えなくなった後でもできる", async () => {
  const latest = paymentRequestEntityOf(approved)
  const fields = nextFieldsOf(latest, voided)
  const { saved, execute } = record({ latest, isPurchaseTaken: true })
  const gone = { isPayeeCurrent: false, isBankAccountPayable: false, arePurchasesPayable: false }
  const manager = { ...gone, accountId: approver, canReadAll: true, canHandleAll: true }

  expect(await execute(fields, gone)).toMatchObject(refused("payment_request_approval_invalid"))
  expect(
    await execute(fields, {
      ...manager,
      submission: submissionFor(latest, { decider: "another" }),
    }),
  ).toMatchObject(refused("payment_request_approval_invalid"))
  expect(saved).toEqual([])
  expect(
    await execute(fields, {
      ...manager,
      submission: submissionFor(latest, { author: approver, decider: requester }),
    }),
  ).toEqual({ id: latest.id, revision: 2 })
})

test("全ての依頼を読めない人には、ほかの人の依頼を無いものとして断る", async () => {
  const latest = paymentRequestEntityOf()
  const discarded = nextFieldsOf(latest, { status: "discarded" })
  const { saved, execute } = record({ latest })
  for (const fields of [discarded, { ...discarded, expected_revision: 9 }]) {
    expect(await execute(fields, { accountId: approver, canHandleAll: true })).toMatchObject({
      constructor: NotFoundError,
      code: "payment_request_not_found",
    })
  }
  expect(saved).toEqual([])
  expect(await execute(discarded, { accountId: approver, canReadAll: true })).toMatchObject(
    refused("payment_request_requester_only"),
  )
  expect(
    await execute(discarded, { accountId: approver, canReadAll: true, canHandleAll: true }),
  ).toEqual({ id: latest.id, revision: 2 })
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば断る", async () => {
  const replay = paymentRequestEntityOf()
  const { saved, execute } = record({ replay, isPurchaseTaken: true })
  expect(
    await execute(nextFieldsOf(replay, { expected_revision: 0 }), { isPayeeCurrent: false }),
  ).toEqual({
    id: replay.id,
    revision: 1,
  })
  expect(
    await execute(nextFieldsOf(replay, { expected_revision: 0, amount_minor: 1 })),
  ).toMatchObject(refused("idempotency_key_reused"))
  expect(saved).toEqual([])
})
