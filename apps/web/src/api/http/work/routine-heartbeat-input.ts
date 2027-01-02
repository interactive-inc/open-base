import { z } from "zod"

export const heartbeatInput = z.strictObject({
  definition_id: z.uuid().lowercase(),
  definition_revision: z.number().int().positive().max(2147483647),
  host_id: z.uuid().lowercase(),
  instance_id: z.uuid().lowercase(),
  sequence: z.number().int().positive(),
  state: z.enum(["starting", "ready", "degraded", "stopped"]),
  applied_revision: z.uuid().lowercase().nullable(),
})
