import { spawn } from "node:child_process"
import { once } from "node:events"
import { text } from "node:stream/consumers"
import { resolve } from "node:path"

export function createCliTestClient(input: {
  entry: string
  baseUrl: string
  configDirectory: string
}) {
  return async (args: readonly string[], stdin: string | null = null) => {
    const child = spawn(process.execPath, ["--import", "tsx", input.entry, ...args], {
      cwd: resolve(import.meta.dirname, "../.."),
      env: { ...process.env, BASE_API: input.baseUrl, BASE_CONFIG_DIR: input.configDirectory },
    })
    child.stdin.end(stdin ?? "")
    const [[code], stdout, stderr] = await Promise.all([
      once(child, "close"),
      text(child.stdout),
      text(child.stderr),
    ])
    return { code: code as number | null, stdout, stderr }
  }
}
