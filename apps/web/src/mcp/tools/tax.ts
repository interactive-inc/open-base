import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { jsonResult } from "@/mcp/lib/json-result"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { apiRequest } from "@/mcp/lib/api-request"
import { taxCalculationInputSchema } from "@/api/http/accounting/tax-calculation-input"
import { taxDeductionInputSchema } from "@/api/http/accounting/tax-deduction-input"
import { taxProfileInputSchema } from "@/api/http/accounting/tax-profile-input"

/** 消費税の規則、登録情報、税額と控除の割合の計算。申告書は作らず、特例の選択や課税区分の判定もしない。 */
export function registerTaxTools(server: McpServer) {
  server.tool(
    "list_consumption_tax_profiles",
    "List consumption tax profiles of your company and counterparties: taxable status, qualified invoice issuer registrations with their effective periods, the date and source of the last registry check, and your invoice rounding. Search by name, counterparty ID or registration number. Set history with an ID to inspect revisions.",
    {
      id: z.uuid().lowercase().optional(),
      search: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/accounting/taxes/profiles", { query })),
  )
  server.tool(
    "save_consumption_tax_profile",
    "Register, update, correct or void a consumption tax profile only with explicit user intent. Record registration numbers exactly as confirmed on the public registry; never guess them. Updates keep past registration periods; fix past periods with a correction. Expected revision 0 registers a profile. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: taxProfileInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/accounting/taxes/profiles", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "calculate_consumption_tax",
    "Calculate consumption tax for one invoice without saving anything. Each line needs its tax category and the transaction date that fixes the rate (delivery, service completion, or the original sale for returns). Tax is rounded once per rate. Omit rounding to use your company profile. The user decides categories and transitional measures; this tool does not judge them.",
    taxCalculationInputSchema.shape,
    toolAnnotations.readOnly,
    async (body) =>
      jsonResult(
        await apiRequest("/accounting/taxes/calculations", { method: "POST", json: body }),
      ),
  )
  server.tool(
    "get_purchase_tax_deduction",
    "Show the deductible ratio of one purchase by its transaction date without saving anything. Pass a counterparty ID to judge the supplier's registration from its tax profile, or pass registered or unregistered. Unregistered suppliers need the taxable period start and prior purchases from that supplier in the period. Never suggests transactions to lower tax.",
    taxDeductionInputSchema.shape,
    toolAnnotations.readOnly,
    async (body) =>
      jsonResult(await apiRequest("/accounting/taxes/deductions", { method: "POST", json: body })),
  )
  server.tool(
    "list_consumption_tax_rules",
    "Show the consumption tax rule versions with their effective dates, basis and sources. Set on to get the versions applied to that transaction date, and period_starts_on for the purchase cap.",
    {
      on: z.iso.date().optional(),
      period_starts_on: z.iso.date().optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/accounting/taxes/rules", { query })),
  )
}
