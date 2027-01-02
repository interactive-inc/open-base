import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { PrivacyRecordOwners } from "@open-base/core/compliance/privacy/infrastructure/adapters/privacy-record-owners"
import { PrivacyShareholderLinkAdapter } from "@open-base/core/compliance/privacy/infrastructure/adapters/privacy-shareholder-link.adapter"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { expect, test } from "vitest"
import { HandOffPrivacyErasure } from "@open-base/core/compliance/privacy/application/hand-off-privacy-erasure"
import {
  actionStoreOf,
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

const linkedShareholderId = nextId()

function handOffOf(
  outcome: Exclude<Awaited<ReturnType<PrivacyRecordOwners["eraseInquiry"]>>, Error>,
) {
  const calls: string[] = []
  return {
    calls,
    owners: {
      recordOwners: {
        exportInquiries: async () => {
          throw new Error("unexpected export")
        },
        eraseInquiry: async (props) => {
          calls.push(`inquiry:${props.actionId}`)
          return outcome
        },
        prepareHealthErasure: async () => {
          throw new Error("unexpected health erasure")
        },
        requestEmployeeErasure: async (props) => {
          calls.push(`employee:${props.actionId}:${props.employeeId}`)
          return outcome
        },
      } satisfies PrivacyRecordOwners,
      shareholderLinkAdapter: repositoryFake(PrivacyShareholderLinkAdapter, {
        execute: async (props) => {
          calls.push(`shareholder:${props.personId}`)
          return props.shareholderId === linkedShareholderId
        },
      }),
    },
  }
}

test("従業員の消去は個人データの消去の申請に渡し、申請の番号を記録する", async () => {
  const { store, saved } = actionStoreOf(stateOf(erasureRequest))
  const { calls, owners } = handOffOf({
    type: "handed_off",
    application_number: 3,
    preserved_count: 1,
  })
  const id = nextId()
  const result = await new HandOffPrivacyErasure(unitContext, {
    ...store,
    ...owners,
  }).execute({
    id,
    request_id: erasureRequest.id,
    target: { type: "employee", employee_id: employeeId, template_code: "erasure" },
    blocked: null,
    key: "key",
  })
  expect(result).toMatchObject({ id, outcome: { type: "handed_off", application_number: 3 } })
  expect(calls).toEqual([`employee:${id}:${employeeId}`])
  expect(saved[0]).toMatchObject({ requestId: erasureRequest.id, requestRevision: 1 })
})

test("保全で消せないと分かっているときは引き渡さず、理由だけを残す", async () => {
  const { store, saved } = actionStoreOf(stateOf(erasureRequest))
  const { calls, owners } = handOffOf({ type: "erased", revision: 1 })
  const result = await new HandOffPrivacyErasure(unitContext, {
    ...store,
    ...owners,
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
  const { owners, calls } = handOffOf({ type: "erased", revision: 1 })
  const other = actionStoreOf(stateOf(erasureRequest))
  expect(
    failureOf(
      await new HandOffPrivacyErasure(unitContext, { ...other.store, ...owners }).execute({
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
      await new HandOffPrivacyErasure(unitContext, { ...other.store, ...owners }).execute({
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
      await new HandOffPrivacyErasure(unitContext, { ...other.store, ...owners }).execute({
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
      await new HandOffPrivacyErasure(unitContext, { ...unverified.store, ...owners }).execute({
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

test("株主名簿の記載は請求者の人物に結び付いていることを確かめ、名簿に残す義務の理由を記録する", async () => {
  const ofPerson = requestOf({
    kind: "erasure",
    requester: { type: "person", person_id: personId },
    status: "in_progress",
  })
  const { store, saved } = actionStoreOf(stateOf(ofPerson))
  const { calls, owners } = handOffOf({ type: "erased", revision: 1 })
  const id = nextId()
  const result = await new HandOffPrivacyErasure(unitContext, {
    ...store,
    ...owners,
  }).execute({
    id,
    request_id: ofPerson.id,
    target: { type: "shareholder", shareholder_id: linkedShareholderId },
    blocked: null,
    key: "key",
  })
  expect(result).toMatchObject({ outcome: { type: "blocked", reason_kind: "statutory_retention" } })
  expect(calls).toEqual([`shareholder:${personId}`])
  expect(saved).toHaveLength(1)
  expect(
    failureOf(
      await new HandOffPrivacyErasure(unitContext, { ...store, ...owners }).execute({
        id: nextId(),
        request_id: ofPerson.id,
        target: { type: "shareholder", shareholder_id: nextId() },
        blocked: null,
        key: "key",
      }),
    ),
  ).toEqual([NotFoundError, "shareholder_link_not_found"])
  expect(saved).toHaveLength(1)
})
