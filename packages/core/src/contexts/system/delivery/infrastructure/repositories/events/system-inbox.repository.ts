import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

type SystemInboxMessageView = Readonly<{
  id: string
  sourceKey: string
  externalMessageId: string
  payloadDigest: string
  status: "accepted" | "processed" | "rejected"
  receivedAt: Date
  processedAt: Date | null
  reasonCode: string | null
}>

export class SystemInboxRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async acceptInbox(
    input: Readonly<{
      id: string
      sourceKey: string
      externalMessageId: string
      payloadDigest: string
      receivedAt: Date
    }>,
    auditStatements: ReadonlyArray<D1PreparedStatement>,
  ): Promise<
    | Readonly<{ status: "accepted" | "replayed"; message: SystemInboxMessageView }>
    | "conflict"
    | Error
  > {
    try {
      const existing = await this.findInboxByExternalMessage(input)

      if (existing instanceof Error) {
        return existing
      }

      if (existing !== null) {
        return existing.payloadDigest === input.payloadDigest
          ? { status: "replayed", message: existing }
          : "conflict"
      }

      const statements = [
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO system_inbox_messages
             (id, source_key, external_message_id, payload_digest, status,
              received_at, processed_at, reason_code)
           VALUES (${input.id}, ${input.sourceKey}, ${input.externalMessageId}, ${input.payloadDigest}, 'accepted', ${input.receivedAt.getTime()}, NULL, NULL)`,
        ),
        ...auditStatements,
      ]

      const results = await this.c.env.DB.batch(statements)

      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("System inbox acceptance batch did not succeed")
      }

      return {
        status: "accepted",
        message: { ...input, status: "accepted", processedAt: null, reasonCode: null },
      }
    } catch (caught) {
      if (
        !(caught instanceof Error) ||
        !caught.message.includes("UNIQUE constraint failed") ||
        !caught.message.includes("system_inbox_messages.source_key") ||
        !caught.message.includes("system_inbox_messages.external_message_id")
      ) {
        return caught instanceof Error ? caught : new Error("failed to accept System inbox message")
      }

      const existing = await this.findInboxByExternalMessage(input)

      if (existing instanceof Error) {
        return existing
      }

      if (existing !== null) {
        return existing.payloadDigest === input.payloadDigest
          ? { status: "replayed", message: existing }
          : "conflict"
      }

      return caught instanceof Error ? caught : new Error("failed to accept System inbox message")
    }
  }

  async completeInbox(
    id: string,
    outcome: "processed" | "rejected",
    reasonCode: string | null,
    at: Date,
    auditStatements: ReadonlyArray<D1PreparedStatement>,
  ): Promise<"updated" | "not_found" | "conflict" | Error> {
    const current = await this.findInbox(id)

    if (current === null) {
      return "not_found"
    }

    if (current instanceof Error) {
      return current
    }

    if (current.status !== "accepted") {
      return "conflict"
    }

    if ((outcome === "rejected") !== (reasonCode !== null)) {
      return "conflict"
    }

    try {
      const statements: D1PreparedStatement[] = [
        toD1Statement(
          this.c.env.DB,
          sql`UPDATE system_inbox_messages
           SET status = ${outcome}, processed_at = ${at.getTime()}, reason_code = ${reasonCode}
           WHERE id = ${id} AND status = 'accepted'`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE abs(-9223372036854775808) END AS ok`,
        ),
      ]

      if (outcome === "rejected") {
        statements.push(
          toD1Statement(
            this.c.env.DB,
            sql`INSERT INTO system_dead_letters
               (id, source_type, source_id, payload_digest, reason_code, attempt,
                recorded_at, requeued_job_id, requeued_at)
             VALUES (${this.c.var.uuid()}, 'inbox', ${id}, ${current.payloadDigest}, ${reasonCode}, 0, ${at.getTime()}, NULL, NULL)`,
          ),
        )
      }

      statements.push(...auditStatements)

      const results = await this.c.env.DB.batch(statements)

      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("System inbox completion batch did not succeed")
      }

      return "updated"
    } catch (caught) {
      if (caught instanceof Error && caught.message.includes("integer overflow")) {
        return "conflict"
      }

      return caught instanceof Error ? caught : new Error("failed to complete System inbox message")
    }
  }

  private async findInboxByExternalMessage(
    input: Readonly<{ sourceKey: string; externalMessageId: string }>,
  ): Promise<SystemInboxMessageView | null | Error> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT id FROM system_inbox_messages
         WHERE source_key = ${input.sourceKey} AND external_message_id = ${input.externalMessageId} LIMIT 1`,
      ).first<{ id: string }>()

      return row === null ? null : this.findInbox(row.id)
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to replay System inbox message")
    }
  }

  private async findInbox(id: string): Promise<SystemInboxMessageView | null | Error> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT id, source_key, external_message_id, payload_digest, status,
                received_at, processed_at, reason_code
         FROM system_inbox_messages WHERE id = ${id} LIMIT 1`,
      ).first<{
        id: string
        source_key: string
        external_message_id: string
        payload_digest: string
        status: "accepted" | "processed" | "rejected"
        received_at: number
        processed_at: number | null
        reason_code: string | null
      }>()

      return row === null
        ? null
        : {
            id: row.id,
            sourceKey: row.source_key,
            externalMessageId: row.external_message_id,
            payloadDigest: row.payload_digest,
            status: row.status,
            receivedAt: new Date(row.received_at),
            processedAt: row.processed_at === null ? null : new Date(row.processed_at),
            reasonCode: row.reason_code,
          }
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to read System inbox message")
    }
  }
}
