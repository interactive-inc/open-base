import { incidentEntryInputSchema } from "@/api/http/compliance/incident-entry-input"
import { incidentInputSchema } from "@/api/http/compliance/incident-input"
import { incidentJudgmentInputSchema } from "@/api/http/compliance/incident-judgment-input"
import { incidentReportInputSchema } from "@/api/http/compliance/incident-report-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { jsonResult } from "@/mcp/lib/json-result"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"

const root = "/compliance/incidents"
const path = (id: string, resource?: string) =>
  resource ? `${root}/${segment(id)}/${resource}` : `${root}/${segment(id)}`
const range = {
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}

/** 事故と漏えいの記録、経過、報告の要否の判定、報告と通知の記録、期限。 */
export function registerIncidentTools(server: McpServer) {
  const post = (target: string, idempotencyKey: string | undefined, json: unknown) =>
    apiRequest(target, { method: "POST", json, idempotencyKey })
  server.tool(
    "list_data_incidents",
    "List the latest version of data incidents (leak, loss, damage, unauthorized access, mis-sending, other) with title, status, discovery time, assignee employee, the estimated number of people and the recorded categories (special-care data, financial-damage risk, possibly unlawful purpose, more than 1000 people). The summary, discoverer and affected record references are only in the detail. Filter by status or kind; there is no text search. Reads record the IDs and revisions in the audit.",
    {
      id: z.uuid().lowercase().optional(),
      status: incidentInputSchema.shape.status.optional(),
      kind: incidentInputSchema.shape.kind.optional(),
      ...range,
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(root, { query })),
  )
  server.tool(
    "get_data_incident",
    "Read one data incident in full: every version with who recorded it, the reportability judgment history, the report and notification records, and the deadlines computed from the discovery time even before any judgment (preliminary report guidance of 3 to 5 days, which is guidance and not law; final report within 30 days, or 60 when an unlawful purpose is involved, counting the discovery day as day 1 and moving past weekends, the year-end closure and configured closed dates; GDPR 72 hours only when the deployment enables it) with may_need_report candidate flags. The flags are not a judgment. High risk; reads record the IDs and revisions in the audit.",
    { incident_id: z.uuid().lowercase() },
    toolAnnotations.readOnly,
    async ({ incident_id }) => jsonResult(await apiRequest(path(incident_id))),
  )
  server.tool(
    "save_data_incident",
    "Record a data incident or a new version of it only with explicit user intent. Expected revision 0 registers it as open; the discovery time (when any part of the company learned of it) and the discoverer never change. Affected records are references only (owner kind such as external/person, ID and revision); never put personal data in the title or summary. The assignee must be an active employee with an account. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: incidentInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) => jsonResult(await post(root, idempotency_key, record)),
  )
  server.tool(
    "list_data_incident_entries",
    "Read the progress log of a data incident: investigation, containment, recovery and prevention entries with evidence references to System audit and observability record IDs. Corrected entries stay and corrections point to them. High risk; reads record the IDs in the audit.",
    { incident_id: z.uuid().lowercase(), ...range },
    toolAnnotations.readOnly,
    async ({ incident_id, ...query }) =>
      jsonResult(await apiRequest(path(incident_id, "entries"), { query })),
  )
  server.tool(
    "append_data_incident_entry",
    "Append a progress entry (investigation, containment, recovery, prevention) to an open data incident only with explicit user intent. Entries are never changed; to correct one, append a new entry of the same kind with corrects_id, once per entry. Evidence holds System audit event or observability IDs only. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: incidentEntryInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(await post(path(record.incident_id, "entries"), idempotency_key, record)),
  )
  server.tool(
    "save_data_incident_judgment",
    "Record the human reportability judgment of a data incident only with explicit user intent: the incident revision and facts used, evidence IDs, the judgment time and the result (reportable or not_reportable). The system never decides; the person who judged records it in their own session and agents are refused. Changing it later needs a reason and keeps the earlier versions. The incident revision must be the latest. High risk. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: incidentJudgmentInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(await post(path(record.incident_id, "judgments"), idempotency_key, record)),
  )
  server.tool(
    "record_data_incident_report",
    "Record that a report or notification about a data incident was sent outside this system, only with explicit user intent: preliminary or final report or GDPR notification to the regulator, notice to the affected people, or other, with the time sent and the content as an attachment ID with its SHA-256 or the SHA-256 of the text sent. Nothing is sent from here. A person records it in their own session; agents are refused. Correct by appending a record of the same kind with corrects_id. High risk. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: incidentReportInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(await post(path(record.incident_id, "reports"), idempotency_key, record)),
  )
  server.tool(
    "remind_data_incident_assignee",
    "Notify the assignee of an open data incident about one unmet deadline (preliminary, final or gdpr) through System notifications, only with explicit user intent. The notification carries only the deadline kind and date, and the same deadline and date reaches each recipient once, so retries are safe.",
    {
      incident_id: z.uuid().lowercase(),
      record: z.strictObject({ deadline: z.enum(["preliminary", "final", "gdpr"]) }),
    },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ incident_id, record }) =>
      jsonResult(await post(path(incident_id, "reminders"), undefined, record)),
  )
  server.tool(
    "list_data_incident_deadlines",
    "List open data incidents with unmet deadlines whose last day falls within the given number of days from today (default 3), whatever the reportability judgment, with the computed deadlines. Set needs_assignment=true for cases with no active assignee and account link. If next is assign_employee, review the incident, assign an active employee with the current revision, then send the reminder. Follow next_offset even after an empty page. Reads record the IDs and revisions in the audit.",
    {
      needs_assignment: z.boolean().optional(),
      within_days: z.number().int().min(0).max(90).optional(),
      ...range,
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/compliance/incident-deadlines", { query })),
  )
}
