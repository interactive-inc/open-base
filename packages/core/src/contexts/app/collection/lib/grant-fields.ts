import { z } from "zod"
import { collectionRules } from "@open-base/core/app/collection/lib/collection-fields"

export type GrantCommand = z.infer<typeof grantCommand>

const common = {
  grantId: z.uuid(),
  appId: collectionRules.appKey,
  reason: z.string().trim().min(1).max(1000),
}

const grantOperations = z
  .array(z.enum(["search", "create", "close", "correct", "void", "draft", "definition"]))
  .min(1)
  .max(7)
  .refine((a) => new Set(a).size === a.length)

const grantCommand = z.discriminatedUnion("action", [
  z.strictObject({
    ...common,
    action: z.literal("grant"),
    version: z.int().positive(),
    collectionId: collectionRules.appKey.optional(),
    principalId: z.uuid(),
    credentialId: z.uuid(),
    mode: z.enum(["delegated", "autonomous"]),
    operations: grantOperations,
    channel: z.enum(["api", "mcp"]),
    expiresAt: z.int().positive(),
  }),
  z.strictObject({ ...common, action: z.literal("revoke") }),
])

function requiredPermissions(action: string) {
  if (action === "draft") {
    return ["collection:design"]
  }
  if (action === "definition") {
    return ["collection:read", "collection:design"]
  }
  if (action === "search") {
    return ["collection:read"]
  }
  return ["collection:write"]
}

export const grantFields = Object.freeze({ grantOperations, grantCommand, requiredPermissions })
