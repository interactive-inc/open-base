import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"
import { IsOpportunityReferencedByTargetSnapshots } from "@open-base/core/commerce/target/interface/queries/is-opportunity-referenced-by-target-snapshots"

const names = readdirSync(CORE_MIGRATIONS_DIRECTORY)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const read = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")
const position = names.findIndex((name) => name.endsWith("_target_actuals_from_opportunities.sql"))
const prior = names.slice(0, position).map(read).join("\n")
const migration = names.slice(position).map(read).join("\n")

const account = crypto.randomUUID()
const employee = crypto.randomUUID()
const [twice, once, forecasted, unknown] = Array.from(
  { length: 4 },
  (_, index) => `0000000${index + 1}-0000-4000-8000-000000000000`,
) as [string, string, string, string]

const goal = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  title: "First half orders",
  scope: { kind: "company" },
  starts_on: "2027-04-01",
  ends_on: "2027-09-30",
  amount_yen: 1000000,
  owner_id: employee,
  created_by: employee,
  objective: null,
  visibility: { viewer_ids: [] },
  status: "active",
  action: "register",
}

/** 実績を受注の台帳から数えていた頃の写し。 */
function snapshotOf(
  orders: readonly Readonly<{ opportunity_id: string; total_yen: number }>[],
  lines: readonly Readonly<Record<string, unknown>>[],
) {
  const actual = orders.reduce((sum, order) => sum + order.total_yen, 0)
  return {
    id: crypto.randomUUID(),
    target_id: goal.id,
    target_revision: 1,
    expected_revision: 0,
    taken_by: employee,
    reason: "Mid-term",
    outlook: {
      target: {
        id: goal.id,
        revision: 1,
        starts_on: goal.starts_on,
        ends_on: goal.ends_on,
        amount_yen: goal.amount_yen,
      },
      as_of: "2027-06-15T01:00:00.000Z",
      as_of_date: "2027-06-15",
      forecast: { total_yen: 5000, unpriced_count: 0, ordered_count: 2, lines },
      actual: {
        total_yen: actual,
        other_currency_count: 1,
        orders: orders.map((order) => ({
          ...order,
          order_id: crypto.randomUUID(),
          order_revision: 1,
          confirmed_on: "2027-05-10",
        })),
      },
      projected_yen: actual + 5000,
      gap_yen: 995000 - actual,
    },
  }
}

