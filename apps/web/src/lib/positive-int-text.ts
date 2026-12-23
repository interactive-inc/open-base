import { z } from "zod"

/** 申請番号と委任番号は、URL にそのまま載せられる正の安全な十進整数。 */
export const positiveIntText = z
  .string()
  .regex(/^[1-9][0-9]{0,15}$/)
  .refine((value) => Number.isSafeInteger(Number(value)))
