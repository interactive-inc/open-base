import { clients } from "@/mcp/lib/tool-clients"

/** 今の要求がAPIを呼ぶ手段。無ければ、要求の外で呼ばれたとして失敗にする。 */
export function currentClient() {
  const current = clients.getStore()
  if (!current) {
    throw new Error("Missing request context")
  }
  return current
}
