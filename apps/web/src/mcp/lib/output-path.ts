import { isAbsolute } from "node:path"
import { z } from "zod"

/** 本体をMCP hostのマシンへ書き出す先。既存のファイルは上書きしない。 */
export const outputPath = z
  .string()
  .min(1)
  .refine(isAbsolute, "output_path must be absolute")
  .describe(
    "Absolute path on the machine running this MCP server to write the content to. Existing files are not overwritten.",
  )
