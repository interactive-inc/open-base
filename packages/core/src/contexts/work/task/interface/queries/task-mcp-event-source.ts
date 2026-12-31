import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Action = "create" | "accept" | "submit" | "approve" | "return" | "cancel"
type Props = Readonly<{
  action: Action
  recipient: "assignee" | "accountable"
  description: string
}>

/** タスクの通知。配信先は実際の担当・責任者だけ。管理者でも他人宛ての通知を購読できない。 */
export class TaskMcpEventSource {
  constructor(private readonly c: Context) {}

  definition(props: Props) {
    const recipient =
      props.recipient === "assignee" ? sql`e.assignee_account_id` : sql`e.accountable_account_id`

    return {
      description: props.description,
      inputSchema: {
        type: "object",
        properties: { task_id: { type: "string", format: "uuid" } },
        additionalProperties: false,
      },
      payloadSchema: {
        type: "object",
        properties: { task_id: { type: "string" }, revision: { type: "integer" } },
        required: ["task_id", "revision"],
        additionalProperties: false,
      },
      allowed: (permissions: ReadonlySet<string>) =>
        permissions.has("system:admin") || permissions.has("system:work:read"),
      accepts: (args: Record<string, unknown>) =>
        Object.keys(args).every((key) => key === "task_id") &&
        (args.task_id === undefined ||
          (typeof args.task_id === "string" &&
            /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(args.task_id))),
      start: async () =>
        (
          await toD1Statement(
            this.c.env.DB,
            sql`SELECT coalesce((SELECT seq FROM sqlite_sequence WHERE name='task_mcp_events'),0) AS position`,
          ).first<{ position: number }>()
        )?.position ?? 0,
      next: async (
        owner: string,
        principal: string,
        args: Record<string, unknown>,
        cursor: number,
      ) => {
        const found = await toD1Statement(
          this.c.env.DB,
          sql`
          SELECT e.position,e.task_id,e.revision,e.revision_id,e.occurred_at FROM task_mcp_events e
          WHERE e.position>${cursor} AND e.action=${props.action} AND ${recipient}=${owner}
          AND (${args.task_id ?? null} IS NULL OR e.task_id=${args.task_id ?? null})
          AND EXISTS (SELECT 1 FROM task_revisions current WHERE current.work_item_id=e.task_id
            AND current.revision=(SELECT max(revision) FROM task_revisions WHERE work_item_id=e.task_id)
            AND ((current.assignee_account_id=${owner} AND current.assignee_principal_id=${principal}) OR (current.accountable_account_id=${owner} AND current.accountable_principal_id=${principal})))
          ORDER BY e.position LIMIT 1
        `,
        ).first<{
          position: number
          task_id: string
          revision: number
          revision_id: string
          occurred_at: number
        }>()

        if (!found) {
          return null
        }

        return {
          position: found.position,
          eventId: found.revision_id,
          occurredAt: found.occurred_at,
          data: { task_id: found.task_id, revision: found.revision },
        }
      },
    }
  }
}
