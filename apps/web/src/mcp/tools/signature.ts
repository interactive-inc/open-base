import { signatureInputSchema } from "@/api/http/commerce/signature-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { apiRequest } from "@/mcp/lib/api-request"

const root = "/commerce/signatures"

/** 署名の記録。外の署名の製品で起きたことを記録する。送ることも、結果を取りに行くこともしない。 */
export function registerSignatureTools(server: McpServer) {
  server.tool(
    "signature_records",
    "List records of documents signed in an outside signing service or on paper: the files sent and returned (documents), who signs in which order and when each signed (signers), the day every signature was in (completed_on) and what the document is about (subject: a version of an opportunity, a quotation, a contract or a purchase). Search by title or by the name of a signer. Filter by status (sent lists what still waits for signatures), by subject_id, or by external_document_id, the ID the outside service gave. Set history with an ID to inspect revisions. A record is what people entered: it never proves a signature, a certificate or who the signer is. Reads record only IDs and revisions in the audit.",
    {
      id: z.uuid().lowercase().optional(),
      search: z.string().trim().min(1).max(200).optional(),
      status: z.enum(["prepared", "sent", "completed", "cancelled"]).optional(),
      subject_id: z.uuid().lowercase().optional(),
      external_document_id: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(root, { query })),
  )
  server.tool(
    "signature_save",
    "Record the next step of a document signed outside this system only with explicit user intent. This never sends, cancels or fetches anything: do that in the outside service first. Expected revision 0 with status prepared names the people who sign, in signing order and without those who only receive a copy, and attaches the files to send (role original); revise it freely while prepared. After sending, save status sent with external_document (the service and the ID it gave) and sent_on, and change nothing else. If a send may have been interrupted, look for the document in the outside service before sending again. When every signature is in, save completed with completed_on, signed_on of each signer if known, and the returned files appended with role signed; or save cancelled. After completed you can only append returned files, and nothing follows cancelled. A document already signed on paper or in another service starts as completed at expected revision 0. A result that came twice or out of order is refused with the reason (signature_not_sent, signature_already_sent, signature_completed, signature_cancelled, signature_document_repeated): read the record again, do not retry. One external_document ID belongs to one record. Days are days of the company, never in the future, and run in the order sent_on, signed_on, completed_on. Attach files you uploaded as unused attachments. A file already attached to another record cannot be attached here: point subject at the contract version that holds it and leave it out, or upload it again. record_attachment_url gives the URL that saves a file. reason tells why this version was added. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: signatureInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
}
