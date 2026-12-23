import { z } from "zod"

export type SystemBatchJobStatus = z.infer<typeof systemBatchJobStatusSchema>

/** runtimeに依存しないSystem batch jobの実行状態。 */
export const systemBatchJobStatusSchema = z.enum(["running", "completed", "failed"])
