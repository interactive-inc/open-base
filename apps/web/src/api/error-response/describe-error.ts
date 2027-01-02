import { hasTwelveDigits } from "@open-base/core/lib/utils"
import { ApplicationError } from "@open-base/core/lib/errors"
import { ZodError } from "zod"

/** 運用のログと障害の収集先に渡す、例外の説明。本文は個人情報や入力値を含みうるので持たない。 */
type ErrorDescription = Readonly<{
  name: string
  code: string | null
  detail: string | null
  frames: ReadonlyArray<string>
}>

const MAX_CAUSES = 5
const MAX_FRAMES = 12
const MAX_ISSUES = 10

/** 識別子の形の文字列だけを通す。文章や入力値は通さない。 */
const identifier = (value: unknown) =>
  typeof value === "string" && /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/.test(value) ? value : null

/** 破られた制約の種類と表と列の名前。値は入らない。 */
const constraintOf = (message: string) =>
  /\b(?:UNIQUE|CHECK|NOT NULL|FOREIGN KEY) constraint failed(?:: [A-Za-z_]\w*(?:\.\w+)?(?:, [A-Za-z_]\w*(?:\.\w+)?)*)?/.exec(
    message,
  )?.[0] ?? null

/** 検証に反した項目の場所と理由の種類。項目名の形でない鍵は、記録の値かもしれないので伏せる。 */
const issuesOf = (error: ZodError) =>
  error.issues
    .slice(0, MAX_ISSUES)
    .map((issue) => {
      const path = issue.path.map((key) =>
        typeof key === "number" || /^[A-Za-z_]{1,64}$/.test(String(key)) ? String(key) : "*",
      )
      return `${path.join(".") || "(root)"}:${issue.code}`
    })
    .join(", ")

function describeOne(error: Error): ErrorDescription {
  const application = error instanceof ApplicationError ? identifier(error.code) : null
  const code = application ?? identifier(error.message)
  const detail = error instanceof ZodError ? issuesOf(error) : constraintOf(error.message)
  return {
    name:
      /^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(error.name) && !hasTwelveDigits(error.name)
        ? error.name
        : "Error",
    code: hasTwelveDigits(code) ? null : code,
    detail: hasTwelveDigits(detail) ? null : detail,
    // 先頭には本文が入り、複数行になりうるので、呼び出しの行だけを残す。
    frames: (error.stack ?? "")
      .split("\n")
      .filter((line) => /^\s+at .+:\d+:\d+\)?$/.test(line))
      .filter((line) => !hasTwelveDigits(line) && !/[?#@]/.test(line))
      .slice(0, MAX_FRAMES)
      .map((line) => line.trim()),
  }
}

/** 例外と、その原因をたどった説明を、外側から順に返す。 */
export function describeError(error: Error): ReadonlyArray<ErrorDescription> {
  const chain: ErrorDescription[] = []
  const seen = new Set<unknown>()
  let current: unknown = error
  while (current instanceof Error && !seen.has(current) && chain.length < MAX_CAUSES) {
    seen.add(current)
    chain.push(describeOne(current))
    current = current.cause
  }
  return chain
}
