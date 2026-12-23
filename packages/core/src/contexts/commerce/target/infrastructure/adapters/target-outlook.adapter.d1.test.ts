import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@open-base/core/lib/errors"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { afterEach, expect, test, vi } from "vitest"
import { TargetEntity } from "@open-base/core/commerce/target/domain/entities/target.entity"
import { TargetProbabilityEntity } from "@open-base/core/commerce/target/domain/entities/target-probability.entity"
import { TargetChangeValue } from "@open-base/core/commerce/target/domain/values/target-change.value"
import { TargetProbabilityChangeValue } from "@open-base/core/commerce/target/domain/values/target-probability-change.value"
import { TargetOutlookAdapter } from "@open-base/core/commerce/target/infrastructure/adapters/target-outlook.adapter"
import { TargetSalesAdapter } from "@open-base/core/commerce/target/infrastructure/adapters/target-sales.adapter"
import { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"
import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"

const creator = crypto.randomUUID()
const viewer = crypto.randomUUID()
const reader = {
  access: "manage" as const,
  employeeId: creator,
  asOf: "2027-06-15T01:00:00.000Z",
  asOfDate: "2027-06-15",
  timeZone: "Asia/Tokyo",
  canReadSales: true,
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

/** 会社全体の目標と、同じ期間の確度を記録した台帳。商談と受注を読んだ回数を数える。 */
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
  const register = async (change: Partial<TargetChangeValue> = {}) => {
    const entity = saved(
      TargetEntity.change(
        null,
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
        { employeeId: creator },
      ),
    )
    saved(await new TargetRepository(context).save(entity, crypto.randomUUID()))
    return entity
  }
  const target = await register()
  const probability = saved(
    TargetProbabilityEntity.change(
      null,
      new TargetProbabilityChangeValue({
        id: crypto.randomUUID(),
        expected_revision: 0,
        starts_on: "2027-04-01",
        ends_on: "2027-09-30",
        rates: { lead: 10, qualified: 40, negotiating: 70 },
        action: "define",
      }),
    ),
  )
  saved(await new TargetProbabilityRepository(context).save(probability, crypto.randomUUID()))
  const sales = vi.spyOn(TargetSalesAdapter.prototype, "execute")
  return { context, register, target, probability, sales }
}

test("目標と同じ期間の確度の最新の版から見通しを組み立てる", async () => {
  const { context, target, probability, sales } = await setup()
  const built = saved(
    await new TargetOutlookAdapter(context).execute({ ...reader, targetId: target.id }),
  )
  expect(sales).toHaveBeenCalledExactlyOnceWith({
    startsOn: "2027-04-01",
    endsOn: "2027-09-30",
    timeZone: "Asia/Tokyo",
  })
  expect(built.outlook).toMatchObject({
    target: { id: target.id, revision: 1 },
    probability: { id: probability.id, revision: 1 },
    projected_yen: 0,
  })
})

test("見られない人、管理できない人、会社全体でない目標、確度の無い期間、権限が無い人は、商談と受注を読まずに拒否する", async () => {
  const { context, register, target, sales } = await setup()
  const organization = await register({
    scope: { kind: "organization", organization_id: crypto.randomUUID() },
  })
  const uncovered = await register({ starts_on: "2027-10-01", ends_on: "2028-03-31" })
  const own = { ...reader, targetId: target.id }
  for (const [change, kind, code] of [
    [{ targetId: crypto.randomUUID() }, NotFoundError, "target_not_found"],
    [{ employeeId: crypto.randomUUID() }, NotFoundError, "target_not_found"],
    [{ employeeId: viewer }, ConflictError, "target_manager_required"],
    [{ targetId: organization.id }, ConflictError, "target_outlook_unattributed"],
    [{ targetId: uncovered.id }, ConflictError, "target_probability_unavailable"],
    [{ canReadSales: false }, ForbiddenError, "sales_reference_forbidden"],
  ] as const) {
    const result = await new TargetOutlookAdapter(context).execute({
      ...own,
      ...change,
    })
    expect(result).toBeInstanceOf(kind)
    expect(result).toMatchObject({ code })
  }
  expect(sales).not.toHaveBeenCalled()
  // 読むだけなら、管理できない閲覧者にも見せる。
  saved(
    await new TargetOutlookAdapter(context).execute({
      ...reader,
      access: "view",
      employeeId: viewer,
      targetId: target.id,
    }),
  )
})

test("上限を超える商談か受注は見通しを出さない", async () => {
  const { context, target, sales } = await setup()
  sales.mockResolvedValue({
    opportunities: [],
    orderedOpportunityIds: new Set(),
    orders: [],
    truncated: true,
  })
  const result = await new TargetOutlookAdapter(context).execute({ ...reader, targetId: target.id })
  expect(result).toBeInstanceOf(ConflictError)
  expect(result).toMatchObject({ code: "target_outlook_too_large" })
})
