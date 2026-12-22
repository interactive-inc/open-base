export const BOOKING_PERMISSION_KEYS = ["booking:read", "booking:write"] as const
export const BOOKING_PERMISSION_ENTRIES = BOOKING_PERMISSION_KEYS.map((key) => ({
  key,
  category: "booking",
  featureKey: "booking",
  description: key === "booking:read" ? "施設予約台帳を参照する" : "施設予約台帳を管理する",
}))
