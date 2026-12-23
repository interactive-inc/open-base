import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const id = crypto.randomUUID()
const key = crypto.randomUUID()
const locationId = crypto.randomUUID()
const item = {
  id,
  expected_revision: 0,
  offering: { id: crypto.randomUUID(), revision: 1 },
  name: "Example part",
  code: null,
  unit: "piece",
  negative_on_hand: "reject",
  valuation_method: "moving_average",
  status: "active",
  effective_on: "2027-04-01",
}
const location = {
  id: locationId,
  expected_revision: 0,
  name: "Example warehouse",
  code: null,
  status: "active",
  effective_on: "2027-04-01",
}
const movement = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  effective_on: "2027-04-02",
  reason: "Received",
  evidence: [],
  kind: "receipt",
  location_id: locationId,
  purchase_id: null,
  lines: [{ item_id: id, quantity: 5, unit: "piece", unit_cost_yen: 100 }],
}
const stocktake = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  location_id: locationId,
  counted_on: "2027-04-30",
  status: "counting",
  lines: [{ item_id: id, counted_quantity: 5, unit: "piece" }],
  adjustment_id: null,
  reason: "Month end",
}

export const inventoryCases: ToolCase[] = [
  {
    tool: "inventory_item_records",
    args: { offering_id: item.offering.id },
    method: "GET",
    path: "/commerce/inventory/items",
    query: { offering_id: item.offering.id },
  },
  {
    tool: "inventory_item_save",
    args: { idempotency_key: key, record: item },
    method: "POST",
    path: "/commerce/inventory/items",
    body: item,
    headers: { "idempotency-key": key },
  },
  {
    tool: "inventory_item_delete",
    args: { id, expected_revision: 2 },
    method: "DELETE",
    path: `/commerce/inventory/items/${id}`,
    query: { expected_revision: "2" },
  },
  {
    tool: "inventory_location_records",
    args: { id: locationId, history: true },
    method: "GET",
    path: "/commerce/inventory/locations",
    query: { id: locationId, history: "true" },
  },
  {
    tool: "inventory_location_save",
    args: { idempotency_key: key, record: location },
    method: "POST",
    path: "/commerce/inventory/locations",
    body: location,
    headers: { "idempotency-key": key },
  },
  {
    tool: "inventory_location_delete",
    args: { id, expected_revision: 2 },
    method: "DELETE",
    path: `/commerce/inventory/locations/${id}`,
    query: { expected_revision: "2" },
  },
  {
    tool: "inventory_movement_records",
    args: { item_id: id, kind: "receipt" },
    method: "GET",
    path: "/commerce/inventory/movements",
    query: { item_id: id, kind: "receipt" },
  },
  {
    tool: "inventory_movement_record",
    args: { idempotency_key: key, record: movement },
    method: "POST",
    path: "/commerce/inventory/movements",
    body: movement,
    headers: { "idempotency-key": key },
  },
  {
    tool: "inventory_stocktake_records",
    args: { location_id: locationId },
    method: "GET",
    path: "/commerce/inventory/stocktakes",
    query: { location_id: locationId },
  },
  {
    tool: "inventory_stocktake_save",
    args: { idempotency_key: key, record: stocktake },
    method: "POST",
    path: "/commerce/inventory/stocktakes",
    body: stocktake,
    headers: { "idempotency-key": key },
  },
  {
    tool: "inventory_on_hand",
    args: { as_of: "2027-04-30", item_id: id },
    method: "GET",
    path: "/commerce/inventory/on-hand",
    query: { as_of: "2027-04-30", item_id: id },
  },
  {
    tool: "inventory_valuation",
    args: { item_id: id, as_of: "2027-04-30", opening_amount_yen: 0 },
    method: "GET",
    path: "/commerce/inventory/valuation",
    query: { item_id: id, as_of: "2027-04-30", opening_amount_yen: "0" },
  },
]
