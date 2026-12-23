import { CompanyAuditEventValue } from "@open-base/core/company/audit/domain/values/company-audit-event.value"
import { AuditEventFiltersValue } from "@open-base/core/company/audit/domain/values/audit-event-filters.value"
import { CompanyAuditEvents } from "@open-base/core/company/audit/interface/operations/company-audit-events"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { createContext } from "@open-base/core/lib/database/create-context"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { describe, expect, test } from "vitest"
import { toAuditCsv } from "@/api/http/audit/to-audit-csv"

const employeeId = WorkforceIdValue.restoreOpaque(
  "employee",
  "01900000-0000-7000-8000-000000000099",
)

function eventIdOf(sequence: number): string {
  return `01900000-0000-7000-8000-${String(sequence).padStart(12, "0")}`
}

/** 発生時刻の重なりを含む五件を、古い順に記録した監査。 */
async function fixture() {
  const database = await createLocalD1Database()
  const events = new CompanyAuditEvents(createContext(database))

  for (const sequence of [1, 2, 3, 4, 5]) {
    await events.append(
      CompanyAuditEventValue.create(
        eventIdOf(sequence),
        {
          actorAccountId: null,
          actorEmployeeId: sequence === 5 ? employeeId : null,
          action: sequence === 1 ? "audit.event.read" : "audit.event.searched",
          target: { type: "audit_event", id: sequence === 1 ? "=監査" : null },
          outcome: sequence === 2 ? "denied" : "succeeded",
          reasonCode: sequence === 2 ? "permission_denied" : null,
          metadata: { sequence, name: 'a"b' },
          now: new Date(1_780_000_000_000 + Math.floor(sequence / 2) * 1_000),
        },
        {
          requestId: eventIdOf(100 + sequence),
          clientName: "api",
          clientIp: null,
          externalRequestId: null,
        },
      ),
    )
  }

  return { database, events }
}

/** 記録の検査を通らない大きな本文を、保存済みの行として直接置く。 */
async function insertLargeEvent(database: D1Database, body: string) {
  await database
    .prepare(
      `INSERT INTO company_audit_events
         (id, event_id, request_id, action, target_type, outcome, before_json, client_name, created_at)
       VALUES (?, ?, ?, 'audit.event.read', 'audit_event', 'succeeded', ?, 'api', 1780000100)`,
    )
    .bind(eventIdOf(900), eventIdOf(9), eventIdOf(109), body)
    .run()
}

/** クラス名を含めず、返した値だけを比べる。 */
function toPlain(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value))
}

function sequences(items: ReadonlyArray<{ eventId: string }>): number[] {
  return items.map((item) => Number(item.eventId.slice(-12)))
}

describe("Companyの監査の照会", () => {
  test("新しい順に分け、次と前のページを同じ範囲で往復する", async () => {
    const audit = await fixture()
    const first = await audit.events.search({
      limit: 2,
      cursor: null,
      filters: AuditEventFiltersValue.create({}),
    })
    expect(sequences(first.items)).toEqual([5, 4])
    expect(first.previousCursor).toBeNull()

    const second = await audit.events.search({
      limit: 2,
      cursor: first.nextCursor,
      filters: AuditEventFiltersValue.create({}),
    })
    expect(sequences(second.items)).toEqual([3, 2])

    const last = await audit.events.search({
      limit: 2,
      cursor: second.nextCursor,
      filters: AuditEventFiltersValue.create({}),
    })
    expect(sequences(last.items)).toEqual([1])
    expect(last.nextCursor).toBeNull()

    const back = await audit.events.search({
      limit: 2,
      cursor: last.previousCursor,
      filters: AuditEventFiltersValue.create({}),
    })
    expect(sequences(back.items)).toEqual([3, 2])

    const start = await audit.events.search({
      limit: 2,
      cursor: back.previousCursor,
      filters: AuditEventFiltersValue.create({}),
    })
    expect(sequences(start.items)).toEqual([5, 4])
    expect(toPlain([first, second, last, back, start])).toMatchSnapshot()
  })

  test("絞り込みと、別の絞り込みへ使い回した位置の拒否", async () => {
    const audit = await fixture()
    const denied = await audit.events.search({
      limit: 1,
      cursor: null,
      filters: AuditEventFiltersValue.create({ outcome: "denied" }),
    })
    expect(sequences(denied.items)).toEqual([2])

    const page = await audit.events.search({
      limit: 1,
      cursor: null,
      filters: AuditEventFiltersValue.create({
        action: "audit.event.searched",
        fromEpoch: 1_780_000_001,
        toEpoch: 1_780_000_002,
      }),
    })
    expect(sequences(page.items)).toEqual([3])

    for (const query of [
      { limit: 1, cursor: page.nextCursor, filters: AuditEventFiltersValue.create({}) },
      {
        limit: 2,
        cursor: page.nextCursor,
        filters: AuditEventFiltersValue.create({ action: "audit.event.searched" }),
      },
      { limit: 1, cursor: "broken", filters: AuditEventFiltersValue.create({}) },
    ]) {
      await expect(audit.events.search(query)).rejects.toMatchObject({
        code: "invalid_audit_cursor",
      })
    }

    await expect(
      audit.events.search({ limit: 101, cursor: null, filters: AuditEventFiltersValue.create({}) }),
    ).rejects.toMatchObject({ code: "audit_invalid_query" })
  })

  test("一件の本文と、書き出したCSVを保存した値のまま返す", async () => {
    const audit = await fixture()
    expect(await audit.events.findByEventId(eventIdOf(7))).toBeNull()
    expect(toPlain(await audit.events.findByEventId(eventIdOf(5)))).toMatchSnapshot()

    const rows = await audit.events.export({ filters: AuditEventFiltersValue.create({}) })
    expect(sequences(rows)).toEqual([5, 4, 3, 2, 1])
    expect(toAuditCsv(rows)).toMatchSnapshot()
  })

  test("一度に読めない大きな本文も、分けて読んで元の文字列へ戻す", async () => {
    const audit = await fixture()
    const body = JSON.stringify({ text: "監査".repeat(200_000) })
    await insertLargeEvent(audit.database, body)

    const detail = await audit.events.findByEventId(eventIdOf(9))
    expect(detail?.beforeJson === body).toBe(true)

    const rows = await audit.events.export({ filters: AuditEventFiltersValue.create({}) })
    expect(sequences(rows)).toEqual([9, 5, 4, 3, 2, 1])
    expect(rows[0]?.beforeJson === body).toBe(true)
  })

  test("一覧の一件が一度に読めない大きさでも、分けて読む", async () => {
    const audit = await fixture()
    const targetId = "監査".repeat(200_000)
    await audit.database
      .prepare(
        `INSERT INTO company_audit_events
           (id, event_id, request_id, action, target_type, target_id, outcome, client_name, created_at)
         VALUES (?, ?, ?, 'audit.event.read', 'audit_event', ?, 'succeeded', 'api', 1780000100)`,
      )
      .bind(eventIdOf(900), eventIdOf(9), eventIdOf(109), targetId)
      .run()

    const page = await audit.events.search({
      limit: 3,
      cursor: null,
      filters: AuditEventFiltersValue.create({}),
    })
    expect(sequences(page.items)).toEqual([9, 5, 4])
    expect(page.items[0]?.targetId === targetId).toBe(true)
  })
})
