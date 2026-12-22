import { ConflictError } from "@open-base/core/lib/errors"
import { type PrivacyDisclosureSource } from "@open-base/core/compliance/privacy/lib/privacy-action-rules"
import { unitContext } from "@open-base/core/lib/database/context.test-support"
import { expect, test } from "vitest"
import { RecordPrivacyDisclosure } from "@open-base/core/compliance/privacy/application/record-privacy-disclosure"
import {
  actionStoreOf,
  stateOf,
} from "@open-base/core/compliance/privacy/test/application.test-support"
import {
  nextId,
  requestOf,
  failureOf,
} from "@open-base/core/compliance/privacy/test/privacy.test-support"

test("書き出した記録の識別子と版だけを残し、中身は応答で返す", async () => {
  const request = requestOf({ status: "in_progress" })
  const { store, saved } = actionStoreOf(stateOf(request))
  const records = [{ id: nextId(), revision: 2 }]
  const result = await new RecordPrivacyDisclosure(unitContext, {
    ...store,
    exportSource: async (source) => ({
      reference: { source, records: source === "inquiry" ? records : [], withheld: 0 },
      exported: { source, body: "Exported text" },
    }),
  }).execute({
    id: nextId(),
    request_id: request.id,
    sources: ["inquiry", "provision"],
    key: "key",
  })
  expect(result).toMatchObject({
    references: [
      { source: "inquiry", records },
      { source: "provision", records: [] },
    ],
    exported: { inquiry: { source: "inquiry" } },
  })
  expect(JSON.stringify(saved[0]?.action)).not.toContain("Exported text")
})

test("本人確認の前と、第三者提供の記録の開示の請求での問い合わせは書き出さない", async () => {
  const asked: string[] = []
  const dependencies = {
    exportSource: async (source: PrivacyDisclosureSource) => {
      asked.push(source)
      return { reference: { source, records: [], withheld: 0 }, exported: null }
    },
  }
  const unverified = actionStoreOf(
    stateOf(requestOf(), { verification: { requester: null, agent: null } }),
  )
  expect(
    failureOf(
      await new RecordPrivacyDisclosure(unitContext, {
        ...unverified.store,
        ...dependencies,
      }).execute({
        id: nextId(),
        request_id: nextId(),
        sources: ["inquiry"],
        key: "key",
      }),
    ),
  ).toEqual([ConflictError, "privacy_identity_unverified"])
  const records = actionStoreOf(stateOf(requestOf({ kind: "provision_record_disclosure" })))
  expect(
    failureOf(
      await new RecordPrivacyDisclosure(unitContext, { ...records.store, ...dependencies }).execute(
        {
          id: nextId(),
          request_id: nextId(),
          sources: ["inquiry"],
          key: "key",
        },
      ),
    ),
  ).toEqual([ConflictError, "privacy_action_kind_mismatch"])
  expect(asked).toEqual([])
})
