import { omitKeys } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<
  | {
      kind: "project"
      name: string
      customer_id: string
      offering_id: string | null
      owner_employee_id: string
      description: string
      status: "active" | "cancelled" | "planned" | "completed"
      starts_on: string | null
      due_on: string | null
      planned_minutes: number | null
      remaining_minutes: number | null
      id: string
      expected_revision: number
      allocation?: { order_id: string; line_number: number; quantity: number } | undefined
      objective?: { id: string; revision: number } | undefined
      reason?: string | undefined
    }
  | {
      kind: "effort"
      project_id: string
      worked_on: string
      minutes: number
      status: "recorded" | "void"
      id: string
      expected_revision: number
      reason?: string | undefined
    }
>

export type ClientProjectChange = Props

export class ClientProjectChangeValue {
  readonly id
  readonly expected_revision
  readonly reason
  readonly action
  private constructor(props: Props) {
    this.id = props.id
    this.expected_revision = props.expected_revision
    this.reason = props.reason
    this.action = Object.freeze(omitKeys(props, ["id", "expected_revision", "reason"]))
    Object.freeze(this)
  }
  static parse(input: unknown) {
    return new ClientProjectChangeValue(ClientProjectChangeValue.schema.parse(input))
  }
  follows(
    previous: Readonly<{ id: string; kind: "project" | "effort"; baseRevision: number }> | null,
  ) {
    if (!previous) {
      return this.expected_revision === 0
    }

    return (
      previous.id === this.id &&
      previous.kind === this.action.kind &&
      previous.baseRevision + 1 === this.expected_revision
    )
  }

  private static readonly id = z.uuid()

  private static readonly name = z.string().trim().min(1).max(200)

  private static readonly minutes = z.number().int().min(0).max(60000000)

  static readonly recordKinds = ["project", "effort"] as const

  private static readonly common = {
    id: ClientProjectChangeValue.id,
    expected_revision: z.number().int().min(0).max(2147483646),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(3000).optional(),
  }

  static readonly schema = z.discriminatedUnion("kind", [
    z
      .strictObject({
        ...ClientProjectChangeValue.common,
        kind: z.literal("project"),
        name: ClientProjectChangeValue.name,
        customer_id: ClientProjectChangeValue.id,
        allocation: z
          .strictObject({
            order_id: ClientProjectChangeValue.id,
            line_number: z.number().int().min(1).max(50),
            quantity: z.number().int().min(1).max(1000000),
          })
          .optional(),
        offering_id: ClientProjectChangeValue.id.nullable().default(null),
        /** 案件が貢献する上位の目標の版。目標の業務の公開操作で、閲覧できる有効な目標かを保存と同じバッチで確かめる。 */
        objective: z
          .strictObject({
            id: ClientProjectChangeValue.id,
            revision: z.number().int().min(1).max(2147483647),
          })
          .optional(),
        owner_employee_id: ClientProjectChangeValue.id,
        description: z.string().trim().max(3000),
        status: z.enum(["planned", "active", "completed", "cancelled"]),
        starts_on: z.iso.date().nullable(),
        due_on: z.iso.date().nullable(),
        planned_minutes: ClientProjectChangeValue.minutes.nullable(),
        remaining_minutes: ClientProjectChangeValue.minutes.nullable(),
      })
      .refine(
        (item) => item.starts_on === null || item.due_on === null || item.starts_on <= item.due_on,
      ),
    z.strictObject({
      ...ClientProjectChangeValue.common,
      kind: z.literal("effort"),
      project_id: ClientProjectChangeValue.id,
      worked_on: z.iso.date(),
      minutes: z.number().int().min(1).max(1440),
      status: z.enum(["recorded", "void"]),
    }),
  ])
}
