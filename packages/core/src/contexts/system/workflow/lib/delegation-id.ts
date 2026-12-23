import { z } from "zod"

export type DelegationId = z.infer<typeof delegationIdSchema>

const delegationIdSchema = z.uuid().brand<"DelegationId">()
