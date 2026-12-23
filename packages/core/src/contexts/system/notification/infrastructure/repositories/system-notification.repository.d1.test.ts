import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { createContext } from "@open-base/core/lib/database/create-context"
import { SystemNotificationRepository } from "@open-base/core/system/notification/infrastructure/repositories/system-notification.repository"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { testAccountId, testLiteralId } from "@tests/system/system-test-id.test-support"
import { describe, expect, test } from "vitest"
import { z } from "zod"

const recipientAccountId = new AccountIdValue({ value: testAccountId("account-1") }).value

const deliveryId = z.uuid().parse(testLiteralId("delivery-1"))

/** 壊れた行を読ませるため、本番の制約を外した表を使う。 */
const unconstrainedSchema = `
CREATE TABLE system_notification_messages (
  id, kind, title, body, source_type, source_id, action_type, action_id, priority, dedupe_key, created_at
);
CREATE TABLE system_notification_resource_scopes (message_id, resource_type, resource_id);
CREATE TABLE system_notification_deliveries (
  id, message_id, recipient_account_id, delivered_at, read_at, dismissed_at
);
`

type Rows = Readonly<{
  source_type?: string | null
  source_id?: string | null
  action_type?: string | null
  action_id?: string | null
  read_at?: number | null
}>

async function createRepository(rows: Rows) {
  const database = await createLocalD1Database({ schema: unconstrainedSchema })
  await database.batch([
    database
      .prepare(`INSERT INTO system_notification_messages
        VALUES (?1, 'system:test.created', 'plain title', NULL, ?2, ?3, ?4, ?5, 'high', NULL, 1000)`)
      .bind(
        testLiteralId("message-1"),
        rows.source_type ?? null,
        rows.source_id ?? null,
        rows.action_type ?? null,
        rows.action_id ?? null,
      ),
    database
      .prepare(`INSERT INTO system_notification_resource_scopes
        VALUES (?1, 'system:test.scope', 'resource-1')`)
      .bind(testLiteralId("message-1")),
    database
      .prepare(`INSERT INTO system_notification_deliveries VALUES (?1, ?2, ?3, 2000, ?4, NULL)`)
      .bind(deliveryId, testLiteralId("message-1"), recipientAccountId, rows.read_at ?? null),
  ])
  return new SystemNotificationRepository(createContext(database))
}

describe("SystemNotificationRepository", () => {
  test("行をMessageとDeliveryへ復元する", async () => {
    const repository = await createRepository({
      source_type: "system:test.source",
      source_id: "source-1",
      action_type: "system:test.action",
      action_id: "target-1",
    })
    const found = await repository.findByDeliveryIdForAccount(deliveryId, recipientAccountId)
    if (found instanceof Error || found === null) {
      throw found ?? new Error("missing")
    }

    expect(found.message.source).toEqual({ type: "system:test.source", id: "source-1" })
    expect(found.message.action).toEqual({ type: "system:test.action", id: "target-1" })
    expect(found.message.resourceScope).toEqual({ type: "system:test.scope", id: "resource-1" })
    expect(found.message.priority).toBe("high")
    expect(found.message.createdAt).toEqual(new Date(1_000))
    expect(String(found.delivery.recipientAccountId)).toBe(testAccountId("account-1"))
    expect(found.delivery.deliveredAt).toEqual(new Date(2_000))
  })

  test("壊れた時系列の配信を拒否する", async () => {
    const repository = await createRepository({ read_at: 1_999 })

    expect(
      await repository.findDeliveryByIdForAccount(deliveryId, recipientAccountId),
    ).toBeInstanceOf(Error)
    expect(
      await repository.findByDeliveryIdForAccount(deliveryId, recipientAccountId),
    ).toBeInstanceOf(Error)
  })

  test("種類と識別子の片方が欠けた参照を拒否する", async () => {
    const source = await createRepository({ source_type: "system:test.source" })
    const action = await createRepository({ action_type: "system:test.action" })

    expect(await source.findByDeliveryIdForAccount(deliveryId, recipientAccountId)).toBeInstanceOf(
      Error,
    )
    expect(await action.findByDeliveryIdForAccount(deliveryId, recipientAccountId)).toBeInstanceOf(
      Error,
    )
  })
})
