import { createContext } from "@open-base/core/lib/database/execution-context"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import {
  SystemNotificationRepository,
  type SystemNotificationRecord,
} from "@open-base/core/system/notification/infrastructure/repositories/notifications/system-notification.repository"

/** 受信Accountの通知を、旧形式を含めて読み取る公開契約。 */
export async function listSystemNotificationRecords(
  input: Readonly<{
    database: D1Database
    recipientAccountId: AccountId
    read?: boolean
    deliveryId?: string
  }>,
): Promise<ReadonlyArray<SystemNotificationRecord> | Error> {
  return new SystemNotificationRepository(createContext(input.database)).listRecordsForAccount(
    input.recipientAccountId,
    input.read ?? null,
    input.deliveryId ?? null,
  )
}
