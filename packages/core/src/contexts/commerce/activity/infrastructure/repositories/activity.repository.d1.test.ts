import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { createContext } from "@open-base/core/lib/database/create-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { ActivityEntity } from "@open-base/core/commerce/activity/domain/entities/activity.entity"
import { ActivityChangeValue } from "@open-base/core/commerce/activity/domain/values/activity-change.value"
import { ActivityRepository } from "@open-base/core/commerce/activity/infrastructure/repositories/activity.repository"

const today = "2027-01-10"
const page = { references: [], offset: 0, limit: 50 }

async function setup() {
  const database = await createLocalD1Database()
  const issued: string[] = []
  const accountId = crypto.randomUUID()
  await database
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()
  const context = createContext({
    prepare: (query) => {
      issued.push(query)
      return database.prepare(query)
    },
    batch: database.batch.bind(database),
  })
  const repository = new ActivityRepository(
    withRevisionAccess(context, {
      db: database,
      guards: [],
      accountId,
      requestId: "request-1",
      now: new Date("2027-01-10T01:00:00Z"),
      disclose: async () => {},
      audit: () => [],
    }),
  )
  return { database, repository, issued }
}

const activityOf = (change: Partial<ConstructorParameters<typeof ActivityChangeValue>[0]> = {}) =>
  new ActivityEntity({
    version: new ActivityChangeValue({
      id: crypto.randomUUID(),
      expected_revision: 0,
      name: "Call",
      channel: "call",
      status: "done",
      outcome: null,
      owner_employee_id: null,
      activity_on: today,
      starts_at: null,
      ends_at: null,
      location: null,
      references: [{ type: "person", id: crypto.randomUUID() }],
      notes: "Discuss",
      ...change,
    }),
  })

test("活動を一つの行のまま書き換え、最後の依頼の再送を見分ける", async () => {
  const { database, repository } = await setup()
  const notes = "a".repeat(501)
  const participant = { type: "employee", id: "employee:1" } as const
  const created = activityOf({ notes })
  const [first, second] = [crypto.randomUUID(), crypto.randomUUID()]
  expect(await repository.load(created.id, first)).toEqual({ replay: null, latest: null })
  expect(await repository.save(created, first)).toEqual({ id: created.id, revision: 1 })
  const changed = activityOf({
    id: created.id,
    expected_revision: 1,
    name: "Visit",
    notes,
    references: [
      { type: "organization", id: crypto.randomUUID() },
      ...created.version.references,
      participant,
    ],
  })
  expect(await repository.save(changed, second)).toEqual({ id: created.id, revision: 2 })

  expect(await repository.load(created.id, second)).toEqual({ replay: changed, latest: changed })
  expect(await repository.load(created.id, first)).toEqual({ replay: null, latest: changed })
  expect(await repository.list(page)).toEqual([
    expect.objectContaining({
      id: created.id,
      revision: 2,
      name: "Visit",
      references: changed.version.references,
      notes_excerpt: "a".repeat(500),
      has_more_notes: true,
    }),
  ])
  expect((await repository.list(page))[0]).not.toHaveProperty("notes")
  expect(await repository.list({ ...page, id: created.id })).toEqual([
    expect.objectContaining({ notes }),
  ])
  expect(await repository.list({ ...page, references: [participant] })).toHaveLength(1)
  expect(
    (await database.prepare("SELECT count(*) AS n FROM activity_records").first("n")) as number,
  ).toBe(1)
})

test("同時に直した二つは片方だけを残し、後の依頼に理由を返す", async () => {
  const { repository } = await setup()
  const created = activityOf()
  const twice = await Promise.all([
    repository.save(created, crypto.randomUUID()),
    repository.save(created, crypto.randomUUID()),
  ])
  expect(twice).toContainEqual({ id: created.id, revision: 1 })
  expect(twice).toContainEqual(
    expect.objectContaining({ constructor: ConflictError, code: "activity_revision_conflict" }),
  )

  const change = activityOf({ id: created.id, expected_revision: 1, name: "Renamed" })
  const both = await Promise.all([
    repository.save(change, crypto.randomUUID()),
    repository.delete(new RevisionToDelete({ id: created.id, expected_revision: 1 })),
  ])
  expect(both.filter((result) => result instanceof Error)).toHaveLength(1)
})

test("読んだ番号の活動だけを消し、指す記録の行も残さない", async () => {
  const { database, repository } = await setup()
  const created = activityOf()
  const target = created.version.references[0]!
  await repository.save(created, crypto.randomUUID())
  const remove = (expected_revision: number) =>
    repository.delete(new RevisionToDelete({ id: created.id, expected_revision }))
  expect(await remove(2)).toMatchObject({
    constructor: ConflictError,
    code: "activity_revision_conflict",
  })
  expect(await repository.list({ ...page, references: [target] })).toHaveLength(1)
  expect(await remove(1)).toEqual({ id: created.id })
  expect(await remove(1)).toMatchObject({
    constructor: NotFoundError,
    code: "activity_not_found",
  })
  expect(
    await repository.save(
      activityOf({ id: created.id, expected_revision: 1 }),
      crypto.randomUUID(),
    ),
  ).toMatchObject({ constructor: NotFoundError })
  expect(await database.prepare("SELECT count(*) AS n FROM activity_references").first("n")).toBe(0)
})

