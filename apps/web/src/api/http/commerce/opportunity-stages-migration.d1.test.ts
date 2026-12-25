import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"
import { OpportunityStageRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity-stage.repository"
import { ReadForecastOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/read-forecast-opportunities"
import { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"

const directory = CORE_MIGRATIONS_DIRECTORY
const names = readdirSync(directory)
  .filter((name) => name.endsWith(".sql"))
  .sort()
const target = names.findIndex((name) => name.endsWith("_opportunity_stages.sql"))
const read = (name: string) => readFileSync(join(directory, name), "utf8")
const prior = names.slice(0, target).map(read).join("\n")
/** 移した版は今のコードで読むので、後に続く移行も当てる。 */
const migration = names.slice(target).map(read).join("\n")

type Version = Readonly<{ id: string; expected_revision: number }>

const account = crypto.randomUUID()
const page = { history: false, offset: 0, limit: 50 }

/** 移行の前の表に版を入れ、移行を流したDBと、読むための実行環境を返す。 */
async function migrate(
  rows: readonly Readonly<{ table: string; recordedAt: string; snapshot: Version }>[],
) {
  const db = await createLocalD1Database({ schema: prior })
  await db.batch([
    db
      .prepare(
        "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
      )
      .bind(account),
    ...rows.map((row) =>
      db
        .prepare(
          `INSERT INTO ${row.table}(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)`,
        )
        .bind(
          row.snapshot.id,
          row.snapshot.expected_revision + 1,
          account,
          crypto.randomUUID(),
          crypto.randomUUID(),
          row.recordedAt,
          JSON.stringify(row.snapshot),
        ),
    ),
  ])
  await execSql(db, migration)
  const context = withRevisionAccess(createContext(db), {
    guards: [],
    accountId: account,
    requestId: crypto.randomUUID(),
    now: new Date("2027-07-01T00:00:00.000Z"),
    disclose: async () => {},
    audit: () => [],
  })
  return { db, context, stages: await new OpportunityStageRepository(context).list(page) }
}

const opportunities = (id: string, versions: readonly Record<string, unknown>[]) =>
  versions.map((version, index) => ({
    table: "opportunity_catalog_revisions",
    recordedAt: `2027-04-0${index + 1}T00:00:00.000Z`,
    snapshot: {
      id,
      expected_revision: index,
      name: "Deal",
      customer_id: null,
      stage: "lead",
      expected_close_on: null,
      ...version,
    },
  }))

/** 一つの期間の確度の版。同じ時刻に続けて記録した版にする。 */
const probability = (
  recordedAt: string,
  starts: string,
  ...versions: readonly Readonly<Record<string, number>>[]
) => {
  const id = crypto.randomUUID()
  return versions.map((rates, index) => ({
    table: "target_probability_revisions",
    recordedAt,
    snapshot: {
      id,
      expected_revision: index,
      starts_on: starts,
      ends_on: "2027-09-30",
      rates,
      action: index === 0 ? "define" : "revise",
    },
  }))
}

test("記録のある会社には前の五つの段階を行として移し、商談の全ての版をその段階に結ぶ", async () => {
  const deal = crypto.randomUUID()
  const customer = crypto.randomUUID()
  const { db, context, stages } = await migrate([
    ...opportunities(deal, [
      {},
      { stage: "qualified", customer_id: customer, amount_yen: 1000, reason: "Budget found" },
      { stage: "negotiating", customer_id: customer, expected_close_on: "2027-06-01" },
      { stage: "lost", customer_id: customer, loss_reason: "Budget", expected_close_on: null },
      { stage: "cancelled", customer_id: customer },
    ]),
    ...opportunities(crypto.randomUUID(), [
      { stage: "lead", amount_yen: 500, expected_close_on: "2027-06-02" },
    ]),
    // 最後に記録した期間の確度の、最新の版を使う。
    ...probability(
      "2027-05-01T00:00:00.000Z",
      "2027-05-01",
      { lead: 10, qualified: 40, negotiating: 70 },
      { lead: 15, qualified: 45, negotiating: 75 },
    ),
    ...probability("2027-04-01T00:00:00.000Z", "2027-04-01", {
      lead: 1,
      qualified: 2,
      negotiating: 3,
    }),
  ])
  expect(
    stages.map((stage) => [
      stage.name,
      stage.outcome,
      stage.probability,
      stage.status,
      stage.revision,
      stage.actor_account_id,
    ]),
  ).toEqual([
    ["見込み", "open", 15, "active", 1, account],
    ["商談化", "open", 45, "active", 1, account],
    ["交渉中", "open", 75, "active", 1, account],
    ["失注", "lost", 0, "active", 1, account],
    ["取消", "lost", 0, "active", 1, account],
  ])
  const nameOf = new Map(stages.map((stage) => [stage.id, stage.name]))
  const repository = new OpportunityRepository(context)
  const history = await repository.list({ ...page, id: deal, history: true })
  expect(history.map((version) => [version.revision, nameOf.get(version.stage_id)])).toEqual([
    [5, "取消"],
    [4, "失注"],
    [3, "交渉中"],
    [2, "商談化"],
    [1, "見込み"],
  ])
  expect(history[1]).toMatchObject({ loss_reason: "Budget", close_on: null })
  expect(history[2]).toMatchObject({ close_on: "2027-06-01", customer_id: customer })
  expect(history[3]).toMatchObject({ amount_yen: 1000, reason: "Budget found" })
  expect(history[4]).toMatchObject({ amount_yen: null, customer_id: null })
  // 担当と関係者を持たない版は、どれも決まっていないものとして読む。
  for (const version of history) {
    expect(version).toMatchObject({
      owner_employee_id: null,
      organization_unit_id: null,
      stakeholders: [],
    })
  }
  expect((await repository.load(deal, crypto.randomUUID())).latest).toMatchObject({ revision: 5 })
  expect(
    await new ReadForecastOpportunities(context).execute({
      range: { from: "2027-06-01", to: "2027-06-30" },
      assignee: null,
    }),
  ).toMatchObject([{ stage_name: "見込み", rate: 15, amount_yen: 500, close_on: "2027-06-02" }])

  await expect(
    db.prepare("UPDATE opportunity_catalog_revisions SET request_id = 'x'").run(),
  ).rejects.toThrow(/immutable/)
  await expect(db.prepare("DELETE FROM opportunity_stage_revisions").run()).rejects.toThrow(
    /opportunity_stage_referenced/,
  )
  expect(
    (
      await db
        .prepare(
          "SELECT name FROM sqlite_master WHERE name GLOB '_stage_*' OR name GLOB '_former_*' OR name LIKE '%probability%'",
        )
        .all()
    ).results,
  ).toEqual([])
})

test("期間の確度が無い会社の段階は確度0で始まり、何も記録していない会社には段階を足さない", async () => {
  const { stages } = await migrate(opportunities(crypto.randomUUID(), [{}]))
  expect(stages.map((stage) => stage.probability)).toEqual([0, 0, 0, 0, 0])
  const empty = await migrate([])
  expect(empty.stages).toEqual([])
  // 最初の段階を登録できるように、段階を決める権限を初期の管理者のロールに付ける。
  const granted = await empty.db
    .prepare(
      "SELECT permission.permission_key AS key FROM system_iam_role_permissions permission JOIN system_iam_roles role ON role.id = permission.role_id WHERE role.key = 'company:root' AND permission.permission_key GLOB 'opportunity:*' ORDER BY key",
    )
    .all<{ key: string }>()
  expect(granted.results.map((row) => row.key)).toEqual([
    "opportunity:read",
    "opportunity:stage",
    "opportunity:write",
  ])
})

test("見込みの写しは、額と確度と行の順を変えずに段階の名前を持って読める", async () => {
  const goal = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    title: "First half orders",
    scope: { kind: "company" },
    starts_on: "2027-04-01",
    ends_on: "2027-09-30",
    amount_yen: 1000000,
    owner_id: account,
    created_by: account,
    objective: null,
    visibility: { viewer_ids: [] },
    status: "active",
    action: "register",
  }
  const line = (stage: string, rate: number, amount: number | null) => ({
    opportunity_id: crypto.randomUUID(),
    opportunity_revision: 2,
    stage,
    expected_close_on: "2027-06-01",
    amount_yen: amount,
    rate,
    weighted_yen: amount === null ? 0 : (amount * rate) / 100,
  })
  const lines = [
    line("negotiating", 70, 1000),
    line("lead", 10, null),
    ...Array.from({ length: 30 }, (_, index) => line("qualified", 40, index * 100)),
  ]
  const outlook = {
    target: {
      id: goal.id,
      revision: 1,
      starts_on: goal.starts_on,
      ends_on: goal.ends_on,
      amount_yen: goal.amount_yen,
    },
    probability: {
      id: crypto.randomUUID(),
      revision: 1,
      rates: { lead: 10, qualified: 40, negotiating: 70 },
    },
    as_of: "2027-06-15T01:00:00.000Z",
    as_of_date: "2027-06-15",
    forecast: { total_yen: 18100, unpriced_count: 1, ordered_count: 1, lines },
    actual: {
      total_yen: 400,
      other_currency_count: 0,
      orders: [
        {
          order_id: crypto.randomUUID(),
          order_revision: 1,
          opportunity_id: crypto.randomUUID(),
          confirmed_on: "2027-05-10",
          total_yen: 400,
        },
      ],
    },
    projected_yen: 18500,
    gap_yen: 981500,
  }
  const snapshotOf = (reason: string, forecast: typeof outlook.forecast) => ({
    id: crypto.randomUUID(),
    target_id: goal.id,
    target_revision: 1,
    expected_revision: 0,
    taken_by: account,
    outlook: { ...outlook, forecast },
    reason,
  })
  const full = snapshotOf("Mid-term", outlook.forecast)
  const empty = snapshotOf("Start", {
    total_yen: 0,
    unpriced_count: 0,
    ordered_count: 0,
    lines: [],
  })
  const row = (table: string, snapshot: Version) => ({
    table,
    recordedAt: "2027-06-15T01:00:00.000Z",
    snapshot,
  })
  const { db, context, stages } = await migrate([
    row("target_revisions", goal),
    // 写しを取った後に目標を直していても、写しは残る。
    row("target_snapshot_revisions", full),
    row("target_snapshot_revisions", empty),
    row("target_revisions", { ...goal, expected_revision: 1, action: "amend" } as Version),
    ...probability("2027-04-01T00:00:00.000Z", "2027-04-01", outlook.probability.rates),
  ])
  const former = new Map(
    stages.map((stage, index) => [
      ["lead", "qualified", "negotiating", "lost", "cancelled"][index],
      stage,
    ]),
  )
  const repository = new TargetSnapshotRepository(context)
  const [stored] = await repository.list({ ...page, id: full.id }, account)
  expect(stored!.outlook).toMatchObject({
    forecast: {
      total_yen: 18100,
      unpriced_count: 1,
      lines: lines.map(({ stage, expected_close_on, ...rest }) => ({
        ...rest,
        stage_id: former.get(stage)!.id,
        stage_name: former.get(stage)!.name,
        close_on: expected_close_on,
      })),
    },
    actual: { total_yen: 400 },
    projected_yen: 18500,
    gap_yen: 981500,
  })
  expect(stored!.outlook).not.toHaveProperty("probability")
  expect((await repository.list({ ...page, id: empty.id }, account))[0]!.outlook.forecast).toEqual({
    total_yen: 0,
    unpriced_count: 0,
    lines: [],
  })
  const keyOf = await db
    .prepare("SELECT idempotency_key AS key FROM target_snapshot_revisions WHERE record_id = ?")
    .bind(full.id)
    .first<{ key: string }>()
  expect(await repository.replay(full.id, keyOf!.key)).toMatchObject({ takenBy: account })
  expect((await repository.totalsFor(goal.id)).map((totals) => totals.projected_yen)).toEqual([
    18500, 18500,
  ])
  await expect(
    db.prepare("UPDATE target_snapshot_revisions SET request_id = 'x'").run(),
  ).rejects.toThrow(/immutable/)
  await expect(
    db.prepare("DELETE FROM target_revisions WHERE record_id = ?").bind(goal.id).run(),
  ).rejects.toThrow(/target_referenced/)
})
