import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { integer, sqliteView, text } from "drizzle-orm/sqlite-core"

/** 今も有効なアカウント。`kind` は主体の種類で、`created_at` はアカウントと主体のうち後に作られた時刻。 */
export const systemActiveAccounts = sqliteView("system_active_accounts", {
  accountId: text("account_id").notNull().$type<AccountIdValue["value"]>(),
  kind: text("kind", { enum: ["human", "agent", "service", "connector"] }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
}).existing()
