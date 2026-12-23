import { z } from "zod"
import { sameJson } from "@open-base/core/lib/utils"

type Props = Readonly<{
  id: string
  expected_revision: number
  organization_id: string
  department_id: string | null
  body: string
  status: "active" | "retracted"
  reason?: string | undefined
}>

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)

/** 理由。省ける。書いたときは版に残す。 */
const reason = z.string().trim().min(1).max(3000).optional()

const schema = z.strictObject({
  id,
  expected_revision: revision,
  organization_id: id,
  department_id: id.nullable(),
  body: z.string().trim().min(1).max(10000),
  status: z.enum(["active", "retracted"]),
  reason,
})

/** 組織か部署へのメモに足す一つの版。 */
export class OrganizationNoteChangeValue {
  readonly id
  readonly expected_revision
  readonly organization_id
  readonly department_id
  readonly body
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.organization_id = value.organization_id
    this.department_id = value.department_id
    this.body = value.body
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: OrganizationNoteChangeValue) {
    return sameJson(this, other)
  }
}
