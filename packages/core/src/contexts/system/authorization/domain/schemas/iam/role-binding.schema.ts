import { permissionKeySchema } from "@open-base/core/lib/validation/permission-key.schema"
import { z } from "zod"

export const roleBindingIdSchema = z.uuid().brand<"RoleBindingId">()
export type RoleBindingId = z.infer<typeof roleBindingIdSchema>

export const roleBindingResourceSchema = z
  .object({
    type: permissionKeySchema,
    id: z.string().min(1).max(255),
  })
  .strict()
export type RoleBindingResource = Readonly<z.output<typeof roleBindingResourceSchema>>
