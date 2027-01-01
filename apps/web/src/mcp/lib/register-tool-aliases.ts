import { $ZodType } from "zod/v4/core"
import { lazy } from "zod/mini"
import type {
  McpServer,
  RegisteredTool,
  ToolCallback,
} from "@modelcontextprotocol/sdk/server/mcp.js"
import { intentNote } from "@/mcp/lib/intent-note"
import { deprecatedToolNames } from "@/mcp/deprecated-tool-names"

/**
 * SDK が登録した入力検証と元の処理を再利用する。旧名ごとに業務処理を持たず、
 * 呼び出された名前で一度だけ計測するため、計測で包む前の関数を渡す。
 */
export function registerToolAliases(server: McpServer, register: (target: McpServer) => void) {
  const current = new Map<string, { tool: RegisteredTool; handler: unknown }>()
  register(
    new Proxy(server, {
      get(target, key) {
        if (key !== "tool" && key !== "registerTool") {
          return Reflect.get(target, key, target)
        }
        return (name: string, ...parameters: unknown[]) => {
          const tool: RegisteredTool = Reflect.apply(target[key], target, [name, ...parameters])
          current.set(name, { tool, handler: parameters.at(-1) })
          return tool
        }
      },
    }),
  )
  // 機能や接続方式で登録しなかった操作には旧名も作らない。現行名を先に一覧に出す。
  for (const [name, successor] of deprecatedToolNames) {
    const entry = current.get(successor)
    if (!entry) {
      continue
    }
    const { tool, handler } = entry
    // 旧名の一覧には引数の全定義を再掲せず、呼び出し時に SDK が同じスキーマで検証する。
    const schema = tool.inputSchema
    const description = [
      `[非推奨] Deprecated. Use ${successor}.`,
      tool.annotations?.readOnlyHint !== true && intentNote,
      tool.description?.includes("base step-up") && "For reauthentication use base step-up.",
    ]
      .filter(Boolean)
      .join(" ")
    const inputSchema = schema instanceof $ZodType ? lazy(() => schema) : schema
    server.registerTool(
      name,
      {
        description,
        inputSchema,
        outputSchema: tool.outputSchema,
        annotations: tool.annotations,
      },
      // 登録時に受け取った同じ入力とコールバックの組を SDK に戻す。
      handler as ToolCallback<typeof inputSchema>,
    )
  }
}
