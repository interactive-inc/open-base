import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { testAccountId } from "@tests/system/system-test-id.test-support"
import type { D1Connection } from "@open-base/core/lib/d1/d1-connection"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { PublishSystemNotification } from "@open-base/core/messaging/notification/application/publish-system-notification"
import { NotificationMessageRepository } from "@open-base/core/messaging/notification/infrastructure/repositories/notification-message.repository"

export const first = testAccountId("first")
export const second = testAccountId("second")
export const suspended = testAccountId("suspended")
export const deliveredAt = new Date("2026-01-01T09:00:00.000Z")

/** 全ての migration を流し、有効なアカウント二つと停止したアカウント一つを入れたDB。 */
export async function notificationDatabase() {
  const db = await createLocalD1Database()
  await db.batch(
    [first, second, suspended].map((id) =>
      db
        .prepare(
          "INSERT INTO system_accounts (id, status, token_version, created_at, updated_at) VALUES (?, ?, 0, 0, 0)",
        )
        .bind(id, id === suspended ? "suspended" : "active"),
    ),
  )
  return db
}

/** 本人のアカウントを停止する。資格の版を一緒に上げないと、DBが断る。 */
export const suspend = (db: D1Database, accountId: string) =>
  db
    .prepare(
      "UPDATE system_accounts SET status = 'suspended', token_version = token_version + 1, updated_at = updated_at + 1 WHERE id = ?",
    )
    .bind(accountId)
    .run()

/** 保存の条件（`guards`）を付けた実行環境。 */
export const senderContext = (db: D1Connection, guards: readonly D1PreparedStatement[] = []) =>
  withRevisionAccess(createContext(db), {
    accountId: first,
    requestId: "request",
    now: deliveredAt,
    guards,
    disclose: async () => {},
    audit: () => [],
  })

type Input = Parameters<PublishSystemNotification["execute"]>[0]

export const publish = (
  db: D1Connection,
  input: Partial<Input> = {},
  guards: readonly D1PreparedStatement[] = [],
) => {
  const context = senderContext(db, guards)
  return new PublishSystemNotification(context, {
    messageRepository: new NotificationMessageRepository(context),
  }).execute({
    recipientAccountIds: [first],
    kind: "system:test",
    title: "Title",
    createdAt: deliveredAt,
    ...input,
  })
}

/** 届けた通知の、本人の配信の識別子。 */
export async function deliver(db: D1Connection, input: Partial<Input> = {}) {
  const published = await publish(db, input)
  if (published instanceof Error) {
    throw published
  }
  return published.recipients[0]!.id
}

/** `statement` に合う文を含む一括の実行を、確定させた後に応答だけを失わせる。 */
export function loseResponse(db: D1Database, statement: RegExp): D1Connection {
  let lost = false
  return {
    prepare: (query) => {
      lost ||= statement.test(query)
      return db.prepare(query)
    },
    batch: async <T>(statements: D1PreparedStatement[]) => {
      const results = await db.batch<T>(statements)
      if (lost) {
        lost = false
        throw new Error("Network connection lost.")
      }
      return results
    },
  }
}
