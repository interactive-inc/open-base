import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { jsonResult } from "@/mcp/lib/json-result"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"
import { fixedAssetInputSchema } from "@/api/http/accounting/fixed-asset-input"
import { fixedAssetRunInputSchema } from "@/api/http/accounting/fixed-asset-run-input"

/**
 * 固定資産の台帳、期間の償却、除却と売却、償却資産の申告の材料。承認の要る版は承認を受けてから記録し、このツールは
 * 承認しない。耐用年数と、どの処理の区分を使うかは利用者が判断する。
 */
export function registerFixedAssetTools(server: McpServer) {
  server.tool(
    "list_fixed_assets",
    "List fixed assets with their name, category, acquisition and service dates, whole-yen cost, method (straight_line, declining_balance, lump_sum, immediate, immediate_sme), useful life the user determined, property tax class, organization unit, location, status (pending, in_service, disposed, sold, withdrawn), the applied rule version and the disposal result. Requests waiting for approval include the approval_payload to submit as an application request. Narrow by status, method, organization_unit_id or municipality, search the name or category, and set history with an ID to read every version.",
    {
      id: z.uuid().lowercase().optional(),
      search: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
      status: z.enum(["pending", "in_service", "disposed", "sold", "withdrawn"]).optional(),
      method: z
        .enum(["straight_line", "declining_balance", "lump_sum", "immediate", "immediate_sme"])
        .optional(),
      organization_unit_id: z.uuid().lowercase().optional(),
      equipment_id: z.uuid().lowercase().optional(),
      municipality: z.string().trim().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/accounting/fixed-assets", { query })),
  )
  server.tool(
    "save_fixed_asset",
    "Register, correct, dispose of or sell a fixed asset only with explicit user intent. Optionally link an equipment record by id and revision with equipment:read. Expected revision 0 registers it directly when the cost is below the approval threshold; otherwise save a drafted revision, have another person approve its approval_payload and then save registered with the application number. Corrections that change the cost, dates, method, useful life or opening balance need the same approval when either cost reaches the threshold: save correction_requested with the corrected content, then corrected with the application number. Once depreciation is recorded the acquisition and service dates, method and opening balance never change. Disposal and sale always need approval: save disposal_requested with the date, fiscal year, proceeds and reason, then disposed with the application number; recording depreciates through the disposal month, fixes the gain or loss and opens a journal draft when accounts are configured, and is refused in a closed journal period. withdrawn cancels a pending request. This tool cannot approve. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: fixedAssetInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/accounting/fixed-assets", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "get_depreciation_schedule",
    "Read the recorded depreciation of one fixed asset and the projected depreciation per fiscal year after the last record, until it is fully depreciated or the number of years is reached. The projection is not saved and assumes 12-month fiscal years after the first. Give starts_on and ends_on of the fiscal year to project from when nothing is recorded yet.",
    {
      asset_id: z.uuid().lowercase(),
      starts_on: z.iso.date().optional(),
      ends_on: z.iso.date().optional(),
      years: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async ({ asset_id, ...query }) =>
      jsonResult(
        await apiRequest(`/accounting/fixed-assets/${segment(asset_id)}/schedule`, { query }),
      ),
  )
  server.tool(
    "list_depreciation_runs",
    "List depreciation runs with their fiscal year, last month, lines per asset, total and journal draft. Narrow by through_month or the fiscal year's starts_on, and search the reason.",
    {
      id: z.uuid().lowercase().optional(),
      search: z.string().trim().min(1).max(200).optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
      through_month: z
        .string()
        .regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/)
        .optional(),
      fiscal_year_starts_on: z.iso.date().optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/accounting/fixed-assets/runs", { query })),
  )
  server.tool(
    "record_depreciation_run",
    "Record depreciation for a period only with explicit user intent. Each asset in service is depreciated from the month after its last record through through_month of the given fiscal year, which must match the journal's fiscal year. The run is refused when the journal period containing the month's last day is closed, when any asset missed the previous fiscal year, or when the small asset special rule would exceed the year's cap. At most 200 assets per run; when remaining is true, record another run for the same month. A positive total opens one journal draft when accounts are configured. Requires journal read access. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: fixedAssetRunInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/accounting/fixed-assets/runs", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "get_fixed_asset_property_tax",
    "Read the material for the depreciable assets declaration of a year: assets held on January 1 that have a property tax class, grouped by municipality with their acquisition cost and date, useful life and location. Assets expensed at once and lump-sum assets are only counted. This does not compute the assessed value or file anything; the deadline shown is January 31.",
    { year: z.number().int().min(1990).max(2999) },
    toolAnnotations.readOnly,
    async (query) =>
      jsonResult(await apiRequest("/accounting/fixed-assets/property-tax", { query })),
  )
}
