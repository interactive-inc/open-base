import { $ZodType } from "zod/v4/core"
import { lazy } from "zod/mini"
import { ListToolsRequestSchema, ListToolsResultSchema } from "@modelcontextprotocol/sdk/types.js"
import type {
  McpServer,
  RegisteredTool,
  ToolCallback,
} from "@modelcontextprotocol/sdk/server/mcp.js"
import { deprecatedToolNames } from "@/mcp/deprecated-tool-names"

const deprecatedNames = new Set<string>(deprecatedToolNames.map(([name]) => name))

/**
 * 一覧から旧名を除く。旧名は呼び出しだけ受ける。SDKには一覧に出さずに受け付ける登録が無いので、SDKが一覧の処理を
 * 登録するときに、その答えを絞る処理で包む。最初の道具を登録する前に呼ぶ。
 */
function hideDeprecatedNames(server: McpServer) {
  const protocol = server.server
  const register = protocol.setRequestHandler.bind(protocol)

  protocol.setRequestHandler = (schema, handler) => {
    if (!Object.is(schema, ListToolsRequestSchema)) {
      return register(schema, handler)
    }

    return register(schema, async (request, extra) => {
      const result = ListToolsResultSchema.parse(await handler(request, extra))

      return { ...result, tools: result.tools.filter((tool) => !deprecatedNames.has(tool.name)) }
    })
  }
}

/**
 * SDK が登録した入力検証と元の処理を再利用する。旧名ごとに業務処理を持たず、
 * 呼び出された名前で一度だけ計測するため、計測で包む前の関数を渡す。旧名は一覧に出さない。
 */
export function registerToolAliases(server: McpServer, register: (target: McpServer) => void) {
  const current = new Map<string, { tool: RegisteredTool; handler: unknown }>()
  hideDeprecatedNames(server)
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
  // 機能や接続方式で登録しなかった操作には旧名も作らない。
  for (const [name, successor] of deprecatedToolNames) {
    const entry = current.get(successor)
    if (!entry) {
      continue
    }
    const { tool, handler } = entry
    // 引数の定義を旧名の数だけ作らず、呼び出し時に SDK が同じスキーマで検証する。
    const schema = tool.inputSchema
    const inputSchema = schema instanceof $ZodType ? lazy(() => schema) : schema
    server.registerTool(
      name,
      {
        description: `[非推奨] Deprecated. Use ${successor}.`,
        inputSchema,
        outputSchema: tool.outputSchema,
        annotations: tool.annotations,
      },
      // 登録時に受け取った同じ入力とコールバックの組を SDK に戻す。
      handler as ToolCallback<typeof inputSchema>,
    )
  }
}
