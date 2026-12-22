import { ConflictError } from "@open-base/core/lib/errors"
import { type PrivacyErasureOutcome } from "@open-base/core/compliance/privacy/lib/privacy-action-rules"
import { unitContext } from "@open-base/core/lib/database/context.test-support"
import { expect, test } from "vitest"
import { HandOffPrivacyErasure } from "@open-base/core/compliance/privacy/application/hand-off-privacy-erasure"
import {
  actionStoreOf,
  guardOf,
  stateOf,
} from "@open-base/core/compliance/privacy/test/application.test-support"
import {
  employeeId,
  nextId,
  personId,
  requestOf,
  failureOf,
} from "@open-base/core/compliance/privacy/test/privacy.test-support"

const erasureRequest = requestOf({
  kind: "erasure",
  requester: { type: "employee", employee_id: employeeId },
  status: "in_progress",
})

function handOffOf(outcome: PrivacyErasureOutcome) {
  const calls: string[] = []
  return {
    calls,
    handOff: async (target: { type: string }, actionId: string, requester: { type: string }) => {
      calls.push(`${target.type}:${actionId}:${requester.type}`)
      return outcome
    },
  }
}

test("従業員の消去は個人データの消去の申請に渡し、申請の番号を記録する", async () => {
  const { store, saved } = actionStoreOf(stateOf(erasureRequest))
  const { calls, handOff } = handOffOf({
    type: "handed_off",
    application_number: 3,
    preserved_count: 1,
  })
  const id = nextId()
  const result = await new HandOffPrivacyErasure(unitContext, {
    ...store,
    handOff,
  }).execute({
    id,
    request_id: erasureRequest.id,
    target: { type: "employee", employee_id: employeeId, template_code: "erasure" },
    blocked: null,
    key: "key",
  })
  expect(result).toMatchObject({ id, outcome: { type: "handed_off", application_number: 3 } })
  expect(calls).toEqual([`employee:${id}:employee`])
  expect(saved[0]?.references).toEqual([guardOf("revision:1")])
})

test("保全で消せないと分かっているときは引き渡さず、理由だけを残す", async () => {
  const { store, saved } = actionStoreOf(stateOf(erasureRequest))
  const { calls, handOff } = handOffOf({ type: "erased", revision: 1 })
  const result = await new HandOffPrivacyErasure(unitContext, {
    ...store,
    handOff,
  }).execute({
    id: nextId(),
    request_id: erasureRequest.id,
    target: { type: "other", owner: "paper archive", description: "Signed forms" },
    blocked: { reason_kind: "legal_hold", detail: "Held for a pending dispute" },
    key: "key",
  })
  expect(result).toMatchObject({ outcome: { type: "blocked", reason_kind: "legal_hold" } })
  expect(calls).toEqual([])
  expect(saved).toHaveLength(1)
})

test("引き渡し先の無い記録、別の従業員、本人確認の無い請求には引き渡さない", async () => {
  const { handOff, calls } = handOffOf({ type: "erased", revision: 1 })
  const other = actionStoreOf(stateOf(erasureRequest))
  expect(
    failureOf(
      await new HandOffPrivacyErasure(unitContext, { ...other.store, handOff }).execute({
        id: nextId(),
        request_id: erasureRequest.id,
        target: { type: "other", owner: "paper archive", description: "Signed forms" },
        blocked: null,
        key: "key",
      }),
    ),
  ).toEqual([ConflictError, "privacy_erasure_owner_unknown"])
  expect(
    failureOf(
      await new HandOffPrivacyErasure(unitContext, { ...other.store, handOff }).execute({
        id: nextId(),
        request_id: erasureRequest.id,
        target: { type: "employee", employee_id: nextId(), template_code: "erasure" },
        blocked: null,
        key: "key",
      }),
    ),
  ).toEqual([ConflictError, "privacy_erasure_target_mismatch"])
  // 株主名簿の記載は社外の人物の請求に限り、従業員の請求からは引き渡さない。
  expect(
    failureOf(
      await new HandOffPrivacyErasure(unitContext, { ...other.store, handOff }).execute({
        id: nextId(),
        request_id: erasureRequest.id,
        target: { type: "shareholder", shareholder_id: nextId() },
        blocked: null,
        key: "key",
      }),
    ),
  ).toEqual([ConflictError, "privacy_erasure_target_mismatch"])
  const unverified = actionStoreOf(
    stateOf(erasureRequest, { verification: { requester: "failed", agent: null } }),
  )
  expect(
    failureOf(
      await new HandOffPrivacyErasure(unitContext, { ...unverified.store, handOff }).execute({
        id: nextId(),
        request_id: erasureRequest.id,
        target: { type: "inquiry", inquiry_id: nextId(), basis: "retention_expired" },
        blocked: null,
        key: "key",
      }),
    ),
  ).toEqual([ConflictError, "privacy_identity_unverified"])
  expect(calls).toEqual([])
})

test("株主名簿の記載は請求者の人物とともに渡し、名簿に残す義務の理由を記録する", async () => {
  const ofPerson = requestOf({
    kind: "erasure",
    requester: { type: "person", person_id: personId },
    status: "in_progress",
  })
  const { store, saved } = actionStoreOf(stateOf(ofPerson))
  const { calls, handOff } = handOffOf({
    type: "blocked",
    reason_kind: "statutory_retention",
    detail: "Kept in the shareholder register",
  })
  const id = nextId()
  const result = await new HandOffPrivacyErasure(unitContext, {
    ...store,
    handOff,
  }).execute({
    id,
    request_id: ofPerson.id,
    target: { type: "shareholder", shareholder_id: nextId() },
    blocked: null,
    key: "key",
  })
  expect(result).toMatchObject({ outcome: { type: "blocked", reason_kind: "statutory_retention" } })
  expect(calls).toEqual([`shareholder:${id}:person`])
  expect(saved).toHaveLength(1)
})
