import { ConflictError } from "@open-base/core/lib/errors"
import { z } from "zod"
import { departmentRules } from "@open-base/core/external/organization/lib/department-rules"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const name = z.string().trim().min(1).max(200)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

const schema = z
  .strictObject({
    id,
    expected_revision: revision,
    organization_id: id,
    periods: z
      .array(
        z.strictObject({
          starts_on: date,
          ends_on: date.nullable(),
          name,
          parent_id: id.nullable(),
        }),
      )
      .min(1)
      .max(100),
    ending: z
      .discriminatedUnion("type", [
        z.strictObject({ type: z.literal("closed") }),
        z.strictObject({ type: z.literal("merged"), into_id: id }),
      ])
      .nullable(),
    reason,
  })
  .refine(departmentRules.isWellFormedDepartment, "invalid department periods")

type Version = Readonly<{
  id: string
  expected_revision: number
  organization_id: string
  periods: {
    starts_on: string
    ends_on: string | null
    name: string
    parent_id: string | null
  }[]
  ending: { type: "closed" } | { type: "merged"; into_id: string } | null
  reason?: string | undefined
}>

type Props = Readonly<{
  id: string
  baseRevision: number
  organizationId: string
  periods: {
    starts_on: string
    ends_on: string | null
    name: string
    parent_id: string | null
  }[]
  ending: { type: "closed" } | { type: "merged"; into_id: string } | null
  reason: string | undefined
}>

/**
 * 社外の組織の部署の版。組織は最初の版から変えない。期間の並びの形は命令の検査が、組織の中の木としての整合は
 * `CheckDepartmentTreeService` が確かめる。
 */
export class DepartmentEntity {
  readonly id
  readonly baseRevision
  readonly organizationId
  readonly periods
  readonly ending
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.organizationId = props.organizationId
    this.periods = props.periods
    this.ending = props.ending
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(previous: Version | null, input: Version): DepartmentEntity | ConflictError {
    const next = Object.freeze(schema.parse(input))

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("department_revision_conflict")
    }

    if (
      previous &&
      (previous.id !== next.id || previous.organization_id !== next.organization_id)
    ) {
      return new ConflictError("department_organization_fixed")
    }

    return new DepartmentEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      organizationId: next.organization_id,
      periods: next.periods,
      ending: next.ending,
      reason: next.reason,
    })
  }
}
