import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"
import { vehicleInputSchema } from "@/api/http/asset/vehicle-input"

/** 社用車の台帳。車検や保険が有効かを判定せず、使用を止めない。 */
export function registerVehicleTools(server: McpServer) {
  server.tool(
    "list_vehicles",
    "Use expires_by for retained vehicles with inspection or insurance due by that day, home_base for an exact base, or group_by=home_base with pagination alone to count all retained vehicles by base. List company vehicles with their registration number, kind, capacity, home base, holding, status and the expiry dates of the inspection and insurances. Expiry dates are recorded facts; this tool does not judge whether a vehicle may be used. Set history with an ID to read every version.",
    {
      id: z.uuid().lowercase().optional(),
      home_base: z.string().trim().min(1).max(200).optional(),
      expires_by: z.iso.date().optional(),
      group_by: z.literal("home_base").optional(),
      search: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/asset/vehicles", { query })),
  )
  server.tool(
    "save_vehicle",
    "Register or amend a company vehicle only with explicit user intent. Expected revision 0 registers it. The kind cannot change after registration, two vehicles not disposed of cannot share a registration number, and a disposed vehicle accepts no more versions. A leased or other vehicle needs a holding reference. The reason is optional. verification says how this version was checked against its source: evidence (registry, document, self_reported, website, business_card or other) and checked_on, never after today. Send it only when a person actually checked this content; omit it otherwise. It is never carried over from the previous version, and null in a list means not checked. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: vehicleInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/asset/vehicles", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "delete_vehicle",
    "Delete a company vehicle with all its versions only with explicit user intent. A vehicle that any alcohol check or driving log refers to is refused; record it as disposed instead. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.",
    { id: z.uuid().lowercase(), expected_revision: z.number().int().positive().max(2147483647) },
    toolAnnotations.destructive,
    async ({ id, expected_revision }) =>
      jsonResult(
        await apiRequest(`/asset/vehicles/${segment(id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
}
