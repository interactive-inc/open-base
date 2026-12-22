import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { HalfOpenPeriod } from "@open-base/core/lib/period/half-open-period"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"
import { expect, test } from "vitest"
import {
  RecordAffiliation,
  type AffiliationChecks,
} from "@open-base/core/external/affiliation/application/record-affiliation"
import type { AffiliationChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-change.value"
import type { AffiliationEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation.entity"
import {
  affiliationOf,
  departmentId,
} from "@open-base/core/external/affiliation/test/affiliation.test-support"

const statement = (name: string) => fakeWriteEffect({ name })

function fake(
  state: {
    latest?: Readonly<AffiliationChangeValue>
    replay?: { snapshot: Readonly<AffiliationChangeValue>; revision: number }
    affiliations?: AffiliationChangeValue[] | ConflictError
    person?: boolean
    organization?: boolean
    department?: { revision: number; periods: HalfOpenPeriod[] } | null
  } = {},
) {
  const saved: Array<{
    affiliation: AffiliationEntity
    references: readonly object[]
  }> = []
  const context = {
    affiliationsRepository: repositoryFake(AffiliationRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      readOfPerson: async () => state.affiliations ?? [],
      save: async (affiliation: AffiliationEntity, _key: string, references: readonly object[]) => {
        saved.push({ affiliation, references })
        return {
          id: affiliation.id,
          revision: affiliation.baseRevision + 1,
        }
      },
    }),
  }
  const preparation: AffiliationChecks<WriteEffect> = {
    isKnownPerson: async () => state.person ?? true,
    isKnownOrganization: async () => state.organization ?? true,
    readDepartmentPeriods: async () =>
      state.department === undefined
        ? { revision: 2, periods: [new HalfOpenPeriod({ startsOn: "2027-04-01", endsOn: null })] }
        : state.department,
    requireKnownPerson: () => statement("person"),
    requireKnownOrganization: () => statement("organization"),
    requireDepartmentRevision: (_organization, _department, revision) =>
      statement(`department@${revision}`),
  }
  return { context, preparation, saved }
}

test("最初の版は人物と組織と部署の版を保存と同じバッチで確かめる", async () => {
  const { context, preparation, saved } = fake()
  const affiliation = affiliationOf({ department_id: departmentId })
  expect(
    await new RecordAffiliation(unitContext, { ...context, ...preparation }).execute({
      ...affiliation,
      key: "key",
    }),
  ).toEqual({
    id: affiliation.id,
    revision: 1,
  })
  expect(
    saved[0]?.references.map((reference) => (reference as unknown as { name: string }).name),
  ).toEqual(["person", "organization", "department@2"])
})

test("後の版は人物と組織を確かめ直さず、部署の版だけを確かめる", async () => {
  const latest = affiliationOf({ department_id: departmentId })
  const { context, preparation, saved } = fake({ latest, affiliations: [latest] })
  const ended = {
    ...latest,
    expected_revision: 1,
    ends_on: "2027-10-01",
    ending: { type: "left" as const },
  }
  expect(
    await new RecordAffiliation(unitContext, { ...context, ...preparation }).execute({
      ...ended,
      key: "key",
    }),
  ).toEqual({
    id: latest.id,
    revision: 2,
  })
  expect(saved[0]?.references).toHaveLength(1)
})

test("記録されていない人物、組織、部署と、部署の期間の外の所属を拒否する", async () => {
  const affiliation = affiliationOf({ department_id: departmentId })
  const run = (state: Parameters<typeof fake>[0]) => {
    const { context, preparation } = fake(state)
    return new RecordAffiliation(unitContext, { ...context, ...preparation }).execute({
      ...affiliation,
      key: "key",
    })
  }
  const personNotFound = await run({ person: false })
  expect(personNotFound).toBeInstanceOf(NotFoundError)
  expect(personNotFound).toMatchObject({ code: "person_not_found" })
  const organizationNotFound = await run({ organization: false })
  expect(organizationNotFound).toBeInstanceOf(NotFoundError)
  expect(organizationNotFound).toMatchObject({ code: "organization_not_found" })
  const departmentNotFound = await run({ department: null })
  expect(departmentNotFound).toBeInstanceOf(NotFoundError)
  expect(departmentNotFound).toMatchObject({ code: "department_not_found" })
  const affiliationDepartmentPeriodUncovered = await run({
    department: {
      revision: 1,
      periods: [new HalfOpenPeriod({ startsOn: "2027-05-01", endsOn: null })],
    },
  })
  expect(affiliationDepartmentPeriodUncovered).toBeInstanceOf(ConflictError)
  expect(affiliationDepartmentPeriodUncovered).toMatchObject({
    code: "affiliation_department_period_uncovered",
  })
})

test("取り消す所属は部署の期間を読まない", async () => {
  const latest = affiliationOf({ department_id: departmentId })
  const { context, preparation } = fake({ latest, department: null })
  expect(
    await new RecordAffiliation(unitContext, { ...context, ...preparation }).execute({
      ...latest,
      expected_revision: 1,
      status: "voided",
      key: "key",
    }),
  ).toEqual({ id: latest.id, revision: 2 })
})

test("重なる所属と、人物の所属が多すぎる場合を拒否する", async () => {
  const current = affiliationOf()
  const overlapping = fake({ affiliations: [current] })
  const affiliationOverlap = await new RecordAffiliation(unitContext, {
    ...overlapping.context,
    ...overlapping.preparation,
  }).execute({ ...affiliationOf(), key: "key" })
  expect(affiliationOverlap).toBeInstanceOf(ConflictError)
  expect(affiliationOverlap).toMatchObject({ code: "affiliation_overlap" })
  expect(overlapping.saved).toEqual([])
  const many = fake({ affiliations: new ConflictError("affiliation_limit") })
  const affiliationLimit = await new RecordAffiliation(unitContext, {
    ...many.context,
    ...many.preparation,
  }).execute({
    ...affiliationOf(),
    key: "key",
  })
  expect(affiliationLimit).toBeInstanceOf(ConflictError)
  expect(affiliationLimit).toMatchObject({ code: "affiliation_limit" })
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const affiliation = affiliationOf()
  const { context, preparation, saved } = fake({ replay: { snapshot: affiliation, revision: 1 } })
  expect(
    await new RecordAffiliation(unitContext, { ...context, ...preparation }).execute({
      ...affiliation,
      key: "key",
    }),
  ).toEqual({
    id: affiliation.id,
    revision: 1,
  })
  const idempotencyKeyReused = await new RecordAffiliation(unitContext, {
    ...context,
    ...preparation,
  }).execute({
    ...affiliation,
    title: "Director",
    key: "key",
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})
