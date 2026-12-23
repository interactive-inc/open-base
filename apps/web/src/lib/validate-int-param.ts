import { positiveIntText } from "@/lib/positive-int-text"
import { NotFoundError } from "@/lib/errors"

/** 不正なパスは存在しないリソースとして扱う。 */
export function validateIntParam(raw: string | undefined, label: string): number {
  const result = positiveIntText.safeParse(raw)
  if (!result.success) {
    throw new NotFoundError(`${label} not found`)
  }
  return Number(result.data)
}
