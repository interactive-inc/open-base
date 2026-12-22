import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { ReadDepartmentPeriods } from "@open-base/core/external/organization/interface/queries/read-department-periods"
import { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"
import { expect, test } from "vitest"
import { RecordAffiliation } from "@open-base/core/external/affiliation/application/record-affiliation"
import type { AffiliationChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-change.value"
import type { AffiliationEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation.entity"
import {
  affiliationOf,
  departmentId,
} from "@open-base/core/external/affiliation/test/affiliation.test-support"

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
  const saved: AffiliationEntity[] = []
  const asked: string[] = []
  const context = {
    affiliationsRepository: repositoryFake(AffiliationRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      readOfPerson: async () => state.affiliations ?? [],
      save: async (affiliation: AffiliationEntity) => {
        saved.push(affiliation)
        return {
          id: affiliation.id,
          revision: affiliation.baseRevision + 1,
        }
      },
    }),
    isKnownPerson: repositoryFake(IsKnownPerson, {
      execute: async () => {
        asked.push("person")
        return state.person ?? true
      },
    }),
    isKnownOrganization: repositoryFake(IsKnownOrganization, {
      execute: async () => {
        asked.push("organization")
        return state.organization ?? true
      },
    }),
    readDepartmentPeriods: repositoryFake(ReadDepartmentPeriods, {
      execute: async () => {
        asked.push("department")
        return state.department === undefined
          ? { revision: 2, periods: [new HalfOpenPeriod({ startsOn: "2027-04-01", endsOn: null })] }
          : state.department
      },
    }),
  }
  return { context, saved, asked }
}

test("最初の版は人物と組織と部署の期間を確かめる", async () => {
  const { context, asked } = fake()
  const affiliation = affiliationOf({ department_id: departmentId })
  expect(
    await new RecordAffiliation(unitContext, context).execute({
      ...affiliation,
      key: "key",
    }),
  ).toEqual({
    id: affiliation.id,
    revision: 1,
  })
  expect(asked).toEqual(["person", "organization", "department"])
})

test("後の版は人物と組織を確かめ直さず、部署の期間だけを確かめる", async () => {
  const latest = affiliationOf({ department_id: departmentId })
  const { context, asked } = fake({ latest, affiliations: [latest] })
  const ended = {
    ...latest,
    expected_revision: 1,
    ends_on: "2027-10-01",
    ending: { type: "left" as const },
  }
  expect(
    await new RecordAffiliation(unitContext, context).execute({
      ...ended,
      key: "key",
    }),
  ).toEqual({
    id: latest.id,
    revision: 2,
  })
  expect(asked).toEqual(["department"])
})

test("記録されていない人物、組織、部署と、部署の期間の外の所属を拒否する", async () => {
  const affiliation = affiliationOf({ department_id: departmentId })
  const run = (state: Parameters<typeof fake>[0]) => {
    const { context } = fake(state)
    return new RecordAffiliation(unitContext, context).execute({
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
  const { context } = fake({ latest, department: null })
  expect(
    await new RecordAffiliation(unitContext, context).execute({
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
  const affiliationOverlap = await new RecordAffiliation(unitContext, overlapping.context).execute({
    ...affiliationOf(),
    key: "key",
  })
  expect(affiliationOverlap).toBeInstanceOf(ConflictError)
  expect(affiliationOverlap).toMatchObject({ code: "affiliation_overlap" })
  expect(overlapping.saved).toEqual([])
  const many = fake({ affiliations: new ConflictError("affiliation_limit") })
  const affiliationLimit = await new RecordAffiliation(unitContext, many.context).execute({
    ...affiliationOf(),
    key: "key",
  })
  expect(affiliationLimit).toBeInstanceOf(ConflictError)
  expect(affiliationLimit).toMatchObject({ code: "affiliation_limit" })
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const affiliation = affiliationOf()
  // 保存の後に人物が消えても、再送は保存済みの版を返す。
  const { context, saved } = fake({
    replay: { snapshot: affiliation, revision: 1 },
    person: false,
  })
  expect(
    await new RecordAffiliation(unitContext, context).execute({
      ...affiliation,
      key: "key",
    }),
  ).toEqual({
    id: affiliation.id,
    revision: 1,
  })
  const idempotencyKeyReused = await new RecordAffiliation(unitContext, context).execute({
    ...affiliation,
    title: "Director",
    key: "key",
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})
