export type OrgAssignmentType = (typeof orgAssignmentTypes)[number]

export const orgAssignmentTypes = ["PRIMARY", "CONCURRENT"] as const
