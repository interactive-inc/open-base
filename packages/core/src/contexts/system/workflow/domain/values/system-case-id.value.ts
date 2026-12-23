import type { $brand } from "zod"

/** System案件のUUID。確かめた文字列だけを受け取るため、ただの文字列と区別する。 */
export type SystemCaseId = string & $brand<"SystemCaseId">
