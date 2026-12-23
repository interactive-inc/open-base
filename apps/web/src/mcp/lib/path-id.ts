import { z } from "zod"

/** `/` や `.` だけの値で別の経路へ届かないpath segment。 */
export const pathId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:~-]{0,254}$/)
