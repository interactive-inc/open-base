import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const key = crypto.randomUUID()
const calendar = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  year: 2027,
  closed_weekdays: [0, 6],
  days: [
    { date: "2027-01-01", kind: "closed", name: "New year holiday" },
    { date: "2027-03-27", kind: "open", name: "Year-end stock check" },
  ],
  reason: "Agreed for the year",
}

export const companyCalendarCases: ToolCase[] = [
  {
    tool: "company_calendar_records",
    args: { id: calendar.id, history: true, offset: 0, limit: 10 },
    method: "GET",
    path: "/company/calendars",
    query: { id: calendar.id, history: "true", offset: "0", limit: "10" },
  },
  {
    tool: "company_calendar_business_days",
    args: { from: "2027-01-01", to: "2027-01-31" },
    method: "GET",
    path: "/company/calendars/business-days",
    query: { from: "2027-01-01", to: "2027-01-31" },
  },
  {
    tool: "company_calendar_save",
    args: { idempotency_key: key, record: calendar },
    method: "POST",
    path: "/company/calendars",
    body: calendar,
    headers: { "idempotency-key": key },
  },
  {
    tool: "company_calendar_delete",
    args: { id: calendar.id, expected_revision: 1 },
    method: "DELETE",
    path: `/company/calendars/${calendar.id}`,
    query: { expected_revision: "1" },
  },
]
