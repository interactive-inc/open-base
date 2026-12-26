import { createContext } from "@open-base/core/lib/database/create-context"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { expect, test } from "vitest"
import { ReadForecastOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/read-forecast-opportunities"

const range = { from: "2027-04-01", to: "2027-04-30" }

type Deal = Readonly<{
  stage_id: string
  close_on?: string
  owner_employee_id?: string
  organization_unit_id?: string
  status?: "active" | "cancelled"
}>

/** 進行中、受注、失注の段階を一つずつ置いたローカルD1。`issued` には準備した文が順に並ぶ。 */
async function setup() {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  const issued: string[] = []
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()
  const insert = (table: string, id: string, revision: number, content: object) =>
    db
      .prepare(`INSERT INTO ${table} VALUES (?, ?, ?, 'request', ?, '2027-04-01T00:00:00.000Z', ?)`)
      .bind(
        id,
        revision,
        accountId,
        crypto.randomUUID(),
        JSON.stringify({ id, expected_revision: revision - 1, ...content }),
      )
      .run()
  const stage = async (outcome: string, probability: number) => {
    const id = crypto.randomUUID()
    await insert("opportunity_stage_revisions", id, 1, {
      name: outcome,
      outcome,
      probability,
      position: 1,
      status: "active",
    })
    return id
  }
  /** 渡した順に版を足した商談。 */
  const deal = async (...versions: Deal[]) => {
    const id = crypto.randomUUID()
    for (const [index, version] of versions.entries()) {
      await insert("opportunity_catalog_revisions", id, index + 1, {
        name: "Deal",
        customer_id: null,
        close_on: "2027-04-10",
        amount_yen: 1000,
        owner_employee_id: null,
        organization_unit_id: null,
        stakeholders: [],
        ...version,
      })
    }
    return id
  }
  const context = createContext({
    prepare: (query) => {
      issued.push(query)
      return db.prepare(query)
    },
    batch: db.batch.bind(db),
  })
  const read = (assignee: Parameters<ReadForecastOpportunities["execute"]>[0]["assignee"]) =>
    new ReadForecastOpportunities(context).execute({ range, assignee })
  /** 返した商談の識別子。並びは決めていないので、識別子の順にする。 */
  const idsOf = async (assignee: Parameters<typeof read>[0]) =>
    (await read(assignee)).map((row) => row.id).sort()
  const stages = {
    open: await stage("open", 40),
    won: await stage("won", 100),
    lost: await stage("lost", 0),
  }
  return { db, issued, stages, deal, read, idsOf }
}

test("期日が期間に入る進行中と受注の商談を、段階の終わりの種類と確度を付けて返す", async () => {
  const { stages, deal, read } = await setup()
  const open = await deal({ stage_id: stages.open, close_on: range.from })
  const won = await deal(
    { stage_id: stages.open, close_on: "2027-03-31" },
    { stage_id: stages.won, close_on: range.to },
  )
  await deal({ stage_id: stages.lost })
  await deal({ stage_id: stages.won, close_on: "2027-05-01" })
  // 前の版の期日が期間に入っていても、最新の版だけを見る。
  await deal({ stage_id: stages.open }, { stage_id: stages.open, close_on: "2027-03-31" })
  await deal({ stage_id: stages.won }, { stage_id: stages.won, status: "cancelled" })

  const rows = await read(null)
  expect(rows).toHaveLength(2)
  expect(rows).toEqual(
    expect.arrayContaining([
      {
        id: open,
        revision: 1,
        stage_id: stages.open,
        stage_name: "open",
        outcome: "open",
        rate: 40,
        close_on: range.from,
        amount_yen: 1000,
      },
      {
        id: won,
        revision: 2,
        stage_id: stages.won,
        stage_name: "won",
        outcome: "won",
        rate: 100,
        close_on: range.to,
        amount_yen: 1000,
      },
    ]),
  )
})

test("担当の従業員か部署を渡すと最新の版の担当で絞り、担当の無い商談は絞らないときだけ返す", async () => {
  const { stages, deal, idsOf } = await setup()
  const stage_id = stages.open
  const mine = await deal({ stage_id, owner_employee_id: "employee:1" })
  const handed = await deal(
    { stage_id, owner_employee_id: "employee:1", organization_unit_id: "unit:1" },
    { stage_id, owner_employee_id: "employee:2", organization_unit_id: "unit:2" },
  )
  const team = await deal({ stage_id, organization_unit_id: "unit:1" })
  const none = await deal({ stage_id })

  expect(await idsOf(null)).toEqual([mine, handed, team, none].sort())
  expect(await idsOf({ employeeId: "employee:1" })).toEqual([mine])
  expect(await idsOf({ employeeId: "employee:2" })).toEqual([handed])
  expect(await idsOf({ organizationUnitIds: ["unit:1"] })).toEqual([team])
  expect(await idsOf({ organizationUnitIds: ["unit:1", "unit:2"] })).toEqual([handed, team].sort())
  expect(await idsOf({ organizationUnitIds: [] })).toEqual([])
})

test("期間、担当の従業員、担当の部署のどれで読んでも、商談の全件を読まずに索引で引く", async () => {
  const { db, issued, read } = await setup()
  for (const [assignee, step] of [
    [null, "SEARCH current USING INDEX opportunity_close_on (<expr>>? AND <expr><?)"],
    [{ employeeId: "employee:1" }, "SEARCH current USING INDEX opportunity_owner (<expr>=?)"],
    [
      { organizationUnitIds: ["unit:1", "unit:2"] },
      "SEARCH current USING INDEX opportunity_organization_unit (<expr>=?)",
    ],
  ] as const) {
    await read(assignee)
    const query = issued.at(-1)!
    const plan = await db
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .bind(...Array.from(query.matchAll(/\?/g), () => "x"))
      .all<{ detail: string }>()
    const steps = plan.results.map((row) => row.detail)
    expect(steps).toContain(step)
    expect(steps.filter((detail) => /SCAN (current|latest|stage|head)/.test(detail))).toEqual([])
  }
})
