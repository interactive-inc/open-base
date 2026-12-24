import { ConflictError } from "@open-base/core/lib/errors"
import { OrganizationAmbiguousError } from "@open-base/core/external/organization/domain/errors"
import {
  createUnitContext,
  repositoryFake,
} from "@open-base/core/lib/database/context.test-support"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { OrganizationRegistrationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-registration.repository"
import { expect, test } from "vitest"
import { RegisterOrganization } from "@open-base/core/external/organization/application/register-organization"
import { OrganizationEntity } from "@open-base/core/external/organization/domain/entities/organization.entity"
import { OrganizationRegistrationEntity } from "@open-base/core/external/organization/domain/entities/organization-registration.entity"
import { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"
import type { OrganizationRegistrationValue } from "@open-base/core/external/organization/domain/values/organization-registration.value"
import {
  organizationOf,
  otherOrganizationId,
} from "@open-base/core/external/organization/test/organization.test-support"

type Fields = ConstructorParameters<typeof OrganizationChangeValue>[0]
type Registration = ConstructorParameters<typeof OrganizationRegistrationValue>[0]

const newId = "7c9e6679-7425-40de-944b-e07fc1f90ae7"
const crm = { kind: "crm-account", id: "A-1" }
const page = { kind: "doc-page", id: "p-1" }
const unitContext = createUnitContext(
  () => new Date(0),
  () => newId,
)

const registrationOf = (extra: Partial<Registration> = {}): Registration => ({
  name: "Example Holdings",
  aliases: [],
  links: [crm],
  reason: "Imported from the CRM",
  ...extra,
})

function fake(
  state: {
    matches?: Fields[]
    replay?: boolean
    receipt?: OrganizationRegistrationEntity
    conflicts?: number
  } = {},
) {
  const saved: Array<{ organization: OrganizationEntity }> = []
  const receipts: OrganizationRegistrationEntity[] = []
  const disclosed: Array<ReadonlyArray<{ id: string; revision: number }>> = []
  const prepared: OrganizationRegistrationEntity[] = []
  const searched: Array<ReadonlyArray<{ kind: string; id: string }>> = []
  let conflicts = state.conflicts ?? 0
  const context = {
    organizationsRepository: repositoryFake(OrganizationRepository, {
      findByLinks: async (wanted: ReadonlyArray<{ kind: string; id: string }>) => {
        searched.push(wanted)
        return (state.matches ?? []).map(
          (match) => new OrganizationEntity({ version: new OrganizationChangeValue(match) }),
        )
      },
      load: async () => ({
        replay: state.replay
          ? new OrganizationEntity({ version: new OrganizationChangeValue(organizationOf()) })
          : null,
        latest: null,
      }),
      disclose: async (records: ReadonlyArray<{ id: string; revision: number }>) => {
        disclosed.push(records)
      },
      save: async (
        organization: OrganizationEntity,
        _key: string,
        receipt?: OrganizationRegistrationEntity,
      ) => {
        if (conflicts > 0) {
          conflicts -= 1
          return new ConflictError("catalog_write_conflict")
        }
        saved.push({ organization })
        if (receipt) {
          prepared.push(receipt)
        }
        return {
          id: organization.id,
          revision: organization.revision,
        }
      },
    }),
    registrationsRepository: repositoryFake(OrganizationRegistrationRepository, {
      find: async () => state.receipt ?? null,
      save: async (receipt: OrganizationRegistrationEntity) => {
        receipts.push(receipt)
        return receipt.result
      },
    }),
  }
  return { context, saved, receipts, disclosed, prepared, searched }
}

test("外部リンクを持つ組織が無ければ最初の版を作り、受付を版と一緒に保存する", async () => {
  const { context, saved, prepared } = fake()
  const result = await new RegisterOrganization(unitContext, context).execute({
    ...registrationOf({ aliases: ["Example Holdings", "Example"] }),
    key: "key",
  })
  expect(result).toEqual({ id: newId, revision: 1, outcome: "created" })
  expect(saved[0]?.organization.version).toMatchObject({
    id: newId,
    expected_revision: 0,
    name: "Example Holdings",
    aliases: ["Example"],
    links: [crm],
    corporate_number: null,
    status: "active",
  })
  expect(prepared[0]).toMatchObject({ organizationId: newId, outcome: "created" })
})

test("外部リンクで見つけた組織に、足りない外部リンクと渡した名称を別名として足す", async () => {
  const current = organizationOf({ name: "Example Holdings", aliases: ["Example"], links: [crm] })
  const { context, saved } = fake({ matches: [current] })
  const result = await new RegisterOrganization(unitContext, context).execute({
    ...registrationOf({ name: "Example Holdings Co.", links: [crm, page] }),
    key: "key",
  })
  expect(result).toEqual({ id: current.id, revision: 2, outcome: "updated" })
  expect(saved[0]?.organization.version).toMatchObject({
    expected_revision: 1,
    name: "Example Holdings",
    aliases: ["Example", "Example Holdings Co."],
    links: [crm, page],
    corporate_number: current.corporate_number,
    reason: "Imported from the CRM",
  })
})

test("足すものが無ければ版を足さず、読んだ版の受付だけを残す", async () => {
  const current = organizationOf({ links: [crm] })
  const { context, saved, receipts, disclosed } = fake({ matches: [current] })
  const result = await new RegisterOrganization(unitContext, context).execute({
    ...registrationOf({ name: current.name, aliases: current.aliases }),
    key: "key",
  })
  expect(result).toEqual({ id: current.id, revision: 1, outcome: "unchanged" })
  expect(saved).toEqual([])
  expect(receipts[0]).toMatchObject({
    organizationId: current.id,
    revision: 1,
    outcome: "unchanged",
  })
  expect(disclosed).toEqual([[{ id: current.id, revision: 1 }]])
})

test("照合だけに使う外部リンクも組織を探すのに使い、組織には足さない", async () => {
  const current = organizationOf({ links: [crm] })
  const found = fake({ matches: [current] })
  expect(
    await new RegisterOrganization(unitContext, found.context).execute({
      ...registrationOf({ name: current.name, links: [page], matchLinks: [crm] }),
      key: "key",
    }),
  ).toEqual({ id: current.id, revision: 2, outcome: "updated" })
  expect(found.searched).toEqual([[page, crm]])
  expect(found.saved[0]?.organization.version.links).toEqual([crm, page])

  const missing = fake()
  expect(
    await new RegisterOrganization(unitContext, missing.context).execute({
      ...registrationOf({ links: [page], matchLinks: [crm] }),
      key: "key",
    }),
  ).toMatchObject({ outcome: "created" })
  expect(missing.saved[0]?.organization.version.links).toEqual([page])
})

test("外部リンクが別々の組織に付いていれば選ばず、何も書かない", async () => {
  const one = organizationOf({ links: [crm] })
  const two = organizationOf({ id: otherOrganizationId, links: [page] })
  const { context, saved, receipts } = fake({ matches: [one, two] })
  const refusal = await new RegisterOrganization(unitContext, context).execute({
    ...registrationOf({ links: [crm, page] }),
    key: "key",
  })
  expect(refusal).toBeInstanceOf(OrganizationAmbiguousError)
  expect(refusal).toBeInstanceOf(ConflictError)
  expect(refusal).toMatchObject({
    code: "organization_ambiguous",
    organizationIds: [one.id, two.id],
  })
  expect(saved).toEqual([])
  expect(receipts).toEqual([])
})

test("同じ冪等キーの再送は受付の結果を返し、内容が違えば拒否し、別の書き込みに使った鍵は使えない", async () => {
  const first = fake()
  await new RegisterOrganization(unitContext, first.context).execute({
    ...registrationOf(),
    key: "key",
  })
  const receipt = first.prepared[0]!
  const replayed = fake({ receipt })
  expect(
    await new RegisterOrganization(unitContext, replayed.context).execute({
      ...registrationOf(),
      key: "key",
    }),
  ).toEqual({
    id: newId,
    revision: 1,
    outcome: "created",
  })
  const idempotencyKeyReused = await new RegisterOrganization(
    unitContext,
    replayed.context,
  ).execute({
    ...registrationOf({ name: "Other" }),
    key: "key",
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  expect(replayed.saved).toEqual([])
  const idempotencyKeyReused2 = await new RegisterOrganization(
    unitContext,
    fake({ replay: true }).context,
  ).execute({
    ...registrationOf(),
    key: "key",
  })
  expect(idempotencyKeyReused2).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused2).toMatchObject({ code: "idempotency_key_reused" })
})

test("読んでから書くまでに別の要求が書けば読み直し、続けば競合を返す", async () => {
  const retried = fake({ conflicts: 1 })
  expect(
    await new RegisterOrganization(unitContext, retried.context).execute({
      ...registrationOf(),
      key: "key",
    }),
  ).toMatchObject({
    outcome: "created",
  })
  const catalogWriteConflict = await new RegisterOrganization(
    unitContext,
    fake({ conflicts: 3 }).context,
  ).execute({
    ...registrationOf(),
    key: "key",
  })
  expect(catalogWriteConflict).toBeInstanceOf(ConflictError)
  expect(catalogWriteConflict).toMatchObject({ code: "catalog_write_conflict" })
})

test("別名か外部リンクが上限を超える登録は書かない", async () => {
  const current = organizationOf({
    aliases: Array.from({ length: 20 }, (_, index) => `Alias ${index}`),
    links: [crm],
  })
  const { context, saved } = fake({ matches: [current] })
  const organizationRegistrationLimitExceeded = await new RegisterOrganization(
    unitContext,
    context,
  ).execute({
    ...registrationOf({ name: "New name" }),
    key: "key",
  })
  expect(organizationRegistrationLimitExceeded).toBeInstanceOf(ConflictError)
  expect(organizationRegistrationLimitExceeded).toMatchObject({
    code: "organization_registration_limit_exceeded",
  })
  expect(saved).toEqual([])
})
