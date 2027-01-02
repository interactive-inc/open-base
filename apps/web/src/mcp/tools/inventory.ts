import { inventoryDispatchInputSchema } from "@/api/http/commerce/inventory-dispatch-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"
import { inventoryItemInputSchema } from "@/api/http/commerce/inventory-item-input"
import { inventoryLocationInputSchema } from "@/api/http/commerce/inventory-location-input"
import { inventoryMovementInputSchema } from "@/api/http/commerce/inventory-movement-input"
import { inventoryStocktakeInputSchema } from "@/api/http/commerce/inventory-stocktake-input"

/** 在庫の品目、置き場、入出庫、棚卸と、入出庫から計算する在庫の数と評価額。 */
export function registerInventoryTools(server: McpServer) {
  server.tool(
    "list_inventory_items",
    "List inventory items with the goods revision they refer to, unit, negative stock rule, valuation method and status. Filter by offering_id. Quantities are not stored here; use get_inventory_on_hand. Set history with an ID to read every version.",
    {
      id: z.uuid().lowercase().optional(),
      offering_id: z.uuid().lowercase().optional(),
      search: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/commerce/inventory/items", { query })),
  )
  server.tool(
    "save_inventory_item",
    "Register or amend an inventory item only with explicit user intent. Expected revision 0 registers it. The offering revision must exist as goods in the offering catalog, and the caller must be allowed to read offerings. The reason is optional. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: inventoryItemInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/commerce/inventory/items", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "delete_inventory_item",
    "Delete an inventory item with all its versions only with explicit user intent. An item that any movement or stocktake refers to is refused; discontinue it instead. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.",
    { id: z.uuid().lowercase(), expected_revision: z.number().int().positive().max(2147483647) },
    toolAnnotations.destructive,
    async ({ id, expected_revision }) =>
      jsonResult(
        await apiRequest(`/commerce/inventory/items/${segment(id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
  server.tool(
    "list_inventory_locations",
    "List storage locations such as warehouses and shelves. Set history with an ID to read every version.",
    {
      id: z.uuid().lowercase().optional(),
      search: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/commerce/inventory/locations", { query })),
  )
  server.tool(
    "save_inventory_location",
    "Register, amend or close a storage location only with explicit user intent. Expected revision 0 registers it. A location that still holds stock cannot be closed. The reason is optional. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: inventoryLocationInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/commerce/inventory/locations", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "delete_inventory_location",
    "Delete a storage location with all its versions only with explicit user intent. A location that any movement or stocktake refers to is refused; close it instead. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.",
    { id: z.uuid().lowercase(), expected_revision: z.number().int().positive().max(2147483647) },
    toolAnnotations.destructive,
    async ({ id, expected_revision }) =>
      jsonResult(
        await apiRequest(`/commerce/inventory/locations/${segment(id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
  server.tool(
    "list_inventory_movements",
    "List receipts, issues, transfers and adjustments. Filter by item_id, location_id, kind, purchase_id, lot_number or serial_number. Movements are append only and have no version history.",
    {
      id: z.uuid().lowercase().optional(),
      item_id: z.uuid().lowercase().optional(),
      location_id: z.uuid().lowercase().optional(),
      lot_number: z.string().trim().min(1).max(100).optional(),
      serial_number: z.string().trim().min(1).max(100).optional(),
      kind: z.enum(["receipt", "issue", "transfer", "adjustment"]).optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/commerce/inventory/movements", { query })),
  )
  server.tool(
    "record_inventory_movement",
    "Record one receipt, issue, transfer or adjustment only with explicit user intent. For issues against an order, check list_inventory_dispatches with include_order_lines first. Set order_line on each issue line (one-based) when the product occurs more than once. Direct issues share the limit with reservations. Movements cannot be amended or deleted; correct a mistake by recording the opposite movement. A receipt may refer to a received purchase and an issue to a confirmed order. When purchase lines name the item, one receipt cannot exceed the accepted quantity (inventory_purchase_quantity_exceeded). Stock below zero is refused unless the item allows it, and dates covered by a fixed stocktake are closed. Adjustments from a stocktake are created only by fixing it with save_inventory_stocktake. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: inventoryMovementInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/commerce/inventory/movements", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "get_inventory_availability",
    "Read current on-hand, reserved and available quantities by item, location, lot and serial. Expired stock remains on hand but cannot be reserved or shipped.",
    {
      item_id: z.uuid().lowercase().optional(),
      location_id: z.uuid().lowercase().optional(),
      lot_number: z.string().trim().min(1).max(100).optional(),
      serial_number: z.string().trim().min(1).max(100).optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/commerce/inventory/availability", { query })),
  )
  server.tool(
    "list_inventory_dispatches",
    "List stock reservations and shipping instructions. Use list_orders first, then pass order_id with include_order_lines=true for all order lines, reservations, issued quantities including direct issues, and remaining quantities regardless of page and status. Requires order read access. A null remaining quantity means an earlier entry cannot be assigned to a line. Stop and review it. Set history with an ID to read the dispatch history and the issue ID after shipment.",
    {
      id: z.uuid().lowercase().optional(),
      item_id: z.uuid().lowercase().optional(),
      location_id: z.uuid().lowercase().optional(),
      order_id: z.uuid().lowercase().optional(),
      include_order_lines: z.boolean().optional(),
      status: z.enum(["reserved", "instructed", "released", "shipped"]).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/commerce/inventory/dispatches", { query })),
  )
  server.tool(
    "save_inventory_dispatch",
    "Reserve stock (reserved), instruct shipment (instructed), ship once (shipped), or release before shipment (released) only with explicit user intent. Check list_inventory_dispatches with include_order_lines first. Give stock.order_line (one-based) when the same product is on multiple lines. Keep the stock and order unchanged. Use a new movement_id only for shipment. Retry with the same key and body.",
    { idempotency_key: z.uuid().lowercase(), record: inventoryDispatchInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/commerce/inventory/dispatches", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "list_inventory_stocktakes",
    "List stocktakes with the counted quantities. Filter by location_id. Set history with an ID to read every version.",
    {
      id: z.uuid().lowercase().optional(),
      location_id: z.uuid().lowercase().optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/commerce/inventory/stocktakes", { query })),
  )
  server.tool(
    "save_inventory_stocktake",
    "Record or fix a stocktake of one location on one date only with explicit user intent. The first revision must be counting. Status fixed cannot be undone: it names a new adjustment_id, records the difference from the book quantity as an adjustment in the same save, and closes the counted location up to that date. Correct a fixed stocktake with a further fixed version that names another adjustment_id. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: inventoryStocktakeInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/commerce/inventory/stocktakes", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "get_inventory_on_hand",
    "Read the quantity on hand at the end of a date, calculated from the recorded movements. Filter by item_id or location_id.",
    {
      as_of: z.iso.date(),
      item_id: z.uuid().lowercase().optional(),
      location_id: z.uuid().lowercase().optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/commerce/inventory/on-hand", { query })),
  )
  server.tool(
    "get_inventory_valuation",
    "Read the valuation of one item at the end of a date by the method recorded on the item. opening_amount_yen is used only by the total average method. issued is the quantity and cost issued from period_starts_on (or from the beginning) to that date, which you can use for a cost of sales journal entry. The amount is a calculation from recorded unit costs, not a journal entry.",
    {
      item_id: z.uuid().lowercase(),
      as_of: z.iso.date(),
      period_starts_on: z.iso.date().optional(),
      opening_amount_yen: z.number().int().min(0).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/commerce/inventory/valuation", { query })),
  )
}
