import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import { PrivacyProvisionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-provision.repository"
import { ReadShareholdersLinkedTo } from "@open-base/core/governance/shareholder/interface/queries/read-shareholders-linked-to"
import { ReadShareholder } from "@open-base/core/governance/shareholder/interface/queries/read-shareholder"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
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

/** 書き出しの元の偽物。呼ばれた元を残す。 */
function sourcesOf(records: { id: string; revision: number }[] = [], linked: string[] = []) {
  const asked: string[] = []
  const dependencies = {
    provisionsRepository: repositoryFake(PrivacyProvisionRepository, {
      referencesOf: async () => {
        asked.push("provision")
        return []
      },
      export: async () => [],
    }),
    readShareholdersLinkedTo: repositoryFake(ReadShareholdersLinkedTo, {
      execute: async () => {
        asked.push("shareholder")
        return linked.map((id) => ({ shareholder_id: id, link_revision: 1 }))
      },
    }),
    readShareholder: repositoryFake(ReadShareholder, { execute: async () => null }),
    recordOwners: {
      exportInquiries: async () => {
        asked.push("inquiry")
        return { records, withheld: 0, exported: { body: "Exported text" } }
      },
      eraseInquiry: async () => {
        throw new Error("unexpected erasure")
      },
      requestEmployeeErasure: async () => {
        throw new Error("unexpected erasure")
      },
    },
  }
  return { asked, dependencies }
}

test("書き出した記録の識別子と版だけを残し、中身は応答で返す", async () => {
  const request = requestOf({ status: "in_progress" })
  const { store, saved } = actionStoreOf(stateOf(request))
  const records = [{ id: nextId(), revision: 2 }]
  const result = await new RecordPrivacyDisclosure(unitContext, {
    ...store,
    ...sourcesOf(records).dependencies,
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
    exported: { inquiry: { body: "Exported text" }, provision: [] },
  })
  expect(JSON.stringify(saved[0])).not.toContain("Exported text")
})

test("本人確認の前と、第三者提供の記録の開示の請求での問い合わせは書き出さない", async () => {
  const { asked, dependencies } = sourcesOf()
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

test("台帳にいない請求者の記録は探さず、結び付いた記載を読めなければ書き出さない", async () => {
  const { asked, dependencies } = sourcesOf([], [nextId()])
  const unknown = actionStoreOf(
    stateOf(requestOf({ requester: { type: "unknown", name: "Alex Example", contact: null } })),
  )
  for (const source of ["provision", "shareholder", "inquiry"] as const) {
    expect(
      failureOf(
        await new RecordPrivacyDisclosure(unitContext, {
          ...unknown.store,
          ...dependencies,
        }).execute({ id: nextId(), request_id: nextId(), sources: [source], key: "key" }),
      ),
    ).toEqual([ConflictError, "privacy_requester_not_linked"])
  }
  expect(asked).toEqual([])
  const known = actionStoreOf(stateOf(requestOf()))
  expect(
    failureOf(
      await new RecordPrivacyDisclosure(unitContext, { ...known.store, ...dependencies }).execute({
        id: nextId(),
        request_id: nextId(),
        sources: ["shareholder"],
        key: "key",
      }),
    ),
  ).toEqual([UnavailableError, "shareholder_register_unavailable"])
  expect(known.saved).toEqual([])
})
