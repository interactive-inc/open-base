/**
 * 各文の失敗箇所を特定するため、複数文を分割する。
 * trigger 本体だけを一つの文として保ち、それ以外はセミコロン単位で実行する。
 */
export function splitSqlStatements(sql: string): string[] {
  const statements: string[] = []
  let statement = ""
  let quote: "'" | '"' | "`" | "]" | null = null
  let lineComment = false
  let blockComment = false

  // 区切り記号の判定には、先頭の宣言と、直前の文の後に END だけが続くかを使う。
  // 引用の中の ; は下の走査で除外する。実際に実行する文のコメントや引用は削らない。
  let triggerPart = 0
  const withoutComments = (value: string) => value.replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, " ").trim()

  for (let index = 0; index < sql.length; index += 1) {
    const character = sql[index] ?? ""
    const next = sql[index + 1] ?? ""
    statement += character

    if (lineComment) {
      if (character === "\n") {
        lineComment = false
      }
      continue
    }
    if (blockComment) {
      if (character === "*" && next === "/") {
        statement += next
        index += 1
        blockComment = false
      }
      continue
    }
    if (quote !== null) {
      if (quote === "]" && character === "]") {
        quote = null
        continue
      }
      if (quote !== "]" && character === quote) {
        if (next === quote) {
          statement += next
          index += 1
        } else {
          quote = null
        }
      }
      continue
    }
    if (character === "-" && next === "-") {
      statement += next
      index += 1
      lineComment = true
      continue
    }
    if (character === "/" && next === "*") {
      statement += next
      index += 1
      blockComment = true
      continue
    }
    if (character === "'" || character === '"' || character === "`") {
      quote = character
      continue
    }
    if (character === "[") {
      quote = "]"
      continue
    }
    if (character !== ";") {
      continue
    }

    const part = withoutComments(statement.slice(triggerPart))
    const inTrigger =
      triggerPart > 0
        ? !/^END\s*;$/i.test(part)
        : /^CREATE\s+(?:(?:TEMP|TEMPORARY)\s+)?TRIGGER\b/i.test(part)

    if (inTrigger) {
      triggerPart = statement.length
      continue
    }

    if (part.length > 0) {
      statements.push(statement.trim())
    }
    statement = ""
    triggerPart = 0
  }

  const trailing = statement.trim()
  if (withoutComments(trailing).length > 0) {
    statements.push(trailing)
  }
  return statements
}
