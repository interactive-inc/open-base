export type EmploymentStatus = "PRE_HIRE" | "ACTIVE" | "ON_LEAVE" | "TERMINATED"

export const persistedEmploymentStatuses = ["ACTIVE", "ON_LEAVE", "TERMINATED"] as const
