import { expect, test } from "vitest"
import { saveOrganization } from "@open-base/core/external/organization/application/save-organization"
import type { OrganizationEntity } from "@open-base/core/external/organization/domain/entities/organization.entity"
import type { OrganizationCommand } from "@open-base/core/external/organization/domain/organization-command"
import {
  organizationOf,
  otherOrganizationId,
} from "@open-base/core/external/organization/domain/organization.test-support"

const guard = { name: "corporate-number" } as unknown as D1PreparedStatement

function fake(
  state: {
    latest?: OrganizationCommand
    replay?: { snapshot: OrganizationCommand; revision: number }
    taken?: boolean
    holders?: OrganizationCommand[]
  } = {},
) {
  const saved: Array<{
    organization: OrganizationEntity
    references: readonly D1PreparedStatement[]
  }> = []
  const context = {
    organizations: {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      isCorporateNumberTaken: async () => state.taken ?? false,
      requireCorporateNumberFree: () => guard,
      findByLinks: async () => state.holders ?? [],
      save: async (
        organization: OrganizationEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ organization, references })
        return {
          id: organization.snapshot.id,
          revision: organization.snapshot.expected_revision + 1,
        }
      },
    },
  }
  return { context, saved }
}

test("新しい法人番号は読んで確かめ、保存と同じバッチでも確かめる", async () => {
  const { context, saved } = fake()
  expect(await saveOrganization(context, organizationOf(), "key")).toEqual({
    id: organizationOf().id,
    revision: 1,
  })
  expect(saved[0]?.references).toEqual([guard])
})

test("別の組織が使う法人番号は持てない", async () => {
  const { context, saved } = fake({ taken: true })
  expect(await saveOrganization(context, organizationOf(), "key")).toBe(
    "organization_corporate_number_taken",
  )
  expect(saved).toEqual([])
})

test("法人番号を変えない版と法人番号の無い版は確かめ直さない", async () => {
  const { context, saved } = fake({ latest: organizationOf(), taken: true })
  await saveOrganization(context, organizationOf({ expected_revision: 1, name: "Renamed" }), "key")
  expect(saved[0]?.references).toEqual([])
  const empty = fake({ taken: true })
  await saveOrganization(empty.context, organizationOf({ corporate_number: null }), "key")
  expect(empty.saved[0]?.references).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const replay = { snapshot: organizationOf(), revision: 1 }
  const { context, saved } = fake({ replay, latest: organizationOf() })
  expect(await saveOrganization(context, organizationOf(), "key")).toEqual({
    id: organizationOf().id,
    revision: 1,
  })
  expect(await saveOrganization(context, organizationOf({ name: "Other" }), "key")).toBe(
    "idempotency_key_reused",
  )
  expect(saved).toEqual([])
})

test("読んだ版と違う版の上には足さない", async () => {
  const { context } = fake({ latest: organizationOf() })
  expect(await saveOrganization(context, organizationOf(), "key")).toBe(
    "organization_revision_conflict",
  )
})

test("別の組織の最新の版が持つ外部リンクは持てず、前の版から引き継いだ外部リンクは確かめ直さない", async () => {
  const link = { kind: "crm-account", id: "A-1" }
  const other = organizationOf({ id: otherOrganizationId, links: [link] })
  const taken = fake({ holders: [other] })
  expect(await saveOrganization(taken.context, organizationOf({ links: [link] }), "key")).toBe(
    "organization_link_taken",
  )
  expect(taken.saved).toEqual([])
  const own = fake({ latest: organizationOf({ links: [link] }), holders: [other] })
  await saveOrganization(
    own.context,
    organizationOf({ expected_revision: 1, name: "Renamed" }),
    "key",
  )
  expect(own.saved[0]?.organization.snapshot.links).toEqual([link])
})

test("外部リンクを省いた再送は、保存した版が引き継いだ外部リンクと比べる", async () => {
  const link = { kind: "crm-account", id: "A-1" }
  const replay = { snapshot: organizationOf({ links: [link] }), revision: 1 }
  const { context } = fake({ replay })
  expect(await saveOrganization(context, organizationOf(), "key")).toEqual({
    id: organizationOf().id,
    revision: 1,
  })
  expect(await saveOrganization(context, organizationOf({ links: [] }), "key")).toBe(
    "idempotency_key_reused",
  )
})
