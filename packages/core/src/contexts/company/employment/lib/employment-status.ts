export type EmploymentStatus = (typeof employmentStatuses)[number]

export type PersistedEmploymentStatus = (typeof persistedEmploymentStatuses)[number]

export const employmentStatuses = ["PRE_HIRE", "ACTIVE", "ON_LEAVE", "TERMINATED"] as const

export const persistedEmploymentStatuses = ["ACTIVE", "ON_LEAVE", "TERMINATED"] as const