test("指す記録、担当、状態、日、結果、文字で絞り、予定は日の早い順、ほかは新しい順に返す", async () => {
  const { repository } = await setup()
  const [person, organization] = [crypto.randomUUID(), crypto.randomUUID()]
  const both = [
    { type: "person", id: person },
    { type: "organization", id: organization },
  ] as const
  const save = async (name: string, change: Parameters<typeof activityOf>[0]) =>
    repository.save(activityOf({ name, ...change }), crypto.randomUUID())
  await save("past", { activity_on: "2026-12-01", references: both, outcome: "absent" })
  await save("recent", { activity_on: "2027-01-05", references: [both[0]], notes: "Price list" })
  await save("soon", { activity_on: "2027-01-12", status: "planned", references: [both[1]] })
  await save("later", { activity_on: "2027-02-01", status: "planned", references: both })
  await save("other", { activity_on: "2027-01-06" })
  const names = async (query: Partial<Parameters<typeof repository.list>[0]>) =>
    (await repository.list({ ...page, ...query })).map((activity) => activity.name)

  expect(await names({})).toEqual(["later", "soon", "other", "recent", "past"])
  expect(await names({ references: [both[0]] })).toEqual(["later", "recent", "past"])
  expect(await names({ references: [...both] })).toEqual(["later", "soon", "recent", "past"])
  expect(await names({ references: [...both], status: "planned" })).toEqual(["soon", "later"])
  expect(await names({ status: "planned", limit: 1, offset: 1 })).toEqual(["later"])
  expect(await names({ outcome: "absent" })).toEqual(["past"])
  expect(await names({ from: "2027-01-01", to: "2027-01-31" })).toEqual(["soon", "other", "recent"])
  expect(await names({ references: [both[0]], search: "price" })).toEqual(["recent"])
  expect(await names({ references: [{ type: "contract", id: person }] })).toEqual([])
})

test("1000件の記録を指す活動も、同じ数の文で保存して読める", async () => {
  const { repository, issued } = await setup()
  const references = Array.from({ length: 1000 }, () => ({
    type: "person" as const,
    id: crypto.randomUUID(),
  }))
  await repository.save(activityOf(), crypto.randomUUID())
  const single = issued.length
  await repository.save(activityOf({ references }), crypto.randomUUID())
  expect(issued.length).toBe(single * 2)
  expect((await repository.list({ ...page, references })).map((item) => item.references)).toEqual([
    references,
  ])
})

test("一覧の並びは索引の順に読み、日の中だけを並べ直す。二つ以上の記録で絞るときだけ全てを並べる", async () => {
  const { database, repository, issued } = await setup()
  const person = { type: "person", id: crypto.randomUUID() } as const
  const queries = [
    { references: [person] },
    { references: [person], status: "planned" },
    {},
    { from: "2027-01-01", to: "2027-01-31" },
    { status: "planned" },
    { status: "planned", owner_employee_id: crypto.randomUUID() },
    { status: "planned", from: "2027-01-01" },
    { references: [person, { ...person, type: "organization" }] },
  ] as const

  for (const query of queries) {
    await repository.list({ ...page, ...query })
  }

  const plans = []

  for (const query of issued) {
    const plan = await database
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .bind(...Array.from(query.matchAll(/\?/g), () => 1))
      .all<{ id: number; parent: number; detail: string }>()
    const inner = plan.results.find((step) => step.detail === "CO-ROUTINE page")?.id
    const steps = plan.results.filter((step) => step.parent === inner).map((step) => step.detail)
    plans.push([steps[0], ...steps.filter((step) => step.endsWith("ORDER BY"))])
  }

  const withinDay = "USE TEMP B-TREE FOR LAST TERM OF ORDER BY"
  expect(plans).toEqual([
    ["SEARCH reference USING PRIMARY KEY (type=? AND record_id=?)", withinDay],
    ["SEARCH reference USING PRIMARY KEY (type=? AND record_id=?)", withinDay],
    ["SCAN record USING INDEX activity_records_day", withinDay],
    ["SEARCH record USING INDEX activity_records_day (activity_on>? AND activity_on<?)", withinDay],
    ["SCAN record USING INDEX activity_records_planned", withinDay],
    ["SCAN record USING INDEX activity_records_planned", withinDay],
    ["SEARCH record USING INDEX activity_records_planned (activity_on>?)", withinDay],
    ["SEARCH reference USING PRIMARY KEY (type=? AND record_id=?)", "USE TEMP B-TREE FOR ORDER BY"],
  ])
})
