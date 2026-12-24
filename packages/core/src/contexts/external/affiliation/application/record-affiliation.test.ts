import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { AffiliationRepository } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation.repository"
import { expect, test } from "vitest"
import { RecordAffiliation } from "@open-base/core/external/affiliation/application/record-affiliation"
import { AffiliationChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-change.value"
import { AffiliationEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation.entity"
import {
  affiliationOf,
  departmentId,
} from "@open-base/core/external/affiliation/test/affiliation.test-support"

/** 入口が確かめた、人物と組織と部署の期間。 */
const checked = {
  key: "key",
  isPersonKnown: true,
  isOrganizationKnown: true,
  departmentPeriods: [new HalfOpenPeriod({ startsOn: "2027-04-01", endsOn: null })],
}

type Fields = ReturnType<typeof affiliationOf>

const entityOf = (fields: Fields) =>
  new AffiliationEntity({ version: new AffiliationChangeValue(fields) })

function fake(
  state: {
    latest?: Fields
    replay?: Fields
    affiliations?: Fields[] | ConflictError
  } = {},
) {
  const saved: AffiliationEntity[] = []
  const context = {
    affiliationsRepository: repositoryFake(AffiliationRepository, {
      load: async () => ({
        replay: state.replay ? entityOf(state.replay) : null,
        latest: state.latest ? entityOf(state.latest) : null,
      }),
      readOfPerson: async () =>
        state.affiliations instanceof ConflictError
          ? state.affiliations
          : (state.affiliations ?? []).map(entityOf),
      save: async (affiliation: AffiliationEntity) => {
        saved.push(affiliation)
        return {
          id: affiliation.id,
          revision: affiliation.revision,
        }
      },
    }),
  }
  return { context, saved }
}

test("人物と組織が記録され、部署の期間に含まれる所属を保存する", async () => {
  const { context } = fake()
  const affiliation = affiliationOf({ department_id: departmentId })
  expect(
    await new RecordAffiliation(unitContext, context).execute({
      ...affiliation,
      ...checked,
    }),
  ).toEqual({
    id: affiliation.id,
    revision: 1,
  })
})

test("後の版は人物と組織を確かめ直さず、部署の期間だけを確かめる", async () => {
  const latest = affiliationOf({ department_id: departmentId })
  const { context } = fake({ latest, affiliations: [latest] })
  // 入口は最初の版だけで人物と組織を確かめる。
  const unknown = { ...checked, isPersonKnown: false, isOrganizationKnown: false }
  const ended = {
    ...latest,
    expected_revision: 1,
    ends_on: "2027-10-01",
    ending: { type: "left" as const },
  }
  expect(
    await new RecordAffiliation(unitContext, context).execute({
      ...ended,
      ...unknown,
    }),
  ).toEqual({
    id: latest.id,
    revision: 2,
  })
  expect(
    await new RecordAffiliation(unitContext, context).execute({
      ...ended,
      ...unknown,
      departmentPeriods: null,
    }),
  ).toMatchObject({ code: "department_not_found" })
})

test("記録されていない人物、組織、部署と、部署の期間の外の所属を拒否する", async () => {
  const affiliation = affiliationOf({ department_id: departmentId })
  const run = (values: Partial<typeof checked> | { departmentPeriods: null }) => {
    const { context } = fake()
    return new RecordAffiliation(unitContext, context).execute({
      ...affiliation,
      ...checked,
      ...values,
    })
  }
  const personNotFound = await run({ isPersonKnown: false })
  expect(personNotFound).toBeInstanceOf(NotFoundError)
  expect(personNotFound).toMatchObject({ code: "person_not_found" })
  const organizationNotFound = await run({ isOrganizationKnown: false })
  expect(organizationNotFound).toBeInstanceOf(NotFoundError)
  expect(organizationNotFound).toMatchObject({ code: "organization_not_found" })
  const departmentNotFound = await run({ departmentPeriods: null })
  expect(departmentNotFound).toBeInstanceOf(NotFoundError)
  expect(departmentNotFound).toMatchObject({ code: "department_not_found" })
  const affiliationDepartmentPeriodUncovered = await run({
    departmentPeriods: [new HalfOpenPeriod({ startsOn: "2027-05-01", endsOn: null })],
  })
  expect(affiliationDepartmentPeriodUncovered).toBeInstanceOf(ConflictError)
  expect(affiliationDepartmentPeriodUncovered).toMatchObject({
    code: "affiliation_department_period_uncovered",
  })
})

test("取り消す所属は部署の期間が無くても保存する", async () => {
  const latest = affiliationOf({ department_id: departmentId })
  const { context } = fake({ latest })
  expect(
    await new RecordAffiliation(unitContext, context).execute({
      ...latest,
      expected_revision: 1,
      status: "voided",
      ...checked,
      departmentPeriods: null,
    }),
  ).toEqual({ id: latest.id, revision: 2 })
})

test("重なる所属と、人物の所属が多すぎる場合を拒否する", async () => {
  const current = affiliationOf()
  const overlapping = fake({ affiliations: [current] })
  const affiliationOverlap = await new RecordAffiliation(unitContext, overlapping.context).execute({
    ...affiliationOf(),
    ...checked,
  })
  expect(affiliationOverlap).toBeInstanceOf(ConflictError)
  expect(affiliationOverlap).toMatchObject({ code: "affiliation_overlap" })
  expect(overlapping.saved).toEqual([])
  const many = fake({ affiliations: new ConflictError("affiliation_limit") })
  const affiliationLimit = await new RecordAffiliation(unitContext, many.context).execute({
    ...affiliationOf(),
    ...checked,
  })
  expect(affiliationLimit).toBeInstanceOf(ConflictError)
  expect(affiliationLimit).toMatchObject({ code: "affiliation_limit" })
})

test("開始日が分からない所属を保存し、後の版で開始日を入れる", async () => {
  const unknownStart = affiliationOf({ starts_on: null })
  const first = fake()
  expect(
    await new RecordAffiliation(unitContext, first.context).execute({
      ...unknownStart,
      ...checked,
      departmentPeriods: null,
    }),
  ).toEqual({ id: unknownStart.id, revision: 1 })
  expect(first.saved[0]?.version.starts_on).toBeNull()

  const second = fake({ latest: unknownStart, affiliations: [unknownStart] })
  expect(
    await new RecordAffiliation(unitContext, second.context).execute({
      ...unknownStart,
      expected_revision: 1,
      starts_on: "2027-04-01",
      ...checked,
      departmentPeriods: null,
    }),
  ).toEqual({ id: unknownStart.id, revision: 2 })
  expect(second.saved[0]?.version.starts_on).toBe("2027-04-01")
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const affiliation = affiliationOf()
  // 保存の後に人物が消えても、再送は保存済みの版を返す。
  const { context, saved } = fake({
    replay: affiliation,
  })
  expect(
    await new RecordAffiliation(unitContext, context).execute({
      ...affiliation,
      ...checked,
      isPersonKnown: false,
    }),
  ).toEqual({
    id: affiliation.id,
    revision: 1,
  })
  const idempotencyKeyReused = await new RecordAffiliation(unitContext, context).execute({
    ...affiliation,
    title: "Director",
    ...checked,
    isPersonKnown: false,
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})
