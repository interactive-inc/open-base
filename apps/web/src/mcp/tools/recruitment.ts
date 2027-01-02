import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { apiRequest } from "@/mcp/lib/api-request"
import { recruitmentApplicationInputSchema } from "@/api/http/talent/recruitment-application-input"
import { recruitmentErasureInputSchema } from "@/api/http/talent/recruitment-erasure-input"
import { RECRUITMENT_FREE_TEXT_GUIDANCE } from "@/api/http/talent/recruitment-free-text-guidance"
import { recruitmentPostingInputSchema } from "@/api/http/talent/recruitment-posting-input"

const listQuery = {
  id: z.uuid().lowercase().optional(),
  search: z.string().trim().min(1).max(200).optional(),
  history: z.boolean().optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}

/** 採用の求人、候補者と応募、候補者の消去。合否と内定の承認は人が決め、このツールは決めない。 */
export function registerRecruitmentTools(server: McpServer) {
  server.tool(
    "list_job_postings",
    "List job postings with the working conditions shown to applicants, selection stages, the employees involved in selection and the retention days before candidate data is erased. Set history with an ID to inspect revisions.",
    listQuery,
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/talent/recruitments/postings", { query })),
  )
  server.tool(
    "save_job_posting",
    "Open, revise, correct, close or reopen a job posting only with explicit user intent. You must stay one of the selectors. Expected revision 0 opens a posting. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: recruitmentPostingInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/talent/recruitments/postings", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "list_job_applications",
    "List candidates and their applications for postings where you are a selector. Every read is audited. Search by candidate ID, posting ID, status or name. For a candidate disclosure, set disclosure_candidate_id alone with optional pagination. This selects only the requested candidate and returns their application history and originally shown posting terms, excluding interview evaluations, notes and unapproved offers. Set response_due_by to find unanswered offers or handover_due_by for accepted offers awaiting handover by start date. Use handover=true after handover with an optional application ID to share only employee ID, dates and agreed terms with HR. Never forward the full application. Set history with an ID to inspect revisions.",
    {
      ...listQuery,
      disclosure_candidate_id: z.uuid().lowercase().optional(),
      response_due_by: z.iso.date().optional(),
      handover: z.literal("true").optional(),
      handover_due_by: z.iso.date().optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/talent/recruitments/applications", { query })),
  )
  server.tool(
    "save_job_application",
    `Record an application step only with explicit user intent that states the decision. Only on the initial application, attach private documents as attachment_id and sha256 pairs. Upload PDFs using generic names resume.pdf, portfolio.pdf or application.pdf with no personal names or personal numbers. Documents are immutable. Use get_record_attachment_url with kind recruitment_application. You may organize documents and schedules, but never decide to advance, reject or offer on your own. Make an offer only with an application number approved on the decision page for the listed approval_payload. Hand over only to an employee already registered in the company ledger. ${RECRUITMENT_FREE_TEXT_GUIDANCE} Retry with the same body and key.`,
    { idempotency_key: z.uuid().lowercase(), record: recruitmentApplicationInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/talent/recruitments/applications", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "list_candidate_erasure_deadlines",
    "List candidates whose applications have all ended, with their erasure due dates. Returns identifiers only.",
    {
      due_by: z.iso
        .date()
        .optional()
        .describe("Only candidates whose erasure due date is on or before this date"),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/talent/recruitments/erasures", { query })),
  )
  server.tool(
    "erase_candidate",
    "For applications with documents, request prepare_approval=true and submit exactly the returned approval_payload for human approval, then omit prepare_approval and supply application_number. A human session and personal data erasure permission are required. Permanently erase a candidate and all of their applications only with explicit user intent. Use retention_expired after the due date, or candidate_request when the candidate asked. Only the fact and identifiers remain. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: recruitmentErasureInputSchema },
    { ...toolAnnotations.destructive, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/talent/recruitments/erasures", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
}
