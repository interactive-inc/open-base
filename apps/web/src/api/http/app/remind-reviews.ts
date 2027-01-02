import { AuditNoticeAdapter } from "@open-base/core/collection/collection/infrastructure/adapters/audit-notice.adapter"
import { createContext } from "@open-base/core/lib/database/create-context"
import type { Bindings } from "@/bindings"
import {
  collectionExceptionActions,
  collectionHistoryExceptions,
} from "@open-base/core/database/schema/collection/collection"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

export async function remindReviews(env: Bindings) {
  if (!env.APP_AUDIT_NOTIFY) {
    return
  }
  const rows = await toD1Statement(
    env.DB,
    sql`SELECT id,organization_id,issuer,expires_at FROM ${collectionHistoryExceptions} x WHERE expires_at<=${Date.now()} AND NOT EXISTS(SELECT 1 FROM ${collectionExceptionActions} WHERE exception_id=x.id AND action='review') ORDER BY expires_at,id LIMIT 100`,
  ).all()
  if (rows.results.length) {
    const failure = await new AuditNoticeAdapter(createContext(env.DB)).execute({
      service: env.APP_AUDIT_NOTIFY,
      message: { action: "pending_reviews", items: rows.results },
    })
    if (failure) {
      throw failure
    }
  }
}
