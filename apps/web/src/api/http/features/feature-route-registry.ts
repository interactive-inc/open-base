export const optInAppRoutePrefixes: Readonly<Record<string, ReadonlyArray<string>>> = {
  recognition: ["/talent/recognition"],
  assets: ["/asset/equipment", "/asset/bookings"],
  attendance: ["/attendance/shifts", "/attendance/schedules", "/attendance/leave"],
  knowledge: ["/knowledge/documents"],
  development: ["/talent/development", "/talent/meetings", "/talent/surveys", "/talent/responses"],
  apps: ["/app/collections"],
  "work-execution": ["/work/routines"],
  "client-project": ["/work/projects"],
  sales: [
    "/commerce/opportunities",
    "/commerce/activities",
    "/commerce/orders",
    "/commerce/quotations",
  ],
  customer: ["/party/counterparties", "/party/contacts"],
  offering: ["/catalog/offerings"],
}
export const defaultAppRoutePrefixes: Readonly<Record<string, ReadonlyArray<string>>> = {
  "performance-review": ["/talent/reviews"],
}
