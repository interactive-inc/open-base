import { z } from "zod"

export type DelegationId = z.infer<typeof delegationIdSchema>

export const delegationIdSchema = z.uuid().brand<"DelegationId">()
