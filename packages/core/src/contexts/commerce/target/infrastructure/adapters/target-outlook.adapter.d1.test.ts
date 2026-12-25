import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { afterEach, expect, test, vi } from "vitest"
import { ReadForecastOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/read-forecast-opportunities"
import { TargetEntity } from "@open-base/core/commerce/target/domain/entities/target.entity"
import { TargetChangeValue } from "@open-base/core/commerce/target/domain/values/target-change.value"
import { TargetOutlookAdapter } from "@open-base/core/commerce/target/infrastructure/adapters/target-outlook.adapter"
import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"

const creator = crypto.randomUUID()
const viewer = crypto.randomUUID()
const sales = crypto.randomUUID()
const reader = {
  access: "manage" as const,
  employeeId: creator,
  asOf: "2027-06-15T01:00:00.000Z",
  asOfDate: "2027-06-15",
  organizationUnits: [
    { id: sales, parentId: null },
    { id: "unit:east", parentId: sales },
  ],
}

function saved<T>(value: T | ApplicationError): T {
  if (value instanceof ApplicationError) {
    throw value
  }
  return value
}

afterEach(() => {
  vi.restoreAllMocks()
})

/** 会社全体の目標を記録した台帳。商談を読んだ回数を数える。 */
async function setup() {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()
  const context = withRevisionAccess(createContext(db), {
    guards: [],
    accountId,
    requestId: crypto.randomUUID(),
    now: new Date("2027-06-15T01:00:00.000Z"),
    disclose: async () => {},
    audit: () => [],
  })
  const register = async (
    change: Partial<ConstructorParameters<typeof TargetChangeValue>[0]> = {},
  ) => {
    const entity = saved(
      TargetEntity.open(
        new TargetChangeValue({
          id: crypto.randomUUID(),
          expected_revision: 0,
          title: "First half orders",
          scope: { kind: "company" },
          starts_on: "2027-04-01",
          ends_on: "2027-09-30",
          amount_yen: 1000000,
          owner_id: creator,
          objective: null,
          visibility: { viewer_ids: [viewer] },
          action: "register",
          ...change,
        }),
        creator,
      ),
    )
    saved(await new TargetRepository(context).save(entity, crypto.randomUUID()))
    return entity
  }
  const target = await register()
  const opportunities = vi.spyOn(ReadForecastOpportunities.prototype, "execute")
  const read = (change: Partial<Parameters<TargetOutlookAdapter["execute"]>[0]> = {}) =>
    new TargetOutlookAdapter(context).execute({ ...reader, targetId: target.id, ...change })
  return { db, accountId, register, target, opportunities, read }
}

test("目標の期間と担当の商談から見通しを組み立てる", async () => {
  const { register, target, opportunities, read } = await setup()
  expect(saved(await read()).outlook).toMatchObject({
    target: { id: target.id, revision: 1 },
    projected_yen: 0,
  })
  const range = { from: "2027-04-01", to: "2027-09-30" }
  expect(opportunities).toHaveBeenLastCalledWith({ range, assignee: null })

  const organization = await register({
    scope: { kind: "organization", organization_id: sales },
  })
  saved(await read({ targetId: organization.id }))
  expect(opportunities).toHaveBeenLastCalledWith({
    range,
    assignee: { organizationUnitIds: [sales, "unit:east"] },
  })

  const personal = await register({ scope: { kind: "employee", employee_id: viewer } })
  saved(await read({ targetId: personal.id }))
  expect(opportunities).toHaveBeenLastCalledWith({ range, assignee: { employeeId: viewer } })
})

test("見られない人と管理できない人には、商談を読まずに拒否する", async () => {
  const { opportunities, read } = await setup()
  for (const [change, kind, code] of [
    [{ targetId: crypto.randomUUID() }, NotFoundError, "target_not_found"],
    [{ employeeId: crypto.randomUUID() }, NotFoundError, "target_not_found"],
    [{ employeeId: viewer }, ConflictError, "target_manager_required"],
  ] as const) {
    const result = await read(change)
    expect(result).toBeInstanceOf(kind)
    expect(result).toMatchObject({ code })
  }
  expect(opportunities).not.toHaveBeenCalled()
  // 読むだけなら、管理できない閲覧者にも見せる。
  saved(await read({ access: "view", employeeId: viewer }))
})

test("期間の商談を、件数によらず全て数える", async () => {
  const { db, accountId, read } = await setup()
  const deals = 10_050
  await db.batch(
    [
      { id: crypto.randomUUID(), outcome: "open", probability: 40 },
      { id: crypto.randomUUID(), outcome: "won", probability: 100 },
    ].flatMap((stage, index) => [
      db
        .prepare(
          `INSERT INTO opportunity_stage_revisions VALUES (?1, 1, ?2, 'request', ?1, '2027-04-01T00:00:00.000Z',
            json_object('id', ?1, 'expected_revision', 0, 'name', ?3, 'outcome', ?3, 'probability', ?4, 'position', 1, 'status', 'active'))`,
        )
        .bind(stage.id, accountId, stage.outcome, stage.probability),
      db
        .prepare(
          `WITH RECURSIVE numbers(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM numbers WHERE n < ${deals})
          INSERT INTO opportunity_catalog_revisions
          SELECT id, 1, ?1, 'request', id, '2027-04-01T00:00:00.000Z',
            json_object('id', id, 'expected_revision', 0, 'name', 'Deal', 'customer_id', NULL, 'stage_id', ?2, 'close_on', '2027-06-01', 'amount_yen', 10)
          FROM (SELECT printf('%08x-0000-4000-8000-%012x', n, ${index}) AS id FROM numbers)`,
        )
        .bind(accountId, stage.id),
    ]),
  )
  const { outlook } = saved(await read())
  expect(outlook.forecast.lines).toHaveLength(deals)
  expect(outlook.actual.lines).toHaveLength(deals)
  expect(outlook).toMatchObject({
    forecast: { total_yen: 4 * deals },
    actual: { total_yen: 10 * deals },
  })
})
