export const optInAppRoutePrefixes: Readonly<Record<string, ReadonlyArray<string>>> = {
  recognition: ["/people/recognition"],
  assets: ["/assets/inventory", "/assets/bookings"],
  attendance: ["/attendance/shifts", "/attendance/schedules", "/attendance/leave"],
  knowledge: ["/knowledge/library"],
  development: ["/people/development", "/people/meetings", "/people/surveys", "/people/responses"],
  apps: ["/apps/collections"],
  "work-execution": ["/operations/work"],
  "client-project": ["/operations/projects"],
  sales: ["/sales/opportunities", "/sales/activities", "/sales/orders", "/sales/quotations"],
  customer: ["/directory/customers", "/directory/contacts"],
  offering: ["/catalog/offerings"],
}
export const defaultAppRoutePrefixes: Readonly<Record<string, ReadonlyArray<string>>> = {
  "performance-review": ["/people/reviews"],
}
