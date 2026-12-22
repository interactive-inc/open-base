export type EmploymentType = (typeof employmentTypes)[number]

export const employmentTypes = ["FULL_TIME", "PART_TIME"] as const
