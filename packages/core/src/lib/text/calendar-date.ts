export function calendarDate(timestamp: string, zone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: zone,
  }).formatToParts(new Date(timestamp))
  return ["year", "month", "day"].map((type) => parts.find((p) => p.type === type)?.value).join("-")
}
