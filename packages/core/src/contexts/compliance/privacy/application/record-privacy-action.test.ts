import { NotFoundError } from "@open-base/core/lib/errors"
import { unitContext } from "@open-base/core/lib/database/context.test-support"
import { expect, test } from "vitest"
import { RecordPrivacyAction } from "@open-base/core/compliance/privacy/application/record-privacy-action"
import {
  actionStoreOf,
  stateOf,
} from "@open-base/core/compliance/privacy/test/application.test-support"
import {
  nextId,
  personId,
  requestOf,
  failureOf,
} from "@open-base/core/compliance/privacy/test/privacy.test-support"

const recorded = {
  isPersonRevisionRecorded: true,
  isEmployeeRevisionRecorded: true,
  isInquiryCorrectionRecorded: true,
}

test("訂正は所有する業務の版が記録されていることを確かめ、参照だけを残す", async () => {
  const request = requestOf({ kind: "correction", status: "in_progress" })
  const { store, saved } = actionStoreOf(stateOf(request))
  const action = {
    id: nextId(),
    expected_revision: 0 as const,
    request_id: request.id,
    action: {
      kind: "correction" as const,
      target: { type: "person" as const, person_id: personId, revision: 2 },
      description: "Corrected the spelling of the name",
    },
  }
  expect(
    await new RecordPrivacyAction(unitContext, {
      ...store,
    }).execute({ ...action, key: "key", ...recorded }),
  ).toEqual({ id: action.id, revision: 1 })
  expect(saved[0]).toMatchObject({ requestId: request.id, requestRevision: 1 })
  expect(
    failureOf(
      await new RecordPrivacyAction(unitContext, {
        ...store,
      }).execute({
        ...action,
        id: nextId(),
        key: "key",
        ...recorded,
        isPersonRevisionRecorded: false,
      }),
    ),
  ).toEqual([NotFoundError, "person_revision_not_found"])
})

test("従業員の版と問い合わせの訂正が記録されていなければ、理由ごとの符号で断る", async () => {
  const request = requestOf({ kind: "correction", status: "in_progress" })
  const { store, saved } = actionStoreOf(stateOf(request))
  const targets = [
    [
      { type: "employee" as const, employee_id: nextId(), revision: 2 },
      "employee_revision_not_found",
    ],
    [
      { type: "inquiry_entry" as const, inquiry_id: nextId(), entry_id: nextId() },
      "inquiry_correction_not_found",
    ],
  ] as const
  for (const [target, code] of targets) {
    expect(
      failureOf(
        await new RecordPrivacyAction(unitContext, {
          ...store,
        }).execute({
          id: nextId(),
          expected_revision: 0,
          request_id: request.id,
          action: { kind: "correction", target, description: "Corrected" },
          key: "key",
          isPersonRevisionRecorded: true,
          isEmployeeRevisionRecorded: false,
          isInquiryCorrectionRecorded: false,
        }),
      ),
    ).toEqual([NotFoundError, code])
  }
  expect(saved).toEqual([])
})
