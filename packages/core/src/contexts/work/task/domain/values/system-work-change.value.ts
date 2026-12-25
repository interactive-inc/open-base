import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { omitKeys } from "@open-base/core/lib/utils"
import { z } from "zod"

/** 改行の表し方をそろえてから残す本文。同じ内容の要約値を端末の違いで変えない。二度そろえても同じになるよう、重なった CR も一つの改行にする。 */
const content = z
  .string()
  .trim()
  .min(1)
  .max(10000)
  .transform((value) => value.replaceAll(/(?<!\r)\r+\n/g, "\n"))

const digest = z.string().regex(/^[0-9a-f]{64}$/)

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
        assigneeAccountId: AccountIdValue["value"]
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
    | { kind: "request_handover"; toAccountId: AccountIdValue["value"] }
    | { kind: "accept_handover" | "decline_handover"; handoverId: string }
  )
>

const command = z.strictObject({
  id: z.uuid().lowercase(),
  commandId: z.uuid(),
  expectedRevision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  reason: z.string().trim().min(1).max(1000),
})

const createSystemWorkItemSchema = command.extend({
  kind: z.literal("create"),
  expectedRevision: z.literal(0),
  title: z.string().trim().min(1).max(300),
  instructions: content,
  acceptanceCriteria: content,
  assigneeAccountId: z.custom<AccountIdValue["value"]>((value) => AccountIdValue.isValid(value)),
  dueAt: z.iso
    .datetime()
    .transform((value) => new Date(value).toISOString())
    .nullable(),
  previousRevisionId: z.uuid().nullable(),
})

const acceptSystemWorkItemSchema = command.extend({
  kind: z.literal("accept"),
})

const submitSystemWorkResultSchema = command.extend({
  kind: z.literal("submit"),
  result: z.strictObject({
    summary: content,
    evidence: z
      .array(
        z
          .strictObject({
            attachmentId: z.string().min(1).max(64),
            sha256: z.string().regex(/^[0-9a-f]{64}$/),
          })
          .readonly(),
      )
      .refine((items) => new Set(items.map((item) => item.attachmentId)).size === items.length)
      .transform((items) =>
        items.toSorted((left, right) =>
          left.attachmentId < right.attachmentId
            ? -1
            : left.attachmentId > right.attachmentId
              ? 1
              : 0,
        ),
      )
      .readonly(),
  }),
})

const approveSystemWorkResultSchema = command.extend({
  kind: z.literal("approve"),
  resultId: z.uuid(),
  resultDigest: digest,
})

const returnSystemWorkResultSchema = approveSystemWorkResultSchema.extend({
  kind: z.literal("return"),
})

const requestSystemWorkHandoverSchema = command.extend({
  kind: z.literal("request_handover"),
  toAccountId: z.custom<AccountIdValue["value"]>((value) => AccountIdValue.isValid(value)),
})

const acceptSystemWorkHandoverSchema = command.extend({
  kind: z.literal("accept_handover"),
  handoverId: z.uuid(),
})

const declineSystemWorkHandoverSchema = acceptSystemWorkHandoverSchema.extend({
  kind: z.literal("decline_handover"),
})

const cancelSystemWorkItemSchema = command.extend({
  kind: z.literal("cancel"),
})

const schema = z.discriminatedUnion("kind", [
  createSystemWorkItemSchema,
  acceptSystemWorkItemSchema,
  submitSystemWorkResultSchema,
  approveSystemWorkResultSchema,
  returnSystemWorkResultSchema,
  requestSystemWorkHandoverSchema,
  acceptSystemWorkHandoverSchema,
  declineSystemWorkHandoverSchema,
  cancelSystemWorkItemSchema,
])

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
    const parsed = schema.safeParse(input)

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
}
