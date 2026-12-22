import { z } from "zod"

export type SessionId = z.infer<typeof zSessionId>

/** Adapterの採番方式を露出しないopaque Session ID。 */
export const zSessionId = z.uuid().brand<"SessionId">()
