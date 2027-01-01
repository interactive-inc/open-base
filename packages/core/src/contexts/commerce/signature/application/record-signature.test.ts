import { expect, test } from "vitest"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { RecordSignature } from "@open-base/core/commerce/signature/application/record-signature"
import { SignatureEntity } from "@open-base/core/commerce/signature/domain/entities/signature.entity"
import { SignatureChangeValue } from "@open-base/core/commerce/signature/domain/values/signature-change.value"
import { SignatureRepository } from "@open-base/core/commerce/signature/infrastructure/repositories/signature.repository"
import {
  completedAfter,
  sentAfter,
  signatureOf,
} from "@open-base/core/commerce/signature/test/signature.test-support"

type Fields = ReturnType<typeof signatureOf>

const known = { isSubjectKnown: true, isSubjectCancelled: false, areContactsKnown: true }

function record(state: { latest?: Fields; replay?: Fields; isTaken?: boolean } = {}) {
  const saved: SignatureEntity[] = []
  const entityOf = (fields: Fields | undefined) =>
    fields
      ? new SignatureEntity({
          version: new SignatureChangeValue({ expires_on: null, transaction: null, ...fields }),
          addedDocuments: [],
        })
      : null
  const signatureRepository = repositoryFake(SignatureRepository, {
    load: async () => ({ replay: entityOf(state.replay), latest: entityOf(state.latest) }),
    isExternalDocumentTaken: async () => state.isTaken ?? false,
    save: async (signature: SignatureEntity) => {
      saved.push(signature)
      return { id: signature.id, revision: signature.revision }
    },
  })
  const useCase = new RecordSignature(unitContext, { signatureRepository })
  return {
    saved,
    execute: (fields: Fields, answers: Partial<typeof known> = {}) =>
      useCase.execute({ ...fields, key: "key", today: "2027-04-10", ...known, ...answers }),
  }
}

test("指す先と連絡先のその版が記録されているときだけ保存する", async () => {
  const prepared = signatureOf()
  const { saved, execute } = record()
  expect(await execute(prepared, { isSubjectKnown: false })).toMatchObject({
    constructor: NotFoundError,
    code: "signature_subject_not_found",
  })
  expect(await execute(prepared, { areContactsKnown: false })).toMatchObject({
    constructor: NotFoundError,
    code: "signature_contact_not_found",
  })
  expect(saved).toEqual([])
  expect(await execute(prepared)).toEqual({ id: prepared.id, revision: 1 })
})

test("取り消した商談は新しく指せず、前から指す記録は進められる", async () => {
  const subject = { type: "opportunity", id: crypto.randomUUID(), revision: 1 } as const
  const prepared = signatureOf({ subject })
  const { saved, execute } = record()
  expect(await execute(prepared, { isSubjectCancelled: true })).toMatchObject({
    constructor: ConflictError,
    code: "signature_opportunity_cancelled",
  })
  expect(saved).toEqual([])
  expect(
    await record({ latest: prepared }).execute(sentAfter(prepared), { isSubjectCancelled: true }),
  ).toEqual({ id: prepared.id, revision: 2 })
})

test("外の書類を別の記録が持てば断り、進めない版は、その前に状態の理由で断る", async () => {
  const latest = signatureOf()
  const sent = sentAfter(latest)
  const { saved, execute } = record({ latest, isTaken: true })
  expect(await execute(sent)).toMatchObject({
    constructor: ConflictError,
    code: "signature_external_document_taken",
  })
  expect(
    await execute(
      { ...completedAfter(sent), expected_revision: 1 },
      { isSubjectKnown: false, areContactsKnown: false },
    ),
  ).toMatchObject({ constructor: ConflictError, code: "signature_not_sent" })
  expect(saved).toEqual([])
  expect(await record({ latest }).execute(sent)).toEqual({ id: latest.id, revision: 2 })
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば断る", async () => {
  const replay = signatureOf()
  const { saved, execute } = record({ replay, latest: sentAfter(replay) })
  expect(await execute(replay, { isSubjectKnown: false })).toEqual({ id: replay.id, revision: 1 })
  for (const other of [
    { reason: "Other" },
    { expires_on: "2027-04-30" },
    {
      transaction: {
        on: "2027-04-03",
        counterparty_name: "Buyer",
        currency: "JPY",
        amount_minor: 500,
      },
    },
  ]) {
    expect(await execute({ ...replay, ...other })).toMatchObject({
      constructor: ConflictError,
      code: "idempotency_key_reused",
    })
  }
  expect(saved).toEqual([])
})
