import { ConflictError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { expect, test } from "vitest"
import { RecordOrganization } from "@open-base/core/external/organization/application/record-organization"
import type { OrganizationEntity } from "@open-base/core/external/organization/domain/entities/organization.entity"
import type { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"
import {
  organizationOf,
  otherOrganizationId,
} from "@open-base/core/external/organization/test/organization.test-support"

const guard = fakeWriteEffect({ name: "corporate-number" })

function fake(
  state: {
    latest?: Readonly<OrganizationChangeValue>
    replay?: { snapshot: Readonly<OrganizationChangeValue>; revision: number }
    taken?: boolean
    holders?: OrganizationChangeValue[]
  } = {},
) {
  const saved: Array<{
    organization: OrganizationEntity
    references: readonly object[]
  }> = []
  const context = {
    organizationsRepository: repositoryFake(OrganizationRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      isCorporateNumberTaken: async () => state.taken ?? false,
      requireCorporateNumberFree: () => guard,
      findByLinks: async () => state.holders ?? [],
      save: async (
        organization: OrganizationEntity,
        _key: string,
        references: readonly object[],
      ) => {
        saved.push({ organization, references })
        return {
          id: organization.id,
          revision: organization.baseRevision + 1,
        }
      },
    }),
  }
  return { context, saved }
}

test("新しい法人番号は読んで確かめ、保存と同じバッチでも確かめる", async () => {
  const { context, saved } = fake()
  expect(
    await new RecordOrganization(unitContext, context).execute({
      ...organizationOf(),
      key: "key",
    }),
  ).toEqual({
    id: organizationOf().id,
    revision: 1,
  })
  expect(saved[0]?.references).toEqual([guard])
})

test("別の組織が使う法人番号は持てない", async () => {
  const { context, saved } = fake({ taken: true })
  const organizationCorporateNumberTaken = await new RecordOrganization(
    unitContext,
    context,
  ).execute({
    ...organizationOf(),
    key: "key",
  })
  expect(organizationCorporateNumberTaken).toBeInstanceOf(ConflictError)
  expect(organizationCorporateNumberTaken).toMatchObject({
    code: "organization_corporate_number_taken",
  })
  expect(saved).toEqual([])
})

test("法人番号を変えない版と法人番号の無い版は確かめ直さない", async () => {
  const { context, saved } = fake({ latest: organizationOf(), taken: true })
  await new RecordOrganization(unitContext, context).execute({
    ...organizationOf({ expected_revision: 1, name: "Renamed" }),
    key: "key",
  })
  expect(saved[0]?.references).toEqual([])
  const empty = fake({ taken: true })
  await new RecordOrganization(unitContext, empty.context).execute({
    ...organizationOf({ corporate_number: null }),
    key: "key",
  })
  expect(empty.saved[0]?.references).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const replay = { snapshot: organizationOf(), revision: 1 }
  const { context, saved } = fake({ replay, latest: organizationOf() })
  expect(
    await new RecordOrganization(unitContext, context).execute({
      ...organizationOf(),
      key: "key",
    }),
  ).toEqual({
    id: organizationOf().id,
    revision: 1,
  })
  const idempotencyKeyReused = await new RecordOrganization(unitContext, context).execute({
    ...organizationOf({ name: "Other" }),
    key: "key",
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})

test("読んだ版と違う版の上には足さない", async () => {
  const { context } = fake({ latest: organizationOf() })
  const organizationRevisionConflict = await new RecordOrganization(unitContext, context).execute({
    ...organizationOf(),
    key: "key",
  })
  expect(organizationRevisionConflict).toBeInstanceOf(ConflictError)
  expect(organizationRevisionConflict).toMatchObject({ code: "organization_revision_conflict" })
})

test("別の組織の最新の版が持つ外部リンクは持てず、前の版から引き継いだ外部リンクは確かめ直さない", async () => {
  const link = { kind: "crm-account", id: "A-1" }
  const other = organizationOf({ id: otherOrganizationId, links: [link] })
  const taken = fake({ holders: [other] })
  const organizationLinkTaken = await new RecordOrganization(unitContext, taken.context).execute({
    ...organizationOf({ links: [link] }),
    key: "key",
  })
  expect(organizationLinkTaken).toBeInstanceOf(ConflictError)
  expect(organizationLinkTaken).toMatchObject({ code: "organization_link_taken" })
  expect(taken.saved).toEqual([])
  const own = fake({ latest: organizationOf({ links: [link] }), holders: [other] })
  await new RecordOrganization(unitContext, own.context).execute({
    ...organizationOf({ expected_revision: 1, name: "Renamed" }),
    key: "key",
  })
  expect(own.saved[0]?.organization.links).toEqual([link])
})

test("外部リンクを省いた再送は、保存した版が引き継いだ外部リンクと比べる", async () => {
  const link = { kind: "crm-account", id: "A-1" }
  const replay = { snapshot: organizationOf({ links: [link] }), revision: 1 }
  const { context } = fake({ replay })
  expect(
    await new RecordOrganization(unitContext, context).execute({
      ...organizationOf(),
      key: "key",
    }),
  ).toEqual({
    id: organizationOf().id,
    revision: 1,
  })
  const idempotencyKeyReused = await new RecordOrganization(unitContext, context).execute({
    ...organizationOf({ links: [] }),
    key: "key",
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
})
