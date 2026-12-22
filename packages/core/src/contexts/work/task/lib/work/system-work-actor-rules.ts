import { z } from "zod"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"

export type SystemWorkActor = z.output<typeof schema>

export type SystemWorkHuman = z.output<typeof systemWorkHumanSchema>

export type SystemWorkAuthentication = z.output<typeof systemWorkAuthenticationSchema>

const actor = z.strictObject({
  accountId: zAccountId,
  principalId: z.string().min(1).max(255),
  kind: z.enum(["human", "agent"]),
})

const schema = actor.readonly()

const systemWorkHumanSchema = actor.extend({ kind: z.literal("human") }).readonly()

const systemWorkAuthenticationSchema = z
  .strictObject({
    tokenVersion: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    credentialId: z.string().min(1).max(255).nullable(),
    stepUpGrantId: z.string().min(1).max(255).nullable(),
  })
  .readonly()
export const systemWorkActorRules = Object.freeze({
  schema,
  systemWorkHumanSchema,
  systemWorkAuthenticationSchema,
})
