import { z } from "zod"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"

const evidenceReferenceSchema = z.strictObject({
  context: z.string().min(1).max(100),
  kind: z.string().min(1).max(100),
  id: z.string().min(1).max(512),
  version: z.string().min(1).max(255),
})

const schema = z.object({
  organization_revision: z.number().int().positive(),
  resource_type: z.enum(ResourceRevisionValue.types),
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
  resource_type: ResourceRevisionValue["type"]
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

  constructor(props: Props) {
    const fields = schema.parse(props)

    this.organization_revision = fields.organization_revision
    this.resource_type = fields.resource_type
    this.resource_id = fields.resource_id
    this.revision = fields.revision
    this.command_id = fields.command_id
    this.actor_account_id = fields.actor_account_id
    this.reason = fields.reason
    this.evidence_references = fields.evidence_references
    this.corrects_revision = fields.corrects_revision
    this.state = fields.state
    this.effective_from = fields.effective_from
    this.effective_to = fields.effective_to
    this.recorded_at = fields.recorded_at
    Object.freeze(this)
  }
}
