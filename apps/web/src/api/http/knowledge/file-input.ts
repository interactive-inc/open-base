import { fileLinkSchema } from "@/api/http/knowledge/file-link.schema"
import { FileChangeValue } from "@open-base/core/knowledge/file/domain/values/file-change.value"
import { z } from "zod"

/** ファイルの一つの版。添付の項目は、預けたときの応答をそのまま入れる。差し替えないときは、前の版と同じものを入れる。 */
export const fileInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    /** 題名。 */
    name: z.string().trim().min(1).max(255),
    /** 分類の階層を / で区切る。分類を外すときは null。 */
    folder: z.string().normalize().refine(FileChangeValue.isFolder).nullable().optional(),
    /** どれか一つ（既定）または全ての付け先を読める人に、全ての版を見せる。 */
    visibility: z.enum(["any", "all"]).optional(),
    attachment_id: z.uuid().lowercase(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    file_name: z.string().min(1).max(255),
    content_type: z.string().min(1).max(255),
    byte_size: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    /** 付ける記録。最初の版だけで、一つ以上入れる。その後は、付ける操作と外す操作で変える。 */
    links: z.array(fileLinkSchema).default([]),
  })
  .refine(FileChangeValue.isConsistent, "inconsistent file")
