import type { SystemProblemStatus } from "@/lib/system/problem-details/lib/get-system-problem-title"
import { isSystemProblemStatus } from "@/lib/system/problem-details/lib/is-system-problem-status"

/** SystemのHTTP応答contractを組み立て・検証する。 */
export function isSystemProblemResponseStatus(
  input: Parameters<typeof isSystemProblemStatus>[0],
): input is SystemProblemStatus {
  return isSystemProblemStatus(input)
}
