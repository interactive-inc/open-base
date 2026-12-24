import { DatabaseSync } from "node:sqlite"
import { readdirSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import { expect, test } from "vitest"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import { CompanyResourceEffectivePeriodsValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-periods.value"
import type { ReferencePeriod } from "@open-base/core/company/revision/domain/values/reference-period.value"

const MIGRATIONS_ROOT = resolve(import.meta.dirname, "../../packages/core/migrations")
const TARGET = "0074_company_effective_periods.sql"
const organizationId = "ad4f6cb1-774b-43ae-950f-80e9bc67c66d"

type Version = ReferencePeriod & Readonly<{ correctsRevision: number | null; attributes: object }>

function open() {
  const database = new DatabaseSync(":memory:")

  const migrate = (filter: (file: string) => boolean) => {
    for (const file of readdirSync(MIGRATIONS_ROOT)
      .filter((name) => name.endsWith(".sql") && filter(name))
      .sort()) {
      database.exec(readFileSync(resolve(MIGRATIONS_ROOT, file), "utf8"))
    }
  }

  migrate((file) => file < TARGET)
  database.exec("PRAGMA foreign_keys = OFF")

  const insert = (version: Version) => {
    const values = [
      version.organizationId,
      version.type,
      version.id,
      version.revision,
      version.state,
      version.effectiveFrom,
      version.effectiveTo,
      JSON.stringify(version.attributes),
    ]

    database
      .prepare(
        `INSERT INTO company_resource_revisions (organization_id, resource_type, resource_id, revision,
          organization_revision, state, effective_from, effective_to, attributes_json, corrects_revision,
          command_id, actor_account_id, reason, recorded_at)
         VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, 'command', 'account', 'reason', 0)`,
      )
      .run(...values, version.correctsRevision)
    database
      .prepare(
        `INSERT INTO company_resource_heads (organization_id, resource_type, resource_id, revision,
          organization_revision, state, effective_from, effective_to, attributes_json, updated_at)
         VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, 0)
         ON CONFLICT (organization_id, resource_type, resource_id) DO UPDATE SET revision = excluded.revision,
          state = excluded.state, effective_from = excluded.effective_from,
          effective_to = excluded.effective_to, attributes_json = excluded.attributes_json`,
      )
      .run(...values)
  }

  return {
    insert,
    migrate: () => migrate((file) => file === TARGET),
    read: (query: string) =>
      database
        .prepare(query)
        .all()
        .map((row) => ({ ...row })),
  }
}

function version(
  type: Version["type"],
  id: string,
  revision: number,
  effectiveFrom: string,
  overrides: Partial<Version> = {},
): Version {
  return {
    organizationId,
    type,
    id,
    revision,
    state: "active",
    effectiveFrom: CalendarDateValue.restore(effectiveFrom),
    effectiveTo: null,
    correctsRevision: null,
    attributes: {},
    ...overrides,
  }
}

test("訂正の無い会社台帳へ当てても、行と、確認に使う期間を変えない", () => {
  const f = open()
  const employee = { attributes: { personId: "person:first" } }
  const employment = { attributes: { employeeId: "employee:first", status: "ACTIVE" } }

  f.insert(version("person", "person:first", 1, "2025-01-01"))
  f.insert(version("employee", "employee:first", 1, "2025-01-01", employee))
  f.insert(version("employment", "employment:first", 1, "2025-02-01", employment))
  f.insert(version("employment", "employment:first", 2, "2025-06-01", employment))
  f.insert(
    version("employment", "employment:first", 3, "2025-09-01", { ...employment, state: "void" }),
  )
  f.insert(version("grade", "grade:first", 1, "2025-01-01"))
  f.insert(version("grade", "grade:first", 2, "2025-01-01"))

  const read = () => ({
    versions: f.read("SELECT * FROM company_resource_revisions ORDER BY resource_id, revision"),
    heads: f.read("SELECT * FROM company_resource_heads ORDER BY resource_id"),
    references: f.read(
      "SELECT * FROM company_governance_resource_periods ORDER BY resource_id, starts_on",
    ),
    grades: f.read(
      "SELECT * FROM company_grade_assignment_periods ORDER BY resource_id, starts_on",
    ),
  })

  const before = read()
  f.migrate()

  expect(read()).toEqual(before)
  expect(before.references).toHaveLength(3)
  expect(before.grades).toHaveLength(4)
})

test("二回直した開始日の期間を直し、直す前の期間だけを指していた記録を確認の一覧に出す", () => {
  const f = open()
  const attributes = { employeeId: "employee:first", status: "ACTIVE" }
  const employment = (revision: number, from: string, overrides: Partial<Version> = {}) =>
    f.insert(
      version("employment", "employment:first", revision, from, { attributes, ...overrides }),
    )

  f.insert(version("person", "person:first", 1, "2025-01-01"))
  f.insert(
    version("employee", "employee:first", 1, "2025-01-01", {
      attributes: { personId: "person:first" },
    }),
  )
  employment(1, "2025-04-01")
  employment(2, "2025-04-01", { state: "void", correctsRevision: 1 })
  employment(3, "2025-05-01", { correctsRevision: 1 })
  employment(4, "2025-05-01", { state: "void", correctsRevision: 3 })
  employment(5, "2025-03-01", { correctsRevision: 3 })
  f.insert(version("legal-entity", "legal-entity:first", 1, "2025-01-01"))
  f.insert(version("legal-entity", "legal-entity:first", 2, "2025-05-01", { correctsRevision: 1 }))
  f.insert(
    version("site", "site:first", 1, "2025-02-01", {
      attributes: { legalEntityId: "legal-entity:first" },
    }),
  )

  const periods = () =>
    f.read(`SELECT starts_on, ends_on FROM company_governance_resource_periods
             WHERE resource_type = 'employment' ORDER BY starts_on`)
  const violations = () =>
    f.read("SELECT resource_id, target_id FROM company_place_reference_period_violations")

  expect(periods()).toEqual([{ starts_on: "2025-03-01", ends_on: "2025-04-01" }])
  expect(violations()).toEqual([])

  f.migrate()

  expect(periods()).toEqual([{ starts_on: "2025-03-01", ends_on: null }])
  expect(violations()).toEqual([{ resource_id: "site:first", target_id: "legal-entity:first" }])
})

/** 三つの版まで、発効日、取消、訂正の全ての組み合わせを作る。 */
function createHistories(): ReadonlyArray<ReadonlyArray<Version>> {
  const append = (history: ReadonlyArray<Version>): ReadonlyArray<ReadonlyArray<Version>> => {
    if (history.length === 3) {
      return [history]
    }

    const revision = history.length + 1

    return ["2025-01-01", "2025-02-01", "2025-03-01"].flatMap((from) =>
      (["active", "void"] as const).flatMap((state) =>
        [null, ...history.map((previous) => previous.revision)].flatMap((correctsRevision) =>
          append([
            ...history,
            version("grade", "grade", revision, from, {
              state,
              correctsRevision,
              effectiveTo: revision === 2 ? CalendarDateValue.restore("2025-04-01") : null,
            }),
          ]),
        ),
      ),
    )
  }

  return append([]).map((history, index) =>
    history.map((entry) => ({ ...entry, id: `grade:${index}` })),
  )
}

test("データベースの期間は、変更を確かめる値と同じ規則で組み立てる", () => {
  const f = open()
  const versions = createHistories().flat()

  for (const entry of versions) {
    f.insert(entry)
  }

  f.migrate()

  const corrections: ReadonlyArray<CompanyResourceCorrection> = versions.flatMap((entry) =>
    entry.correctsRevision === null
      ? []
      : [
          {
            type: entry.type,
            id: entry.id,
            revision: entry.revision,
            correctsRevision: entry.correctsRevision,
          },
        ],
  )

  const periods = CompanyResourceEffectivePeriodsValue.create({
    versions,
    corrections,
  }).periods.map((period) =>
    JSON.stringify([period.version.id, period.version.revision, period.startsOn, period.endsOn]),
  )

  expect(versions).toHaveLength(1296 * 3)
  expect(
    f
      .read(
        "SELECT resource_id, revision, starts_on, ends_on FROM company_resource_effective_periods",
      )
      .map((row) => JSON.stringify([row.resource_id, row.revision, row.starts_on, row.ends_on]))
      .toSorted(),
  ).toEqual(periods.toSorted())
})
