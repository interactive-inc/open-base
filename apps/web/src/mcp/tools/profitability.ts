import { laborRateInputSchema } from "@/api/http/accounting/labor-rate-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { apiRequest } from "@/mcp/lib/api-request"

const root = "/accounting/profitability"

/** 案件と商品の採算。記録済みの事実を足し引きするだけで、共通費は配らない。 */
export function registerProfitabilityTools(server: McpServer) {
  server.tool(
    "list_project_profits",
    "Read the profit of each client project you can see, in JPY. revenue has contracted_minor (the accepted order line, or the share this project took over), scheduled_minor and recorded_minor (revenue schedules), invoiced_minor (issued invoices for the order line, or issued from the billing plan of the project, minus returns) and actual_source (schedule, invoice or null). costs has purchases (requested, ordered and accepted), expenses (approved and draft) and labor (minutes, and amount_minor at the standard hourly rate of the day worked). forecast_profit_minor is the contracted amount, or the scheduled revenue when there is no order, minus ordered purchases, approved expenses and labor so far. actual_profit_minor is recorded revenue, or the invoiced amount when the deal has no revenue schedule, minus accepted purchases, approved expenses and labor. A profit is null, never a guess, when unavailable names what is missing: labor_rate_missing, foreign_currency, revenue_missing, actual_revenue_missing (nothing recorded or invoiced yet) or invoice_return_unallocated (a return on an invoice with several lines). mixes_price_basis warns that tax-exclusive revenue is compared with tax-inclusive expenses. posted shows income and expense already posted to journals for the project; do not add it to the other figures because it covers the same deals. Shared overhead is never allocated.",
    {
      id: z.uuid().lowercase().optional(),
      status: z.enum(["planned", "active", "completed", "cancelled"]).optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(`${root}/projects`, { query })),
  )
  server.tool(
    "list_offering_profits",
    "Read the gross profit of each product or service in JPY for orders first recorded from one day to another, both included. cost_minor is the ordered quantity times the average cost of the stock issued in the same period, valued the way each stock item is valued. gross_profit_minor is null, never a guess, when unavailable names the reason, such as inventory_issue_missing (nothing was issued, as with services), foreign_currency or a stock valuation error. Ordered amounts are after discounts and are not converted between tax bases.",
    {
      id: z.uuid().lowercase().optional(),
      from: z.iso.date(),
      to: z.iso.date(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(20).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(`${root}/offerings`, { query })),
  )
  server.tool(
    "list_labor_rates",
    "List the standard hourly rates that turn project effort into cost: hourly_yen, effective_on, status (active or withdrawn) and project_id (null for the rate every project shares). On the day worked, the latest active rate of the project wins over the latest shared rate. Rates never name an employee. search matches the reason.",
    {
      id: z.uuid().lowercase().optional(),
      project_id: z.uuid().lowercase().optional(),
      search: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(`${root}/labor-rates`, { query })),
  )
  server.tool(
    "save_labor_rate",
    "Register, correct or withdraw a standard hourly rate only with explicit user intent. Expected revision 0 registers a rate. project_id null is the rate every project shares; it never changes after the first version. Only one active rate can start on the same day for the same project or for the shared rate. To change the cost from some day on, register a new rate with that effective_on; correcting an old one changes past profits too. Use a standard rate for the company or the project, not the pay of one person. reason tells why this version was added and is always required. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: laborRateInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(`${root}/labor-rates`, {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
}
