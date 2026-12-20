import { expect, test } from "vitest"
import {
  saveAffiliation,
  type AffiliationPreparation,
} from "@open-base/core/external/affiliation/application/save-affiliation"
import type { AffiliationCommand } from "@open-base/core/external/affiliation/domain/affiliation-command"
import type { AffiliationEntity } from "@open-base/core/external/affiliation/domain/entities/affiliation.entity"
import {
  affiliationOf,
  departmentId,
} from "@open-base/core/external/affiliation/domain/affiliation.test-support"

const statement = (name: string) => ({ name }) as unknown as D1PreparedStatement

function fake(
  state: {
    latest?: AffiliationCommand
    replay?: { snapshot: AffiliationCommand; revision: number }
    affiliations?: AffiliationCommand[] | "overflow"
    person?: boolean
    organization?: boolean
    department?: { revision: number; periods: { startsOn: string; endsOn: string | null }[] } | null
  } = {},
) {
  const saved: Array<{
    affiliation: AffiliationEntity
    references: readonly D1PreparedStatement[]
  }> = []
  const context = {
    affiliations: {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      readOfPerson: async () => state.affiliations ?? [],
      save: async (
        affiliation: AffiliationEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ affiliation, references })
        return {
          id: affiliation.snapshot.id,
          revision: affiliation.snapshot.expected_revision + 1,
        }
      },
    },
  }
  const preparation: AffiliationPreparation = {
    isKnownPerson: async () => state.person ?? true,
    isKnownOrganization: async () => state.organization ?? true,
    readDepartmentPeriods: async () =>
      state.department === undefined
        ? { revision: 2, periods: [{ startsOn: "2027-04-01", endsOn: null }] }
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
  expect(await saveAffiliation(context, affiliation, "key", preparation)).toEqual({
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
  expect(await saveAffiliation(context, ended, "key", preparation)).toEqual({
    id: latest.id,
    revision: 2,
  })
  expect(saved[0]?.references).toHaveLength(1)
})

test("記録されていない人物、組織、部署と、部署の期間の外の所属を拒否する", async () => {
  const affiliation = affiliationOf({ department_id: departmentId })
  const run = (state: Parameters<typeof fake>[0]) => {
    const { context, preparation } = fake(state)
    return saveAffiliation(context, affiliation, "key", preparation)
  }
  expect(await run({ person: false })).toBe("person_not_found")
  expect(await run({ organization: false })).toBe("organization_not_found")
  expect(await run({ department: null })).toBe("department_not_found")
  expect(
    await run({ department: { revision: 1, periods: [{ startsOn: "2027-05-01", endsOn: null }] } }),
  ).toBe("affiliation_department_period_uncovered")
})

test("取り消す所属は部署の期間を読まない", async () => {
  const latest = affiliationOf({ department_id: departmentId })
  const { context, preparation } = fake({ latest, department: null })
  expect(
    await saveAffiliation(
      context,
      { ...latest, expected_revision: 1, status: "voided" },
      "key",
      preparation,
    ),
  ).toEqual({ id: latest.id, revision: 2 })
})

test("重なる所属と、人物の所属が多すぎる場合を拒否する", async () => {
  const current = affiliationOf()
  const overlapping = fake({ affiliations: [current] })
  expect(
    await saveAffiliation(overlapping.context, affiliationOf(), "key", overlapping.preparation),
  ).toBe("affiliation_overlap")
  expect(overlapping.saved).toEqual([])
  const many = fake({ affiliations: "overflow" })
  expect(await saveAffiliation(many.context, affiliationOf(), "key", many.preparation)).toBe(
    "affiliation_limit",
  )
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const affiliation = affiliationOf()
  const { context, preparation, saved } = fake({ replay: { snapshot: affiliation, revision: 1 } })
  expect(await saveAffiliation(context, affiliation, "key", preparation)).toEqual({
    id: affiliation.id,
    revision: 1,
  })
  expect(
    await saveAffiliation(context, { ...affiliation, title: "Director" }, "key", preparation),
  ).toBe("idempotency_key_reused")
  expect(saved).toEqual([])
})
