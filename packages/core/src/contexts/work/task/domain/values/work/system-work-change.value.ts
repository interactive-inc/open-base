import { omitKeys } from "@open-base/core/lib/utils"
import { z } from "zod"
import {
  type AccountId,
  zAccountId,
} from "@open-base/core/system/identity/lib/authentication/account-id"
import { systemWorkFieldsRules } from "@open-base/core/work/task/lib/work/system-work-fields-rules"
import { systemWorkResultRules } from "@open-base/core/work/task/lib/work/system-work-result-rules"

type Props = Readonly<
  {
    id: string
    commandId: string
    reason: string
    expectedRevision: number
  } & (
    | {
        kind: "create"
        expectedRevision: 0
        title: string
        instructions: string
        acceptanceCriteria: string
        assigneeAccountId: AccountId
        dueAt: string | null
        previousRevisionId: string | null
      }
    | { kind: "accept" | "cancel" }
    | {
        kind: "submit"
        result: {
          summary: string
          evidence: readonly Readonly<{ attachmentId: string; sha256: string }>[]
        }
      }
    | { kind: "approve" | "return"; resultId: string; resultDigest: string }
    | { kind: "request_handover"; toAccountId: AccountId }
    | { kind: "accept_handover" | "decline_handover"; handoverId: string }
  )
>
export type SystemWorkChange = Props

export class SystemWorkChangeValue {
  readonly id
  readonly expectedRevision
  readonly commandId
  readonly reason
  readonly action
  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.commandId = props.commandId
    this.reason = props.reason
    this.action = Object.freeze(omitKeys(props, ["id", "expectedRevision", "commandId", "reason"]))
    Object.freeze(this)
  }
  static parse(input: unknown) {
    const parsed = SystemWorkChangeValue.schema.safeParse(input)

    if (!parsed.success) {
      return null
    }

    return new SystemWorkChangeValue(parsed.data)
  }
  matchesRevision(previous: Readonly<{ id: string; revision: number }>) {
    return this.id === previous.id && this.expectedRevision === previous.revision
  }
  toRecord() {
    return {
      id: this.id,
      expectedRevision: this.expectedRevision,
      commandId: this.commandId,
      reason: this.reason,
      ...this.action,
    }
  }

  private static readonly command = z.strictObject({
    id: z.uuid().lowercase(),
    commandId: z.uuid(),
    expectedRevision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    reason: systemWorkFieldsRules.reason,
  })

  static readonly createSystemWorkItemSchema = SystemWorkChangeValue.command.extend({
    kind: z.literal("create"),
    expectedRevision: z.literal(0),
    title: z.string().trim().min(1).max(300),
    instructions: systemWorkFieldsRules.content,
    acceptanceCriteria: systemWorkFieldsRules.content,
    assigneeAccountId: zAccountId,
    dueAt: systemWorkFieldsRules.instant.nullable(),
    previousRevisionId: z.uuid().nullable(),
  })

  static readonly acceptSystemWorkItemSchema = SystemWorkChangeValue.command.extend({
    kind: z.literal("accept"),
  })

  static readonly submitSystemWorkResultSchema = SystemWorkChangeValue.command.extend({
    kind: z.literal("submit"),
    result: systemWorkResultRules.systemWorkResultContentSchema,
  })

  static readonly approveSystemWorkResultSchema = SystemWorkChangeValue.command.extend({
    kind: z.literal("approve"),
    resultId: z.uuid(),
    resultDigest: systemWorkFieldsRules.digest,
  })

  static readonly returnSystemWorkResultSchema =
    SystemWorkChangeValue.approveSystemWorkResultSchema.extend({
      kind: z.literal("return"),
    })

  static readonly requestSystemWorkHandoverSchema = SystemWorkChangeValue.command.extend({
    kind: z.literal("request_handover"),
    toAccountId: zAccountId,
  })

  static readonly acceptSystemWorkHandoverSchema = SystemWorkChangeValue.command.extend({
    kind: z.literal("accept_handover"),
    handoverId: z.uuid(),
  })

  static readonly declineSystemWorkHandoverSchema =
    SystemWorkChangeValue.acceptSystemWorkHandoverSchema.extend({
      kind: z.literal("decline_handover"),
    })

  static readonly cancelSystemWorkItemSchema = SystemWorkChangeValue.command.extend({
    kind: z.literal("cancel"),
  })

  static readonly schema = z.discriminatedUnion("kind", [
    SystemWorkChangeValue.createSystemWorkItemSchema,
    SystemWorkChangeValue.acceptSystemWorkItemSchema,
    SystemWorkChangeValue.submitSystemWorkResultSchema,
    SystemWorkChangeValue.approveSystemWorkResultSchema,
    SystemWorkChangeValue.returnSystemWorkResultSchema,
    SystemWorkChangeValue.requestSystemWorkHandoverSchema,
    SystemWorkChangeValue.acceptSystemWorkHandoverSchema,
    SystemWorkChangeValue.declineSystemWorkHandoverSchema,
    SystemWorkChangeValue.cancelSystemWorkItemSchema,
  ])
}
