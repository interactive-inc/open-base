import { constants, type DatabaseSync } from "node:sqlite"
import { z } from "zod"

const actions = new Map<number, string>([
  [constants.SQLITE_READ, "READ"],
  [constants.SQLITE_INSERT, "INSERT"],
  [constants.SQLITE_DELETE, "DELETE"],
  [constants.SQLITE_UPDATE, "UPDATE"],
])

function identifier(name: string) {
  return '"' + name.replaceAll('"', '""') + '"'
}

// SQLite は共通表式とビュー・トリガーを区別せず via に名前だけを渡す。
// 同名の定義は参照元を決められないので断る。コメントを飛ばし、引用部は一語として扱う。
function commonTableNames(sql: string) {
  const tokens =
    sql
      .toLowerCase()
      .match(
        /--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|`(?:``|[^`])*`|\[[^\]]*\]|[\w$\u0080-\uFFFF]+|\S/gu,
      )
      ?.filter((token) => !token.startsWith("--") && !token.startsWith("/*")) ?? []
  const names = new Set<string>()
  for (const [index, token] of tokens.entries()) {
    if (token !== "with" && token !== ",") {
      continue
    }
    let next = index + 1
    if (token === "with" && tokens[next] === "recursive") {
      next++
    }
    const name = tokens[next++]
    if (!name) {
      continue
    }
    if (tokens[next] === "(") {
      next = tokens.indexOf(")", next) + 1
    }
    if (tokens[next++] !== "as") {
      continue
    }
    if (tokens[next] === "not") {
      next++
    }
    if (tokens[next] === "materialized") {
      next++
    }
    if (tokens[next] === "(") {
      names.add(/^['"`[]/u.test(name) ? name.slice(1, -1).replace(/(['"`])\1/gu, "$1") : name)
    }
  }
  return names
}

function probes(database: DatabaseSync, table: string) {
  // 一列だけでは UPDATE OF の対象を取りこぼす。生成列は table_info に含まれない。
  const columns = database
    .prepare("SELECT name FROM pragma_table_info(?)")
    .all(table)
    .map((row) => identifier(z.string().parse(row.name)))
  return [
    `INSERT INTO ${identifier(table)} DEFAULT VALUES`,
    `UPDATE ${identifier(table)} SET ${columns.map((name) => name + "=" + name).join(",")}`,
    `DELETE FROM ${identifier(table)}`,
  ]
}

type Reference = Readonly<{
  source: string
  via: string
  action: string
  target: string
  column: string | null
}>

/** 移行済みの空のDBで、ビューとトリガーを準備する。行は変更しない。 */
export function probeSchemaReferences(database: DatabaseSync, inspect: (ref: Reference) => void) {
  const errors: string[] = []
  const schema = database
    .prepare(
      "SELECT name, type, tbl_name, sql FROM sqlite_schema WHERE type IN ('view', 'trigger')",
    )
    .all()
  const reserved = new Set<string>()
  const triggers = new Map<string, string>()
  const views = new Set<string>()
  for (const row of schema) {
    const name = z.string().parse(row.name)
    if (reserved.has(name.toLowerCase())) {
      errors.push(`ビューとトリガーが同名です ${name}`)
    }
    reserved.add(name.toLowerCase())
    if (row.type === "view") {
      views.add(name)
    } else {
      triggers.set(name, z.string().parse(row.tbl_name))
    }
  }

  for (const row of schema) {
    for (const name of commonTableNames(z.string().parse(row.sql))) {
      if (reserved.has(name)) {
        errors.push(
          `${z.string().parse(row.name)} の共通表式 ${name} がビューまたはトリガーと同名です`,
        )
      }
    }
  }

  const unchecked = new Set(triggers.keys())
  for (const root of new Set([...views, ...triggers.values()])) {
    const statements = views.has(root)
      ? [`SELECT * FROM ${identifier(root)}`]
      : probes(database, root)
    try {
      database.setAuthorizer((code, target, column, _, via) => {
        const action = actions.get(code)
        // 発行した文自身と外部キーの暗黙の読み取りは対象外。外部キーは別に検査する。
        if (action && target && (via !== null || views.has(root))) {
          const name = via ?? root
          // 共通表式を通ると、その名前が返る。発行元まで戻って調べる。
          const source = triggers.get(name) ?? (views.has(name) ? name : root)
          inspect({ source, via: name, action, target, column })
        }
        return constants.SQLITE_OK
      })
      for (const statement of statements) {
        // UPDATE OF に存在しない列だけを書くと、定義できても起動しない。実行計画に載ったものを数える。
        for (const row of database.prepare("EXPLAIN " + statement).all()) {
          if (
            row.opcode === "Init" &&
            typeof row.p4 === "string" &&
            row.p4.startsWith("-- TRIGGER ")
          ) {
            unchecked.delete(row.p4.slice("-- TRIGGER ".length))
          }
        }
      }
    } catch (error) {
      errors.push(`${root} を準備できません (${String(error)})`)
    } finally {
      database.setAuthorizer(null)
    }
  }
  return [...errors, ...Array.from(unchecked, (name) => "検査できないトリガー " + name)]
}
