import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { jsonResult } from "@/mcp/lib/json-result"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { apiRequest } from "@/mcp/lib/api-request"
import { expenseInputSchema } from "@/api/http/accounting/expense-input"

/** 立て替えた経費と証憑。承認と取消は承認を受けてから確定し、このツールは承認も送金もしない。 */
export function registerExpenseTools(server: McpServer) {
  server.tool(
    "list_expense_claims",
    "Search expense claims and their receipts by the date paid, the amount range including tax, the payee counterparty ID, the claimant employee ID or status, or by payee name, registration number, purpose, note and receipt file name. Scanned receipts can be filtered by days from receipt to input. Without audit or settle permission only your own claims are returned. Check deduction_review.state on current claims. For changed drafts correct the claim before requesting approval. Have accounting review changed, unidentified or restricted deductions before closing. Eligible drafts include the approval_payload to submit for approval and approved claims the payload to submit for voiding. Set history with an id to read every revision with who changed what. get_record_attachment_url gives the URL that saves a receipt.",
    {
      id: z.uuid().lowercase().optional(),
      search: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
      min_minor: z.number().int().min(0).optional(),
      max_minor: z.number().int().min(0).optional(),
      counterparty_id: z.uuid().lowercase().optional(),
      employee_id: z.string().min(1).max(100).optional(),
      status: z.enum(["draft", "approved", "reimbursed", "voided", "discarded"]).optional(),
      scan_input_over: z.number().int().min(0).max(3650).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/accounting/expenses", { query })),
  )
  server.tool(
    "save_expense_claim",
    "Draft, revise, record approval, record reimbursement, void or discard an expense you paid on behalf of the company only with explicit user intent. Amounts are integer yen including tax; give one line per tax rate as printed on the receipt with the stated tax if printed, and the payee's registration number only if the receipt shows it. A line may name the project_id and organization_id that bear the cost; split a line yourself when several share it. Attach receipts you uploaded as attachments with their hash, mark each as electronic or scanned with the date received, and add more later without removing any. Record approval only with the application number another person approved; this tool cannot approve. Reimbursement records the fact only and never sends money; it needs settle permission and cannot be recorded by the claimant. Fix an approved claim by voiding it with approval and drafting a new claim that names it in corrects. When journal integration is configured and the expense has been posted, voiding creates a reversing draft that still needs approval. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: expenseInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/accounting/expenses", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
}
