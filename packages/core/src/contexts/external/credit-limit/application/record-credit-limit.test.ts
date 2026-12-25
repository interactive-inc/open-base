import { expect, test } from "vitest"
import { ConflictError, NotFoundError, UnavailableError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { RecordCreditLimit } from "@open-base/core/external/credit-limit/application/record-credit-limit"
import type { CreditLimitEntity } from "@open-base/core/external/credit-limit/domain/entities/credit-limit.entity"
import { CreditLimitRepository } from "@open-base/core/external/credit-limit/infrastructure/repositories/credit-limit.repository"
import {
  approver,
  creditLimitEntityOf,
  creditLimitOf,
  requester,
  submissionFor,
} from "@open-base/core/external/credit-limit/test/credit-limit.test-support"

type Props = Parameters<RecordCreditLimit["execute"]>[0]

function record(
  state: { latest?: CreditLimitEntity; replay?: CreditLimitEntity; hasPending?: boolean } = {},
) {
  const saved: CreditLimitEntity[] = []
  const creditLimitRepository = repositoryFake(CreditLimitRepository, {
    load: async () => ({
      replay: state.replay ?? null,
      latest: state.latest ?? null,
      recordedAt: state.latest ? "2027-03-20T00:00:00.000Z" : null,
    }),
    hasPending: async () => state.hasPending ?? false,
    save: async (limit: CreditLimitEntity) => {
      saved.push(limit)
      return { id: limit.id, revision: limit.revision }
    },
  })
  const useCase = new RecordCreditLimit(unitContext, { creditLimitRepository })
  return {
    saved,
    execute: (fields: ReturnType<typeof creditLimitOf>, extra: Partial<Props> = {}) =>
      useCase.execute({
        ...fields,
        key: "key",
        accountId: requester,
        canReadAll: false,
        waivesApproval: false,
        procedure: "credit_limit_review@1",
        submission: null,
        isCounterpartyCurrent: true,
        ...extra,
      }),
  }
}

/** 前の版の項目を写した次の版の入力。 */
const nextOf = (limit: CreditLimitEntity, extra: Parameters<typeof creditLimitOf>[0]) =>
  creditLimitOf({ ...limit.version, expected_revision: limit.revision, ...extra })

test("申請は、取引先の名前と版が最新で、同じ取引先と通貨の申請がほかに無いときだけ受ける", async () => {
  const request = creditLimitOf()
  const { saved, execute } = record()
  expect(await execute(request)).toEqual({ id: request.id, revision: 1 })
  expect(saved[0]?.requestedBy).toBe(requester)

  expect(await execute(request, { isCounterpartyCurrent: false })).toMatchObject({
    constructor: ConflictError,
    code: "credit_limit_counterparty_outdated",
  })
  expect(await record({ hasPending: true }).execute(request)).toMatchObject({
    constructor: ConflictError,
    code: "credit_limit_request_pending",
  })
  expect(await execute({ ...request, expected_revision: 1 })).toMatchObject({
    constructor: ConflictError,
    code: "credit_limit_revision_conflict",
  })
  expect(saved).toHaveLength(1)

  // 申請の途中で取引先の名前が変わったら、直すときに新しい名前へ替える。
  const latest = creditLimitEntityOf()
  const corrected = nextOf(latest, { limit_minor: 1 })
  expect(
    await record({ latest }).execute(corrected, { isCounterpartyCurrent: false }),
  ).toMatchObject({ code: "credit_limit_counterparty_outdated" })
  expect(await record({ latest, hasPending: true }).execute(corrected)).toEqual({
    id: latest.id,
    revision: 2,
  })
})

test("承認は、申請した人が出し、申請した人以外が承認した申請だけで記録する", async () => {
  const latest = creditLimitEntityOf()
  const approved = nextOf(latest, { status: "approved", application_number: 7 })
  const manager = { accountId: approver, canReadAll: true, isCounterpartyCurrent: false }
  const { saved, execute } = record({ latest })

  for (const submission of [
    null,
    submissionFor(latest, { decider: requester }),
    submissionFor(latest, { author: approver, decider: requester }),
    // 申請の版を記録する前に出した申請は、別の内容を承認している。
    submissionFor(latest, { createdAt: "2027-03-19T00:00:00Z" }),
    submissionFor(creditLimitEntityOf()),
  ]) {
    expect(await execute(approved, { ...manager, submission })).toMatchObject({
      constructor: ConflictError,
      code: "credit_limit_approval_invalid",
    })
  }
  const submission = submissionFor(latest)
  expect(
    await execute(approved, { ...manager, submission, procedure: "credit_limit_review@2" }),
  ).toMatchObject({ code: "credit_limit_approval_invalid" })
  expect(await execute(approved, { ...manager, submission, procedure: undefined })).toMatchObject({
    constructor: UnavailableError,
    code: "credit_limit_approval_unavailable",
  })
  expect(saved).toEqual([])

  expect(await execute(approved, { ...manager, submission })).toEqual({
    id: latest.id,
    revision: 2,
  })
  expect(saved[0]).toMatchObject({ requestedBy: requester, version: { application_number: 7 } })
  // 承認の後に直した申請は、承認の中身より先に、読んだ版が古いと断る。
  expect(
    await execute({ ...approved, expected_revision: 2 }, { ...manager, submission }),
  ).toMatchObject({ code: "credit_limit_revision_conflict" })
})

test("全ての申請を読めない人には、ほかの人の申請を無いものとして断る", async () => {
  const latest = creditLimitEntityOf()
  const withdrawn = nextOf(latest, { status: "withdrawn" })
  const { saved, execute } = record({ latest })
  for (const fields of [withdrawn, { ...withdrawn, expected_revision: 9 }]) {
    expect(await execute(fields, { accountId: approver })).toMatchObject({
      constructor: NotFoundError,
      code: "credit_limit_not_found",
    })
  }
  expect(saved).toEqual([])
  expect(await execute(withdrawn, { accountId: approver, canReadAll: true })).toEqual({
    id: latest.id,
    revision: 2,
  })
})

test("承認の番号の無い決定は、明示して受けるときだけ最初の版で記録する", async () => {
  const decided = creditLimitOf({ status: "approved" })
  const { saved, execute } = record({ hasPending: true })
  expect(await execute(decided)).toMatchObject({
    constructor: ConflictError,
    code: "credit_limit_approval_required",
  })
  expect(
    await execute(decided, { waivesApproval: true, isCounterpartyCurrent: false }),
  ).toMatchObject({ code: "credit_limit_counterparty_outdated" })
  expect(saved).toEqual([])
  expect(await execute(decided, { waivesApproval: true, procedure: undefined })).toEqual({
    id: decided.id,
    revision: 1,
  })
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば断る", async () => {
  const replay = creditLimitEntityOf()
  const { saved, execute } = record({ replay, hasPending: true })
  expect(await execute({ ...replay.version }, { isCounterpartyCurrent: false })).toEqual({
    id: replay.id,
    revision: 1,
  })
  expect(await execute({ ...replay.version, limit_minor: 1 })).toMatchObject({
    constructor: ConflictError,
    code: "idempotency_key_reused",
  })
  expect(saved).toEqual([])
})