test("前の写しは合計と見込みの行を変えずに残り、数えた受注は商談ごとの実績の行になる", async () => {
  const line = {
    opportunity_id: forecasted,
    opportunity_revision: 3,
    stage_id: crypto.randomUUID(),
    stage_name: "Won",
    close_on: "2027-06-01",
    amount_yen: 5000,
    rate: 100,
    weighted_yen: 5000,
  }
  const counted = snapshotOf(
    [
      { opportunity_id: once, total_yen: 700 },
      { opportunity_id: twice, total_yen: 100 },
      { opportunity_id: twice, total_yen: 90 },
    ],
    [line],
  )
  const empty = snapshotOf([], [])

  const db = await createLocalD1Database({ schema: prior })
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
    )
    .bind(account)
    .run()
  const insert = (
    table: string,
    snapshot: Readonly<{ id: string; expected_revision: number }>,
    recordedAt: string,
  ) =>
    db
      .prepare(
        `INSERT INTO ${table}(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)`,
      )
      .bind(
        snapshot.id,
        snapshot.expected_revision + 1,
        account,
        crypto.randomUUID(),
        crypto.randomUUID(),
        recordedAt,
        JSON.stringify(snapshot),
      )
      .run()
  await insert("target_revisions", goal, "2027-04-01T00:00:00.000Z")
  await insert("target_snapshot_revisions", empty, "2027-06-15T01:00:00.000Z")
  await insert("target_snapshot_revisions", counted, "2027-06-16T01:00:00.000Z")
  // 写しを取った後に目標を直していても、写しは残る。
  await insert(
    "target_revisions",
    { ...goal, expected_revision: 1, action: "amend" } as typeof goal,
    "2027-06-17T00:00:00.000Z",
  )
  const rows = async () =>
    (
      await db
        .prepare(
          "SELECT record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at FROM target_snapshot_revisions ORDER BY recorded_at",
        )
        .all<{ record_id: string; idempotency_key: string }>()
    ).results
  const before = await rows()

  await execSql(db, migration)
  expect(await rows()).toEqual(before)

  const context = withRevisionAccess(createContext(db), {
    guards: [],
    accountId: account,
    requestId: crypto.randomUUID(),
    now: new Date("2027-07-01T00:00:00.000Z"),
    disclose: async () => {},
    audit: () => [],
  })
  const repository = new TargetSnapshotRepository(context)
  const outlookOf = async (id: string) =>
    (await repository.list({ id, history: false, offset: 0, limit: 1 }, employee))[0]!.outlook
  const actualOf = (opportunity_id: string, amount_yen: number) => ({
    opportunity_id,
    opportunity_revision: null,
    close_on: null,
    amount_yen,
  })
  expect(await outlookOf(counted.id)).toEqual({
    ...counted.outlook,
    forecast: { total_yen: 5000, unpriced_count: 0, lines: [line] },
    actual: {
      total_yen: 890,
      unpriced_count: 0,
      lines: [actualOf(twice, 190), actualOf(once, 700)],
    },
  })
  expect(await outlookOf(empty.id)).toEqual({
    ...empty.outlook,
    forecast: { total_yen: 5000, unpriced_count: 0, lines: [] },
    actual: { total_yen: 0, unpriced_count: 0, lines: [] },
  })

  // 移した写しも、同じ鍵の再送で読み戻せ、今の実績と比べられる。
  for (const row of before) {
    expect(await repository.replay(row.record_id, row.idempotency_key)).toMatchObject({
      takenBy: employee,
    })
  }
  expect(
    (await repository.totalsFor(goal.id)).map((totals) => {
      const comparison = totals.compareWith(6000)
      return [comparison.snapshot_id, comparison.projected_yen, comparison.difference_yen]
    }),
  ).toEqual([
    [counted.id, 5890, 110],
    [empty.id, 5000, 1000],
  ])

  // 商談を消す前の確かめは、見込みの行と、受注から移した実績の行のどちらにも答える。
  const isReferenced = new IsOpportunityReferencedByTargetSnapshots(context)
  for (const opportunityId of [twice, once, forecasted]) {
    expect(await isReferenced.execute({ opportunityId })).toBe(true)
  }
  expect(await isReferenced.execute({ opportunityId: unknown })).toBe(false)

  await expect(
    db.prepare("UPDATE target_snapshot_revisions SET request_id = 'x'").run(),
  ).rejects.toThrow(/immutable/)
  await expect(
    insert(
      "target_snapshot_revisions",
      { ...counted, id: crypto.randomUUID() },
      "2027-07-01T00:00:00.000Z",
    ),
  ).rejects.toThrow(/target_unavailable/)
  await expect(
    db.prepare("DELETE FROM target_revisions WHERE record_id = ?").bind(goal.id).run(),
  ).rejects.toThrow(/target_referenced/)
  const plan = await db
    .prepare(
      "EXPLAIN QUERY PLAN SELECT 1 FROM target_snapshot_revisions WHERE json_extract(snapshot_json, '$.target_id') = 'x'",
    )
    .all<{ detail: string }>()
  expect(plan.results.map((step) => step.detail)).toEqual([
    "SEARCH target_snapshot_revisions USING INDEX target_snapshot_target (<expr>=?)",
  ])
  expect(
    (await db.prepare("SELECT name FROM sqlite_master WHERE name GLOB '_former_*'").all()).results,
  ).toEqual([])
})
