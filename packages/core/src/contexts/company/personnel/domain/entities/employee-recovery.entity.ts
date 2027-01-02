import { sameJson } from "@open-base/core/lib/utils"
import { ConflictError } from "@open-base/core/lib/errors"
import { z } from "zod"

type Step = Readonly<{
  status: "pending" | "done" | "not_applicable"
  completed_on: string | null
  reference: string | null
}>
type Props = Readonly<{
  companyRevision: number | null
  id: string
  expected_revision: number
  target: Readonly<{ employment_id: string; employment_revision: number; ends_on: string }>
  owner_employee_id: string
  checks: Readonly<{ external_access: Step; property: Step; handover: Step; other: Step }>
  reason: string
}>
const step = z
  .strictObject({
    status: z.enum(["pending", "done", "not_applicable"]),
    completed_on: z.iso.date().nullable(),
    reference: z.string().trim().min(1).max(300).nullable(),
  })
  .refine((v) =>
    v.status === "pending"
      ? v.completed_on === null
      : v.completed_on !== null && v.reference !== null,
  )
const schema = z.strictObject({
  id: z.string().regex(/^\S{1,128}$/),
  expected_revision: z.number().int().nonnegative(),
  target: z.strictObject({
    employment_id: z.string().min(1),
    employment_revision: z.number().int().positive(),
    ends_on: z.iso.date(),
  }),
  owner_employee_id: z.string().regex(/^\S{1,128}$/),
  checks: z.strictObject({ external_access: step, property: step, handover: step, other: step }),
  reason: z.string().trim().min(1).max(500),
})

export class EmployeeRecoveryEntity {
  readonly version
  readonly companyRevision
  constructor(props: Props) {
    this.companyRevision = props.companyRevision

    this.version = Object.freeze(
      schema.parse({
        id: props.id,
        expected_revision: props.expected_revision,
        target: props.target,
        owner_employee_id: props.owner_employee_id,
        checks: props.checks,
        reason: props.reason,
      }),
    )

    Object.freeze(this)
  }
  matches(snapshot: string) {
    return sameJson(this.version, JSON.parse(snapshot))
  }
  refusal(
    target: {
      employment_id: string
      employment_revision: number
      starts_on: string
      ends_on: string
    } | null,
    today: string,
  ) {
    if (
      !target ||
      this.version.target.employment_id !== target.employment_id ||
      this.version.target.employment_revision !== target.employment_revision ||
      this.version.target.ends_on !== target.ends_on
    ) {
      return new ConflictError("employee_recovery_target_changed")
    }

    if (
      Object.values(this.version.checks).some(
        (check) =>
          check.completed_on !== null &&
          (check.completed_on < target.starts_on || check.completed_on > today),
      )
    ) {
      return new ConflictError("employee_recovery_date_invalid")
    }

    return null
  }
}
