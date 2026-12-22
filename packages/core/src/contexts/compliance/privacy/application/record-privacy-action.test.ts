import { NotFoundError } from "@open-base/core/lib/errors"
import { unitContext } from "@open-base/core/lib/database/context.test-support"
import { expect, test } from "vitest"
import { RecordPrivacyAction } from "@open-base/core/compliance/privacy/application/record-privacy-action"
import {
  actionStoreOf,
  guardOf,
  stateOf,
} from "@open-base/core/compliance/privacy/test/application.test-support"
import {
  nextId,
  personId,
  requestOf,
  failureOf,
} from "@open-base/core/compliance/privacy/test/privacy.test-support"

test("訂正は所有する業務の版を確かめた文を同じバッチに並べ、参照だけを残す", async () => {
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
      checkCorrection: async () => [guardOf("person:2")],
    }).execute({ ...action, key: "key" }),
  ).toEqual({ id: action.id, revision: 1 })
  expect(saved[0]?.references).toEqual([guardOf("revision:1"), guardOf("person:2")])
  expect(
    failureOf(
      await new RecordPrivacyAction(unitContext, {
        ...store,
        checkCorrection: async () => new NotFoundError("person_revision_not_found"),
      }).execute({ ...action, id: nextId(), key: "key" }),
    ),
  ).toEqual([NotFoundError, "person_revision_not_found"])
})
