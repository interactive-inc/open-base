import { expect, test } from "vitest"
import { registerOrganization } from "@open-base/core/external/organization/application/register-organization"
import type { OrganizationEntity } from "@open-base/core/external/organization/domain/entities/organization.entity"
import { OrganizationRegistrationEntity } from "@open-base/core/external/organization/domain/entities/organization-registration.entity"
import type {
  OrganizationCommand,
  OrganizationRegistration,
} from "@open-base/core/external/organization/domain/organization-command"
import {
  organizationOf,
  otherOrganizationId,
} from "@open-base/core/external/organization/domain/organization.test-support"

const newId = "7c9e6679-7425-40de-944b-e07fc1f90ae7"
const crm = { kind: "crm-account", id: "A-1" }
const page = { kind: "doc-page", id: "p-1" }
const latestGuard = { name: "latest" } as unknown as D1PreparedStatement
const receiptStatement = { name: "receipt" } as unknown as D1PreparedStatement

const registrationOf = (
  extra: Partial<OrganizationRegistration> = {},
): OrganizationRegistration => ({
  name: "Example Holdings",
  aliases: [],
  links: [crm],
  reason: "Imported from the CRM",
  ...extra,
})

function fake(
  state: {
    matches?: OrganizationCommand[]
    replay?: boolean
    receipt?: OrganizationRegistrationEntity
    conflicts?: number
  } = {},
) {
  const saved: Array<{ organization: OrganizationEntity; after: readonly D1PreparedStatement[] }> =
    []
  const receipts: Array<{
    receipt: OrganizationRegistrationEntity
    references: readonly D1PreparedStatement[]
  }> = []
  const disclosed: Array<ReadonlyArray<{ id: string; revision: number }>> = []
  const prepared: OrganizationRegistrationEntity[] = []
  let conflicts = state.conflicts ?? 0
  const context = {
    organizations: {
      findByLinks: async () => state.matches ?? [],
      load: async () => ({
        replay: state.replay ? { snapshot: organizationOf(), revision: 1 } : null,
        latest: null,
      }),
      requireLatestRevision: () => latestGuard,
      disclose: async (records: ReadonlyArray<{ id: string; revision: number }>) => {
        disclosed.push(records)
      },
      save: async (
        organization: OrganizationEntity,
        _key: string,
        _references: readonly D1PreparedStatement[],
        after: readonly D1PreparedStatement[] = [],
      ) => {
        if (conflicts > 0) {
          conflicts -= 1
          return "catalog_write_conflict" as const
        }
        saved.push({ organization, after })
        return {
          id: organization.snapshot.id,
          revision: organization.snapshot.expected_revision + 1,
        }
      },
    },
    registrations: {
      find: async () => state.receipt ?? null,
      prepareSave: (receipt: OrganizationRegistrationEntity) => {
        prepared.push(receipt)
        return receiptStatement
      },
      save: async (
        receipt: OrganizationRegistrationEntity,
        references: readonly D1PreparedStatement[],
      ) => {
        receipts.push({ receipt, references })
        return receipt.result
      },
    },
    newId: () => newId,
  }
  return { context, saved, receipts, disclosed, prepared }
}

test("外部リンクを持つ組織が無ければ最初の版を作り、受付を版と同じバッチに並べる", async () => {
  const { context, saved, prepared } = fake()
  const result = await registerOrganization(
    context,
    registrationOf({ aliases: ["Example Holdings", "Example"] }),
    "key",
  )
  expect(result).toEqual({ id: newId, revision: 1, outcome: "created" })
  expect(saved[0]?.organization.snapshot).toMatchObject({
    id: newId,
    expected_revision: 0,
    name: "Example Holdings",
    aliases: ["Example"],
    links: [crm],
    corporate_number: null,
    status: "active",
  })
  expect(saved[0]?.after).toEqual([receiptStatement])
  expect(prepared[0]?.snapshot).toMatchObject({ organization_id: newId, outcome: "created" })
})

test("外部リンクで見つけた組織に、足りない外部リンクと渡した名称を別名として足す", async () => {
  const current = organizationOf({ name: "Example Holdings", aliases: ["Example"], links: [crm] })
  const { context, saved } = fake({ matches: [current] })
  const result = await registerOrganization(
    context,
    registrationOf({ name: "Example Holdings Co.", links: [crm, page] }),
    "key",
  )
  expect(result).toEqual({ id: current.id, revision: 2, outcome: "updated" })
  expect(saved[0]?.organization.snapshot).toMatchObject({
    expected_revision: 1,
    name: "Example Holdings",
    aliases: ["Example", "Example Holdings Co."],
    links: [crm, page],
    corporate_number: current.corporate_number,
    reason: "Imported from the CRM",
  })
})

test("足すものが無ければ版を足さず、読んだ版が最新のままであることを確かめて受付だけを残す", async () => {
  const current = organizationOf({ links: [crm] })
  const { context, saved, receipts, disclosed } = fake({ matches: [current] })
  const result = await registerOrganization(
    context,
    registrationOf({ name: current.name, aliases: current.aliases }),
    "key",
  )
  expect(result).toEqual({ id: current.id, revision: 1, outcome: "unchanged" })
  expect(saved).toEqual([])
  expect(receipts[0]?.references).toEqual([latestGuard])
  expect(disclosed).toEqual([[{ id: current.id, revision: 1 }]])
})

test("外部リンクが別々の組織に付いていれば選ばず、何も書かない", async () => {
  const one = organizationOf({ links: [crm] })
  const two = organizationOf({ id: otherOrganizationId, links: [page] })
  const { context, saved, receipts } = fake({ matches: [one, two] })
  expect(
    await registerOrganization(context, registrationOf({ links: [crm, page] }), "key"),
  ).toEqual({ failure: "organization_ambiguous", organization_ids: [one.id, two.id] })
  expect(saved).toEqual([])
  expect(receipts).toEqual([])
})

test("同じ冪等キーの再送は受付の結果を返し、内容が違えば拒否し、別の書き込みに使った鍵は使えない", async () => {
  const first = fake()
  await registerOrganization(first.context, registrationOf(), "key")
  const receipt = first.prepared[0]!
  const replayed = fake({ receipt })
  expect(await registerOrganization(replayed.context, registrationOf(), "key")).toEqual({
    id: newId,
    revision: 1,
    outcome: "created",
  })
  expect(
    await registerOrganization(replayed.context, registrationOf({ name: "Other" }), "key"),
  ).toBe("idempotency_key_reused")
  expect(replayed.saved).toEqual([])
  expect(await registerOrganization(fake({ replay: true }).context, registrationOf(), "key")).toBe(
    "idempotency_key_reused",
  )
})

test("読んでから書くまでに別の要求が書けば読み直し、続けば競合を返す", async () => {
  const retried = fake({ conflicts: 1 })
  expect(await registerOrganization(retried.context, registrationOf(), "key")).toMatchObject({
    outcome: "created",
  })
  expect(await registerOrganization(fake({ conflicts: 3 }).context, registrationOf(), "key")).toBe(
    "catalog_write_conflict",
  )
})

test("別名か外部リンクが上限を超える登録は書かない", async () => {
  const current = organizationOf({
    aliases: Array.from({ length: 20 }, (_, index) => `Alias ${index}`),
    links: [crm],
  })
  const { context, saved } = fake({ matches: [current] })
  expect(await registerOrganization(context, registrationOf({ name: "New name" }), "key")).toBe(
    "organization_registration_limit_exceeded",
  )
  expect(saved).toEqual([])
})
