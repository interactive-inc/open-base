import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { OrganizationRegistrationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-registration.repository"
import { expect, test } from "vitest"
import { RecordOrganization } from "@open-base/core/external/organization/application/record-organization"
import { OrganizationEntity } from "@open-base/core/external/organization/domain/entities/organization.entity"
import { OrganizationRegistrationEntity } from "@open-base/core/external/organization/domain/entities/organization-registration.entity"
import { OrganizationChangeValue } from "@open-base/core/external/organization/domain/values/organization-change.value"
import {
  organizationOf,
  otherOrganizationId,
} from "@open-base/core/external/organization/test/organization.test-support"

type Fields = ReturnType<typeof organizationOf>

const entityOf = (fields: Fields) =>
  new OrganizationEntity({ version: new OrganizationChangeValue(fields) })

function fake(
  state: {
    latest?: Fields
    replay?: Fields
    taken?: boolean
    holders?: Fields[]
    receipt?: OrganizationRegistrationEntity
  } = {},
) {
  const saved: OrganizationEntity[] = []
  const context = {
    organizationsRepository: repositoryFake(OrganizationRepository, {
      load: async () => ({
        replay: state.replay ? entityOf(state.replay) : null,
        latest: state.latest ? entityOf(state.latest) : null,
      }),
      isCorporateNumberTaken: async () => state.taken ?? false,
      findByLinks: async () => (state.holders ?? []).map(entityOf),
      save: async (organization: OrganizationEntity) => {
        saved.push(organization)
        return {
          id: organization.id,
          revision: organization.revision,
        }
      },
    }),
    registrationsRepository: repositoryFake(OrganizationRegistrationRepository, {
      find: async () => state.receipt ?? null,
    }),
  }
  return { context, saved }
}

test("別の組織が使っていない法人番号を持つ版を足す", async () => {
  const { context, saved } = fake()
  expect(
    await new RecordOrganization(unitContext, context).execute({
      ...organizationOf(),
      key: "key",
      today: "2026-07-18",
    }),
  ).toEqual({
    id: organizationOf().id,
    revision: 1,
  })
  expect(saved[0]?.version.corporate_number).toBe(organizationOf().corporate_number)
})

test("別の組織が使う法人番号は持てない", async () => {
  const { context, saved } = fake({ taken: true })
  const organizationCorporateNumberTaken = await new RecordOrganization(
    unitContext,
    context,
  ).execute({
    ...organizationOf(),
    key: "key",
    today: "2026-07-18",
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
    today: "2026-07-18",
  })
  expect(saved).toHaveLength(1)
  const empty = fake({ taken: true })
  await new RecordOrganization(unitContext, empty.context).execute({
    ...organizationOf({ corporate_number: null }),
    key: "key",
    today: "2026-07-18",
  })
  expect(empty.saved).toHaveLength(1)
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const replay = organizationOf()
  // 保存の後に別の組織が同じ法人番号を持っても、再送は保存済みの版を返す。
  const { context, saved } = fake({ replay, latest: organizationOf(), taken: true })
  expect(
    await new RecordOrganization(unitContext, context).execute({
      ...organizationOf(),
      key: "key",
      today: "2026-07-18",
    }),
  ).toEqual({
    id: organizationOf().id,
    revision: 1,
  })
  const idempotencyKeyReused = await new RecordOrganization(unitContext, context).execute({
    ...organizationOf({ name: "Other" }),
    key: "key",
    today: "2026-07-18",
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})

test("版を足さなかった登録に使った冪等キーでは、版を足さない", async () => {
  const { context, saved } = fake({
    latest: organizationOf(),
    receipt: new OrganizationRegistrationEntity({
      idempotencyKey: "key",
      requestDigest: "digest",
      organizationId: organizationOf().id,
      revision: 1,
      outcome: "unchanged",
    }),
  })
  const idempotencyKeyReused = await new RecordOrganization(unitContext, context).execute({
    ...organizationOf({ expected_revision: 1, name: "Renamed" }),
    key: "key",
    today: "2026-07-18",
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
    today: "2026-07-18",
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
    today: "2026-07-18",
  })
  expect(organizationLinkTaken).toBeInstanceOf(ConflictError)
  expect(organizationLinkTaken).toMatchObject({ code: "organization_link_taken" })
  expect(taken.saved).toEqual([])
  const own = fake({ latest: organizationOf({ links: [link] }), holders: [other] })
  await new RecordOrganization(unitContext, own.context).execute({
    ...organizationOf({ expected_revision: 1, name: "Renamed" }),
    key: "key",
    today: "2026-07-18",
  })
  expect(own.saved[0]?.version.links).toEqual([link])
})

test("外部リンクを省いた再送は、保存した版が引き継いだ外部リンクと比べる", async () => {
  const link = { kind: "crm-account", id: "A-1" }
  const replay = organizationOf({ links: [link] })
  const { context } = fake({ replay })
  expect(
    await new RecordOrganization(unitContext, context).execute({
      ...organizationOf(),
      key: "key",
      today: "2026-07-18",
    }),
  ).toEqual({
    id: organizationOf().id,
    revision: 1,
  })
  const idempotencyKeyReused = await new RecordOrganization(unitContext, context).execute({
    ...organizationOf({ links: [] }),
    key: "key",
    today: "2026-07-18",
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
})
