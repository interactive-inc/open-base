import { z } from "zod"
import { companyResourceTypes } from "@open-base/core/company/revision/lib/company-resource-type"

const evidenceReferenceSchema = z.strictObject({
  context: z.string().min(1).max(100),
  kind: z.string().min(1).max(100),
  id: z.string().min(1).max(512),
  version: z.string().min(1).max(255),
})

const schema = z.object({
  organization_revision: z.number().int().positive(),
  resource_type: z.enum(companyResourceTypes),
  resource_id: z.string().min(1),
  revision: z.number().int().positive(),
  command_id: z.string().min(1),
  actor_account_id: z.string().min(1),
  reason: z.string().min(1),
  evidence_references: z.array(evidenceReferenceSchema),
  corrects_revision: z.number().int().positive().nullable(),
  state: z.enum(["active", "void"]),
  effective_from: z.string().date(),
  effective_to: z.string().date().nullable(),
  recorded_at: z.number().int().nonnegative(),
})

type Props = Readonly<{
  organization_revision: number
  resource_type: (typeof companyResourceTypes)[number]
  resource_id: string
  revision: number
  command_id: string
  actor_account_id: string
  reason: string
  evidence_references: z.infer<typeof evidenceReferenceSchema>[]
  corrects_revision: number | null
  state: "active" | "void"
  effective_from: string
  effective_to: string | null
  recorded_at: number
}>

/** 公開資源の確定した変更位置と有効期間。資源の属性や実行許可は含めない。 */
export class CompanyChangeRecordEntity {
  readonly organization_revision
  readonly resource_type
  readonly resource_id
  readonly revision
  readonly command_id
  readonly actor_account_id
  readonly reason
  readonly evidence_references
  readonly corrects_revision
  readonly state
  readonly effective_from
  readonly effective_to
  readonly recorded_at

  private constructor(props: Props) {
    this.organization_revision = props.organization_revision
    this.resource_type = props.resource_type
    this.resource_id = props.resource_id
    this.revision = props.revision
    this.command_id = props.command_id
    this.actor_account_id = props.actor_account_id
    this.reason = props.reason
    this.evidence_references = props.evidence_references
    this.corrects_revision = props.corrects_revision
    this.state = props.state
    this.effective_from = props.effective_from
    this.effective_to = props.effective_to
    this.recorded_at = props.recorded_at
    Object.freeze(this)
  }

  static restore(value: unknown): CompanyChangeRecordEntity | Error {
    const row = z.object({ evidence_references_json: z.string() }).safeParse(value)

    if (!row.success) {
      return row.error
    }

    let evidenceReferences: unknown

    try {
      evidenceReferences = JSON.parse(row.data.evidence_references_json)
    } catch {
      return new Error("invalid Company evidence references")
    }

    const parsed = schema.safeParse({
      ...(value as object),
      evidence_references: evidenceReferences,
    })

    if (!parsed.success) {
      return parsed.error
    }

    return new CompanyChangeRecordEntity(Object.freeze(parsed.data))
  }
}
