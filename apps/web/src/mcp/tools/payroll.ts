import { payrollResultInputSchema } from "@/api/http/accounting/payroll-result-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { apiRequest } from "@/mcp/lib/api-request"

const root = "/accounting/payroll/results"
const month = z.string().regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/)

/** 給与の結果。外の仕組みが計算した額を写すだけで、計算も支払もしない。 */
export function registerPayrollTools(server: McpServer) {
  server.tool(
    "list_payroll_results",
    "List payroll results received from the system that calculated them: one record per employee, kind (salary, bonus or other), pay period and pay day, with attendance, earnings, deductions, employer_costs, gross_yen, deductions_yen and net_yen. Without payroll:read you see only your own. paid_from and paid_to (both included) filter by pay day, and search matches the reference number of the source system exactly. Reads record the IDs and revisions in the audit, never amounts.",
    {
      id: z.uuid().lowercase().optional(),
      employee_id: z
        .string()
        .regex(/^\S{1,128}$/)
        .optional(),
      paid_from: z.iso.date().optional(),
      paid_to: z.iso.date().optional(),
      status: z.enum(["recorded", "voided"]).optional(),
      search: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(root, { query })),
  )
  server.tool(
    "get_payroll_totals",
    "Add up the payroll results of everyone by the month they were paid and by kind, from one month to another, both included: the number of results, gross_yen, deductions_yen, net_yen and employer_costs_yen. Voided results are not counted. Use it to check the payroll journal entry. Requires payroll:read.",
    { from: month, to: month },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(`${root}/totals`, { query })),
  )
  server.tool(
    "save_payroll_result",
    "Record, correct or void a payroll result only with explicit user intent. Copy the figures from the system that calculated the pay and name it in source; nothing is calculated here, but the earnings must add up to gross_yen, the deductions to deductions_yen, and the difference must be net_yen. Use a negative amount for an item that reduces its list. salary needs attendance; work_days_hundredths is days times 100. The employee, kind and period never change after the first version, and the same employee cannot have two results with the same kind, period and pay day. voided keeps every figure and ends the record. reason tells why this version was added, is always required and can be read by the employee. This never pays anyone, files anything or posts a journal entry. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: payrollResultInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
}
