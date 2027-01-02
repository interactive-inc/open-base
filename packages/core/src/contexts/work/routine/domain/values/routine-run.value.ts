import { hasTwelveDigits } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<{
  id: string
  slug: string
  definition_revision: number
  started_at: string
  finished_at: string
  outcome: "succeeded" | "failed" | "needs_review"
  summary: string
  references: { kind: string; id: string }[]
  corrects_id: string | null
  trigger: "manual" | "scheduled" | "other" | null
  ai_assisted: boolean
  tool_label: string | null
}>

const slug = z
  .string()
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)

const label = z.string().trim().min(1).max(100)

const schema = z
  .strictObject({
    id: z.uuid().lowercase(),
    slug,
    definition_revision: z.number().int().positive(),
    started_at: z.iso.datetime({ precision: 3 }),
    finished_at: z.iso.datetime({ precision: 3 }),
    outcome: z.enum(["succeeded", "failed", "needs_review"]),
    summary: z.string().trim().max(1000),
    references: z.array(z.strictObject({ kind: slug, id: label })).max(20),
    corrects_id: z.uuid().nullable(),
    trigger: z.enum(["manual", "scheduled", "other"]).nullable(),
    ai_assisted: z.boolean(),
    tool_label: label.nullable(),
  })
  .refine((value) => value.started_at <= value.finished_at && value.corrects_id !== value.id)
  .refine((value) => value.tool_label === null || value.ai_assisted)

/** 業務の実行を一度報告した内容。前の実行を訂正するときは、その実行を指す。 */
export class RoutineRunValue {
  readonly id
  readonly slug
  readonly definition_revision
  readonly started_at
  readonly finished_at
  readonly outcome
  readonly summary
  readonly references
  readonly corrects_id
  readonly trigger
  readonly ai_assisted
  readonly tool_label

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.slug = value.slug
    this.definition_revision = value.definition_revision
    this.started_at = value.started_at
    this.finished_at = value.finished_at
    this.outcome = value.outcome
    this.summary = value.summary
    this.references = value.references
    this.corrects_id = value.corrects_id
    this.trigger = value.trigger
    this.ai_assisted = value.ai_assisted
    this.tool_label = value.tool_label
    Object.freeze(this)
  }

  /** 保存する自由記述を検査する。過去の版は読み出して訂正・消去できるよう、復元時には適用しない。 */
  static acceptsText(this: void, props: Props) {
    return !hasTwelveDigits(
      props.slug,
      props.summary,
      props.tool_label,
      ...props.references.flatMap((ref) => [
        ref.kind,
        z.uuid().safeParse(ref.id).success ? null : ref.id,
      ]),
    )
  }
}
