import { ForbiddenError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { splitPage } from "@open-base/core/lib/utils"
import { HistoryExceptionEntity } from "@open-base/core/collection/collection/domain/entities/history-exception.entity"
import { HistoryExceptionRepository } from "@open-base/core/collection/collection/infrastructure/repositories/history-exception.repository"
import type { ExceptionAccess } from "@open-base/core/collection/collection/infrastructure/repositories/exception-access"
import {
  collectionHistoryExceptions,
  collectionExceptionActions,
} from "@open-base/core/database/schema/collection/collection"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

type Props = Readonly<{
  access: ExceptionAccess
  appId: string
  reason: string
  collectionId?: string | undefined
  status?: "used" | "revoked" | "expired" | undefined
  after?: { expiresAt: number; exceptionId: string } | undefined
  limit: number
}>

type Row = {
  exceptionId: string
  collectionId: string
  recordId: string
  recordSequence: number
  issuer: string
  recipient: string
  incident: string
  issuedAt: number
  expiresAt: number
  status: "used" | "revoked" | "expired"
  usedAt: number | null
  revokedAt: number | null
  revokedBy: string | null
}

/** 自分が今すぐ事後確認できる許可だけを開示する。履歴の本文と自由記入の理由は読まない。 */
export class ReadPendingHistoryReviews {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (!HistoryExceptionEntity.canManage(props.access.actor)) {
      return new ForbiddenError("", "forbidden")
    }

    const details = {
      appId: props.appId,
      action: "pending",
      reason: props.reason,
      collectionId: props.collectionId,
      status: props.status,
      after: props.after,
      limit: props.limit,
    }

    await props.access.requireIntent(details)

    const audit = props.access.auditRead(props.appId, "exception.pending", details)

    if (!audit.length) {
      return new UnavailableError("app_audit_unavailable")
    }

    const eligible = new HistoryExceptionRepository(this.c).reviewableBy(
      props.access.actor.accountId,
    )

    const status = sql`CASE WHEN used.occurred_at IS NOT NULL THEN 'used' WHEN revoked.occurred_at IS NOT NULL THEN 'revoked' ELSE 'expired' END`

    const query = toD1Statement(
      this.c.env.DB,
      sql`SELECT x.id AS exceptionId,x.collection_id AS collectionId,
      x.record_id AS recordId,x.record_sequence AS recordSequence,x.issuer,x.recipient,x.incident,
      x.issued_at AS issuedAt,x.expires_at AS expiresAt,${status} AS status,
      used.occurred_at AS usedAt,revoked.occurred_at AS revokedAt,revoked.actor AS revokedBy
      FROM ${collectionHistoryExceptions} x
      LEFT JOIN ${collectionExceptionActions} used ON used.exception_id=x.id AND used.action='read'
      LEFT JOIN ${collectionExceptionActions} revoked ON revoked.exception_id=x.id AND revoked.action='revoke'
      WHERE x.organization_id=${props.access.actor.organizationId} AND x.app_id=${props.appId}
        AND ${eligible}
        ${props.collectionId ? sql`AND x.collection_id=${props.collectionId}` : sql``}
        ${props.status ? sql`AND ${status}=${props.status}` : sql``}
        ${props.after ? sql`AND (x.expires_at,x.id)>(${props.after.expiresAt},${props.after.exceptionId})` : sql``}
      ORDER BY x.expires_at,x.id LIMIT ${props.limit + 1}`,
    )

    const results = await this.c.env.DB.batch<Row>([...props.access.guards, query, ...audit])
    const page = splitPage(results[props.access.guards.length]!.results, props.limit)

    return {
      items: page.items,
      after: page.nextAfter
        ? { expiresAt: page.nextAfter.expiresAt, exceptionId: page.nextAfter.exceptionId }
        : null,
    }
  }
}
