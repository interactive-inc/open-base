import { z } from "zod"

/** 記録と、記録への操作の識別子。 */
export const recordIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/)
