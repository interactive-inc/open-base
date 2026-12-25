import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { calendarInputSchema } from "@/api/http/company/calendar-input"
import { registerApiTool } from "@/mcp/lib/api-tool"
import { intentNote } from "@/mcp/lib/intent-note"
import { segment } from "@/mcp/lib/segment"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"

const root = "/company/calendars"

/** 会社の休業日の暦。一つの記録が一つの年の暦になる。 */
export function registerCompanyCalendarTools(server: McpServer) {
  registerApiTool(server, {
    name: "company_calendar_records",
    description:
      "List the company calendars in year order, one per year: the weekdays the company closes every week (0 is Sunday, 6 is Saturday) and the listed dates that are closed or, against the weekday, open. Everyone employed can read them. Set history with an ID to read every version.",
    annotations: toolAnnotations.readOnly,
    input: {
      id: z.uuid().lowercase().optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    request: (query) => ({ path: root, query }),
  })
  registerApiTool(server, {
    name: "company_calendar_business_days",
    description:
      "List the dates the company is open from one day to another, both included, in order. Count them for the number of business days, and count those up to a date to tell which business day it is. A period that touches a year without a calendar is refused with calendar_not_found; do not guess the days, ask for the calendar of that year.",
    annotations: toolAnnotations.readOnly,
    input: { from: z.iso.date(), to: z.iso.date() },
    request: (query) => ({ path: `${root}/business-days`, query }),
  })
  registerApiTool(server, {
    name: "company_calendar_save",
    description: `Register or amend the calendar of one year. Requires org:manage. Expected revision 0 registers it; a year has one calendar and the year never changes. Send the whole calendar each time: days left out are no longer listed. No public holiday is built in, so list every holiday the company takes as a closed day with its name, even on a weekday that is already closed, and list a working day on a closed weekday as open. Ask for the dates instead of inventing them. ${intentNote} Retry with the same body and key; after a conflict read again.`,
    annotations: { ...toolAnnotations.write, idempotentHint: true },
    input: { idempotency_key: z.uuid().lowercase(), record: calendarInputSchema },
    request: ({ idempotency_key, record }) => ({
      path: root,
      method: "POST",
      json: record,
      idempotencyKey: idempotency_key,
    }),
  })
  registerApiTool(server, {
    name: "company_calendar_delete",
    description: `Delete the calendar of a year with all its versions. Requires org:manage. Business days of that year can no longer be listed until a new calendar is registered. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404. ${intentNote}`,
    annotations: toolAnnotations.destructive,
    input: {
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().positive().max(2147483647),
    },
    request: ({ id, expected_revision }) => ({
      path: `${root}/${segment(id)}`,
      method: "DELETE",
      query: { expected_revision },
    }),
  })
}
