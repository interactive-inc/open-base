import { appKeySchema } from "@/api/http/app/app-key.schema"
import { z } from "zod"

const common = {
  grantId: z.uuid().lowercase(),
  appId: appKeySchema,
  reason: z.string().trim().min(1).max(1000),
}

const grantOperations = z
  .array(z.enum(["search", "create", "close", "correct", "void", "draft", "definition"]))
  .min(1)
  .max(7)
  .refine((a) => new Set(a).size === a.length)

/** エージェントの資格に、公開中の版の操作を許すか取り消す依頼。 */
export const grantInputSchema = z.discriminatedUnion("action", [
  z.strictObject({
    ...common,
    action: z.literal("grant"),
    version: z.int().positive(),
    collectionId: appKeySchema.optional(),
    principalId: z.uuid().lowercase(),
    credentialId: z.uuid().lowercase(),
    mode: z.enum(["delegated", "autonomous"]),
    operations: grantOperations,
    channel: z.enum(["api", "mcp"]),
    expiresAt: z.int().positive(),
  }),
  z.strictObject({ ...common, action: z.literal("revoke") }),
])
