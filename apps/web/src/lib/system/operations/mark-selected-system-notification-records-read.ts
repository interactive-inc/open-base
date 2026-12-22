import { createContext } from "@open-base/core/lib/database/execution-context"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { SystemNotificationRepository } from "@open-base/core/system/notification/infrastructure/repositories/notifications/system-notification.repository"

/** 呼び出し側が可視性を確認したAccount deliveryだけを既読にする公開契約。 */
export async function markSelectedSystemNotificationRecordsRead(
  input: Readonly<{
    database: D1Database
    recipientAccountId: AccountId
    deliveryIds: ReadonlyArray<string>
    readAt: Date
  }>,
): Promise<number | Error> {
  return new SystemNotificationRepository(createContext(input.database)).markSelectedRecordsRead(
    input,
  )
}
