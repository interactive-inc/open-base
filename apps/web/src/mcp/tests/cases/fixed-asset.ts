import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const id = crypto.randomUUID()
const asset = {
  id,
  expected_revision: 0,
  name: "Server rack",
  category: "Equipment",
  acquired_on: "2027-04-10",
  service_started_on: "2027-04-15",
  acquisition_cost_yen: 1000000,
  method: "straight_line",
  useful_life_years: 5,
  property_tax_class: "tools_furniture",
  organization_unit_id: null,
  location: { municipality: "Example City", detail: null },
  opening: null,
  correction: null,
  disposal: null,
  change: { type: "registered", application_number: null },
  reason: "Register",
}
const run = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  fiscal_year: { starts_on: "2027-04-01", ends_on: "2028-03-31" },
  through_month: "2027-09",
  reason: "Monthly depreciation",
}
const key = crypto.randomUUID()

export const fixedAssetCases: ToolCase[] = [
  {
    tool: "list_fixed_assets",
    args: { status: "in_service", municipality: "Example City" },
    method: "GET",
    path: "/accounting/fixed-assets",
    query: { status: "in_service", municipality: "Example City" },
  },
  {
    tool: "save_fixed_asset",
    args: { idempotency_key: key, record: asset },
    method: "POST",
    path: "/accounting/fixed-assets",
    body: asset,
    headers: { "idempotency-key": key },
  },
  {
    tool: "get_depreciation_schedule",
    args: { asset_id: id, starts_on: "2027-04-01", ends_on: "2028-03-31", years: 3 },
    method: "GET",
    path: `/accounting/fixed-assets/${id}/schedule`,
    query: { starts_on: "2027-04-01", ends_on: "2028-03-31", years: "3" },
  },
  {
    tool: "list_depreciation_runs",
    args: { through_month: "2027-09" },
    method: "GET",
    path: "/accounting/fixed-assets/runs",
    query: { through_month: "2027-09" },
  },
  {
    tool: "record_depreciation_run",
    args: { idempotency_key: key, record: run },
    method: "POST",
    path: "/accounting/fixed-assets/runs",
    body: run,
    headers: { "idempotency-key": key },
  },
  {
    tool: "get_fixed_asset_property_tax",
    args: { year: 2028 },
    method: "GET",
    path: "/accounting/fixed-assets/property-tax",
    query: { year: "2028" },
  },
]
