import { z } from "zod"

const digest = z.string().regex(/^[0-9a-f]{64}$/)

const instant = z.iso.datetime().transform((value) => new Date(value).toISOString())

const reason = z.string().trim().min(1).max(1000)

const content = z
  .string()
  .trim()
  .min(1)
  .max(10000)
  .transform((value) => value.replaceAll("\r\n", "\n"))

const zAccountId = z.uuid().lowercase().brand<"AccountId">()

const actor = z.strictObject({
  accountId: zAccountId,
  principalId: z.string().min(1).max(255),
  kind: z.enum(["human", "agent"]),
})

const human = actor.extend({ kind: z.literal("human") })

const evidence = z
  .array(z.strictObject({ attachmentId: z.string().min(1).max(64), sha256: digest }).readonly())
  .max(20)
  .refine((items) => new Set(items.map((item) => item.attachmentId)).size === items.length)
  .transform((items) =>
    items.toSorted((left, right) =>
      left.attachmentId < right.attachmentId ? -1 : left.attachmentId > right.attachmentId ? 1 : 0,
    ),
  )
  .readonly()

/** 応答で返す作業の一つの版。返す項目の順番もこの宣言に従い、宣言の無い項目があれば返さずに失敗する。 */
export const workItemSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    revision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    commandId: z.uuid().lowercase(),
    requestDigest: digest,
    action: z.enum([
      "create",
      "accept",
      "submit",
      "approve",
      "return",
      "request_handover",
      "accept_handover",
      "decline_handover",
      "cancel",
    ]),
    title: z.string().trim().min(1).max(300),
    instructions: content,
    acceptanceCriteria: content,
    dueAt: instant.nullable(),
    previousRevisionId: z.uuid().lowercase().nullable(),
    createdBy: human.readonly(),
    createdAt: instant,
    assignee: actor.readonly(),
    accountable: human.readonly(),
    state: z.enum(["offered", "active", "review_pending", "completed", "cancelled"]),
    result: z
      .strictObject({
        summary: content,
        evidence,
        id: z.uuid().lowercase(),
        digest,
        submittedAt: instant,
        submittedBy: actor.readonly(),
      })
      .readonly()
      .nullable(),
    handover: z
      .strictObject({
        id: z.uuid().lowercase(),
        to: human.readonly(),
        requestedBy: human.readonly(),
        requestedAt: instant,
        reason,
      })
      .readonly()
      .nullable(),
    actor: actor.readonly(),
    authentication: z
      .strictObject({
        tokenVersion: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
        credentialId: z.string().min(1).max(255).nullable(),
        stepUpGrantId: z.string().min(1).max(255).nullable(),
      })
      .readonly(),
    recovery: z.boolean(),
    reason,
    recordedAt: instant,
    auditEventId: z.uuid().lowercase(),
  })
  .readonly()
