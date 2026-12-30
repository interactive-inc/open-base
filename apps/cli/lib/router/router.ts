import { UsageError } from "@/lib/errors"

/**
 * 位置引数をパスセグメントに、`--flag value` / `--flag`（boolトグル）を JSON body に変換する。
 * すべてのコマンドは POST でローカル Hono アプリに渡される。
 */
const SHORT_FLAGS: Record<string, string> = {
  h: "help",
  q: "q",
}

const switches = new Set(["help", "no-browser", "password-stdin", "external-identity-token-stdin"])

export function toRequest(args: string[]) {
  const segments: string[] = []
  const body: Record<string, string> = {}

  let i = 0
  while (i < args.length) {
    const arg = args[i]
    if (arg === undefined) {
      break
    }
    const short = arg.startsWith("-") && arg.length === 2
    if (arg.startsWith("--") || short) {
      const key = arg.startsWith("--") ? arg.slice(2) : SHORT_FLAGS[arg.slice(1)]
      if (!key) {
        if (arg === "--") {
          throw new UsageError("フラグ名が必要です")
        }
        process.stderr.write(`警告: 不明なフラグ ${arg} を無視しました\n`)
        i++
        continue
      }
      if (switches.has(key)) {
        body[key] = "true"
        i++
        continue
      }
      const next = args[i + 1]
      if (next === undefined || (next !== "-" && next.startsWith("-"))) {
        throw new UsageError(`${arg} の値が必要です`)
      }
      body[key] = next
      i += 2
      continue
    }
    if (arg === "." || arg === ".." || arg === "") {
      throw new UsageError("空文字と . と .. は位置引数に使えません")
    }
    segments.push(encodeURIComponent(arg))
    i++
  }

  const path = segments.length > 0 ? `/${segments.join("/")}` : "/"
  return { path, url: `http://localhost${path}`, body }
}
