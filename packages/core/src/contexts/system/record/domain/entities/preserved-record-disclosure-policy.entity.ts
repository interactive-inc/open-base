import {
  preservedRecordDisclosurePolicySchema,
  preservedRecordSearchSchema,
} from "@open-base/core/system/record/lib/preservation/record-preservation-input"
import { z } from "zod"

const requestSchema = z
  .object({
    recordId: z.uuid(),
    accountId: z.string().regex(/^\S{1,255}$/),
    action: z.enum(["read", "export"]),
    purpose: z.string().min(1).max(255),
    at: z.date(),
  })
  .strict()

const disclosure = requestSchema.omit({ accountId: true, at: true })

type Props = z.output<typeof preservedRecordDisclosurePolicySchema>

/** 保全記録の開示を、明示されたAccount・用途・期間に限定する版付き設定。 */
export class PreservedRecordDisclosurePolicyEntity {
  readonly id
  readonly revision
  readonly recordId
  readonly status
  readonly publishedAt
  readonly actorAccountId
  readonly reason
  readonly auditEventId
  readonly grants

  private constructor(props: Props) {
    this.id = props.id
    this.revision = props.revision
    this.recordId = props.recordId
    this.status = props.status
    this.publishedAt = props.publishedAt
    this.actorAccountId = props.actorAccountId
    this.reason = props.reason
    this.auditEventId = props.auditEventId
    this.grants = props.grants
    Object.freeze(this)
  }

  static prepareSearch(input: unknown, accountId: string) {
    const parsed = preservedRecordSearchSchema.safeParse(input)

    if (!parsed.success) {
      return parsed.error
    }

    return Object.freeze({ ...parsed.data, accountId })
  }

  static prepareDisclosure(input: unknown, accountId: string) {
    const parsed = disclosure.safeParse(input)

    if (!parsed.success) {
      return new Error("invalid record disclosure request")
    }

    return Object.freeze({ ...parsed.data, accountId })
  }

  static create(input: unknown): PreservedRecordDisclosurePolicyEntity | Error {
    const parsed = preservedRecordDisclosurePolicySchema.safeParse(input)

    if (!parsed.success) {
      return parsed.error
    }

    return new PreservedRecordDisclosurePolicyEntity(parsed.data)
  }

  permits(input: unknown): boolean {
    const parsed = requestSchema.safeParse(input)

    if (!parsed.success) {
      return false
    }

    const request = parsed.data
    const at = request.at.getTime()

    if (
      this.status !== "active" ||
      this.recordId !== request.recordId ||
      Date.parse(this.publishedAt) > at
    ) {
      return false
    }

    return this.grants.some(
      (grant) =>
        grant.accountId === request.accountId &&
        grant.actions.includes(request.action) &&
        grant.purposes.includes(request.purpose) &&
        Date.parse(grant.validFrom) <= at &&
        (grant.validUntil === null || at < Date.parse(grant.validUntil)),
    )
  }
}
