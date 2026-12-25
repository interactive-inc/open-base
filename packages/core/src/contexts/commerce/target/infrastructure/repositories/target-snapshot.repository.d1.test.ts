import { PayloadTooLargeError } from "@open-base/core/lib/errors"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { expect, test } from "vitest"
import { TargetEntity } from "@open-base/core/commerce/target/domain/entities/target.entity"
import { TargetSnapshotEntity } from "@open-base/core/commerce/target/domain/entities/target-snapshot.entity"
import { TargetChangeValue } from "@open-base/core/commerce/target/domain/values/target-change.value"
import { TargetOutlookValue } from "@open-base/core/commerce/target/domain/values/target-outlook.value"
import { TargetSnapshotRequestValue } from "@open-base/core/commerce/target/domain/values/target-snapshot-request.value"
import { TargetRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target.repository"
import { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"

test("写しは数えた件数では断らず、一つの記録に入らない大きさのときだけ断る。一覧は数えた行を返さない", async () => {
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
  const employeeId = crypto.randomUUID()
  const target = new TargetEntity({
    version: new TargetChangeValue({
      id: crypto.randomUUID(),
      expected_revision: 0,
      title: "First half orders",
      scope: { kind: "company" },
      starts_on: "2027-04-01",
      ends_on: "2027-09-30",
      amount_yen: 1000000,
      owner_id: employeeId,
      objective: null,
      visibility: { viewer_ids: [] },
      action: "register",
    }),
    createdBy: employeeId,
  })
  await new TargetRepository(context).save(target, crypto.randomUUID())

  const stageId = crypto.randomUUID()
  /** 商談を `count` 件数えた写し。 */
  const snapshotOf = (count: number) =>
    new TargetSnapshotEntity({
      request: new TargetSnapshotRequestValue({
        id: crypto.randomUUID(),
        target_id: target.id,
        target_revision: 1,
      }),
      takenBy: employeeId,
      outlook: new TargetOutlookValue({
        target: {
          id: target.id,
          revision: 1,
          starts_on: "2027-04-01",
          ends_on: "2027-09-30",
          amount_yen: 1000000,
        },
        as_of: "2027-06-15T01:00:00.000Z",
        as_of_date: "2027-06-15",
        forecast: {
          total_yen: count,
          unpriced_count: 0,
          lines: Array.from({ length: count }, () => ({
            opportunity_id: crypto.randomUUID(),
            opportunity_revision: 1,
            stage_id: stageId,
            stage_name: "Proposal",
            close_on: "2027-07-01",
            amount_yen: 10,
            rate: 10,
            weighted_yen: 1,
          })),
        },
        actual: {
          total_yen: 3,
          unpriced_count: 0,
          lines: [
            {
              opportunity_id: crypto.randomUUID(),
              opportunity_revision: 1,
              close_on: "2027-06-01",
              amount_yen: 3,
            },
          ],
        },
        projected_yen: count + 3,
        gap_yen: 1000000 - count - 3,
      }),
    })

  const snapshots = new TargetSnapshotRepository(context)
  const large = snapshotOf(5000)
  expect(await snapshots.save(large, crypto.randomUUID())).toEqual({ id: large.id, revision: 1 })
  const page = { history: false, offset: 0, limit: 50 }
  const listed = (await snapshots.list(page, employeeId))[0]!.outlook
  expect(listed.forecast).toEqual({ total_yen: 5000, unpriced_count: 0 })
  expect(listed.actual).toEqual({ total_yen: 3, unpriced_count: 0 })
  const whole = (await snapshots.list({ ...page, id: large.id }, employeeId))[0]!.outlook
  expect(whole.forecast.lines).toHaveLength(5000)
  expect(whole.actual.lines).toHaveLength(1)

  const refused = await snapshots
    .save(snapshotOf(12000), crypto.randomUUID())
    .catch((error: unknown) => error)
  expect(refused).toBeInstanceOf(PayloadTooLargeError)
  expect(refused).toMatchObject({ code: "record_too_large" })
  expect((await snapshots.totalsFor(target.id)).map((totals) => totals.projected_yen)).toEqual([
    5003,
  ])
})
