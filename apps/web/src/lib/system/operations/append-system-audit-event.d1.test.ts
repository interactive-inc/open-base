import { createContext } from "@open-base/core/lib/database/create-context"
import { describe, expect, test } from "vitest"
import { SystemAuditEventEntity } from "@open-base/core/system/audit/domain/entities/system-audit-event.entity"
import { appendSystemAuditEvent } from "@/lib/system/operations/append-system-audit-event"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { SystemSessionTestContext } from "@system/test/system-session-test-context.test-support"

function auditEvent() {
  const event = SystemAuditEventEntity.create(crypto.randomUUID(), {
    actorAccountId: "7",
    action: "auth.session.logout",
    targetType: "account",
    targetId: "7",
    outcome: "succeeded",
    reasonCode: null,
    authorizationJson: null,
    beforeJson: null,
    afterJson: null,
    metadataJson: null,
    occurredAt: new Date("2026-01-01T00:00:00.000Z"),
  })
  if (event instanceof Error) {
    throw event
  }
  return event
}

describe("System audit event operations", () => {
  test("呼び出し側のbatchへ追加するappend文を返す", async () => {
    const { context } = await SystemSessionTestContext.create()
    expect(
      new SystemAuditWriter(createContext(context.env.DB)).prepareAppend(auditEvent()),
    ).toHaveLength(2)
  })

  test("監査イベントを照合文と同じbatchで追記する", async () => {
    const { database } = await SystemSessionTestContext.create()
    const event = auditEvent()
    expect(await appendSystemAuditEvent({ database, event })).toBeUndefined()
    expect(
      await database
        .prepare("SELECT actor_account_id FROM system_audit_events WHERE event_id = ?1")
        .bind(event.eventId)
        .first<Record<string, unknown>>(),
    ).toEqual({ actor_account_id: "7" })

    const rejected = await appendSystemAuditEvent({
      database,
      event: auditEvent(),
      assertions: [database.prepare("SELECT json_extract('{}', 'changed') AS ok")],
    })
    expect(rejected).toBeInstanceOf(Error)
    expect(
      await database
        .prepare("SELECT COUNT(*) AS count FROM system_audit_events")
        .first<Record<string, unknown>>(),
    ).toEqual({
      count: 1,
    })
  })
})
