import { z } from "zod"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const employee = z.string().regex(/^\S{1,128}$/)

/**
 * 従業員への割当の一つの版。版0から割り当て、版1から回収する。回収した割当は変えない。
 */
const assignmentFieldsSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.union([z.literal(0), z.literal(1)]),
  license_id: z.uuid().lowercase(),
  employee_id: employee,
  assigned_on: date,
  revoked_on: date.nullable(),
  revocation_reference: z.string().trim().min(1).max(300).optional(),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(1000).optional(),
})

/** 回収した日は割り当てた日より前にできない。 */
const isOrderedAssignment = (value: { assigned_on: string; revoked_on: string | null }) =>
  value.revoked_on === null || value.assigned_on <= value.revoked_on

export const licenseAssignmentInputSchema = assignmentFieldsSchema
  .refine((value) => !value.revocation_reference || value.revoked_on !== null)
  .refine(isOrderedAssignment, "revoked before assigned")
