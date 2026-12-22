import { z } from "zod"
import { NotFoundError } from "@/lib/http/errors"

/** 申請番号と委任番号は、URL にそのまま載せられる正の安全な十進整数。 */
export const positiveIntText = z
  .string()
  .regex(/^[1-9][0-9]{0,15}$/)
  .refine((value) => Number.isSafeInteger(Number(value)))

/** 不正なパスは存在しないリソースとして扱う。 */
export function validateIntParam(raw: string | undefined, label: string): number {
  const result = positiveIntText.safeParse(raw)
  if (!result.success) {
    throw new NotFoundError(`${label} not found`)
  }
  return Number(result.data)
}
