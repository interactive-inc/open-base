import { z } from "zod"

/** 空文字や指数表記、数値に変換すると丸められる版番号を受け取らない。 */
export const revisionNumber = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.number().int().safe())
