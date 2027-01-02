import { bankAccountInputSchema } from "@/api/http/external/bank-account-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"

const root = "/external/bank-accounts"

/** 取引先の口座。銀行、支店、種類、番号、名義とその読みを持つ。送金はしない。 */
export function registerBankAccountTools(server: McpServer) {
  server.tool(
    "list_counterparty_bank_accounts",
    "List the bank accounts you pay your counterparties into: bank, branch, type, number and holder name, one record per account. Filter by counterparty_id and status; search matches a part of the holder name, its kana reading or the bank name, never the number. The history of one account keeps every earlier number with the reason it changed. This never sends money or contacts a bank. Reads record the account IDs and revisions in the audit, never numbers, holder names or search words.",
    {
      id: z.uuid().lowercase().optional(),
      counterparty_id: z.uuid().lowercase().optional(),
      status: z.enum(["active", "closed"]).optional(),
      search: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(root, { query })),
  )
  server.tool(
    "save_counterparty_bank_account",
    "Record or correct a counterparty's bank account only with explicit user intent. Expected revision 0 records it. A changed number is a common start of payment fraud: before saving one, confirm it with the counterparty through a contact you already know, not through the message that asked for the change, and write how you confirmed it in reason, which is always required. Send every field and null for what is unknown. Only holder_name_kana, the kana reading of the holder name that a transfer form asks for, may be omitted: it then keeps the reading of the previous version while holder_name stays the same, and null clears it. Keep leading zeros. In Japan bank_code has 4 digits and branch_code 3 digits. For an account in another country put the BIC, or the bank number used in that country, in bank_code, the IBAN or account number in number, and null in branch_code. type is ordinary, checking, savings or other. The counterparty never changes; the same active account of the same counterparty is refused. Close an account that is no longer used. verification says how this version was checked against its source: evidence (registry, document, self_reported, website, business_card or other) and checked_on, never after today. Send it only when a person actually checked this content; omit it otherwise. It is never carried over from the previous version, and null in a list means not checked. For a changed number, confirm with the counterparty first and record self_reported or document with the day. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: bankAccountInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
  server.tool(
    "delete_counterparty_bank_account",
    "Delete a bank account recorded by mistake, or one its holder asked you to erase, with all its versions and earlier numbers. Close an account that is only no longer used instead. An account that any version of a payment request names is refused, because it shows where the payment was approved to go. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404. The deletion is kept in the audit log without the number or the holder name.",
    { id: z.uuid().lowercase(), expected_revision: z.number().int().positive().max(2147483647) },
    toolAnnotations.destructive,
    async ({ id, expected_revision }) =>
      jsonResult(
        await apiRequest(`${root}/${segment(id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
}
