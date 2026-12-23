import type { McpServer, ToolCallback } from "@modelcontextprotocol/sdk/server/mcp.js"
import type { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js"
import type { z } from "zod"
import { clients } from "@/mcp/lib/tool-clients"
import { type RequestOptions } from "@/mcp/lib/request-options"
import { apiDownload } from "@/mcp/lib/api-download"
import { apiRequest } from "@/mcp/lib/api-request"
import { jsonResult } from "@/mcp/lib/json-result"

/** 一つのツール呼び出しが送るAPI要求。`output_path` があれば本体をファイルへ書き出す。 */
type ApiCall = RequestOptions & { path: string; outputPath?: string }

/**
 * 引数のschemaとAPI要求の組み立てだけを宣言してツールを登録する。
 * 認証・認可・入力の最終検証はAPIが行い、ここでは送る前に形を絞る。
 */
export function registerApiTool<Shape extends z.ZodRawShape>(
  server: McpServer,
  spec: {
    name: string
    description: string
    annotations: ToolAnnotations
    input: Shape
    request: (args: z.output<z.ZodObject<Shape>>) => ApiCall
  },
) {
  if ("output_path" in spec.input && !clients.getStore()?.download) {
    return
  }
  const handler = async (args: z.output<z.ZodObject<Shape>>) => {
    const { path, outputPath, ...options } = spec.request(args)
    if (outputPath !== undefined) {
      return jsonResult(await apiDownload(path, outputPath, options))
    }
    return jsonResult(await apiRequest(path, options))
  }
  server.registerTool(
    spec.name,
    { description: spec.description, inputSchema: spec.input, annotations: spec.annotations },
    // SDKの引数型は汎用のshapeから導けないため、同じshapeで検証した値を受けるcallbackとして渡す。
    handler as unknown as ToolCallback<Shape>,
  )
}
