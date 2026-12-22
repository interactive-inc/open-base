import { z } from "zod"

export type SessionFamilyId = z.infer<typeof zSessionFamilyId>

/** RotationされたSessionを一括失効するためのopaque family ID。 */
export const zSessionFamilyId = z.uuid().brand<"SessionFamilyId">()
