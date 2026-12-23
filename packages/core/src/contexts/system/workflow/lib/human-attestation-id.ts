import { z } from "zod"

export type HumanAttestationId = z.infer<typeof humanAttestationIdSchema>

export const humanAttestationIdSchema = z.uuid().brand<"HumanAttestationId">()
