import { hasTwelveDigits } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<{
  slug: string
  expected_revision: number
  name: string
  description: string
  tags: string[]
  agent_id: string | null
  monitor?: Readonly<{ host_id: string; interval_seconds: number; config_revision: string | null }>
  owner_employee_id: string
  external_app_id: string | null
  document_reference: string | null
  execution_note: string
  status: "active" | "retired"
  reason: string
}>

const slug = z
  .string()
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)

const label = z.string().trim().min(1).max(100)

const schema = z
  .strictObject({
    slug,
    expected_revision: z.number().int().min(0).max(2147483646),
    name: label,
    description: z.string().trim().max(500),
    tags: z.array(label).max(20),
    agent_id: z.uuid().nullable(),
    monitor: z
      .strictObject({
        host_id: z.uuid().lowercase(),
        interval_seconds: z.number().int().min(1).max(3600),
        config_revision: z.uuid().lowercase().nullable(),
      })
      .optional(),
    owner_employee_id: z.string().regex(/^\S{1,128}$/),
    external_app_id: label.nullable(),
    document_reference: z.string().trim().min(1).max(500).nullable(),
    execution_note: z.string().trim().max(500),
    status: z.enum(["active", "retired"]),
    reason: z.string().trim().min(1).max(500),
  })
  .refine((value) => value.expected_revision !== 0 || value.status === "active")
  .refine((value) => value.monitor === undefined || value.agent_id !== null)
  .refine((value) => value.external_app_id === null || value.agent_id !== null)

/** 繰り返す業務の定義の一つの版。機械が行う業務では、担当するエージェントを決める。 */
export class RoutineDefinitionValue {
  readonly slug
  readonly expected_revision
  readonly name
  readonly description
  readonly tags
  readonly agent_id
  readonly monitor
  readonly owner_employee_id
  readonly external_app_id
  readonly document_reference
  readonly execution_note
  readonly status
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.slug = value.slug
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.description = value.description
    this.tags = value.tags
    this.agent_id = value.agent_id
    this.monitor = value.monitor && Object.freeze(value.monitor)
    this.owner_employee_id = value.owner_employee_id
    this.external_app_id = value.external_app_id
    this.document_reference = value.document_reference
    this.execution_note = value.execution_note
    this.status = value.status
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 保存する自由記述を検査する。過去の版は読み出して訂正・消去できるよう、復元時には適用しない。 */
  static acceptsText(this: void, props: Props) {
    return !hasTwelveDigits(
      props.slug,
      props.name,
      props.description,
      ...props.tags,
      props.external_app_id,
      props.document_reference,
      props.execution_note,
      props.reason,
    )
  }
}
