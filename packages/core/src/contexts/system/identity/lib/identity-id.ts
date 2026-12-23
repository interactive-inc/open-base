import { z } from "zod"

export type IdentityId = z.infer<typeof zIdentityId>

/** Adapterが十分なentropyで生成する、正規化しないopaque Identity ID。 */
export const zIdentityId = z.uuid().brand<"IdentityId">()
