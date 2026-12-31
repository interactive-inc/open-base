// 診断に残す値はこの一覧に限る。制約や上限の名前が分かる場合は、一般的な切断や再起動よりも優先する。
const reasons = [
  ["unique_constraint", /UNIQUE constraint failed|SQLITE_CONSTRAINT_(?:UNIQUE|PRIMARYKEY)/i],
  ["foreign_key_constraint", /FOREIGN KEY constraint failed|SQLITE_CONSTRAINT_FOREIGNKEY/i],
  ["other_constraint", /constraint failed|SQLITE_CONSTRAINT/i],
  [
    "invalid_query",
    /too many SQL variables|no such (?:table|column)|D1_(?:TYPE|EXEC)_ERROR|D1_COLUMN_NOTFOUND/i,
  ],
  ["overloaded", /D1 DB is overloaded/i],
  ["timeout", /storage operation exceeded timeout/i],
  ["memory_limit", /exceeded its memory limit/i],
  ["cpu_limit", /exceeded its CPU time limit/i],
  ["too_many_queries", /too many API requests by single worker invocation/i],
  ["response_too_large", /D1 query result exceeded the maximum response size/i],
  ["storage_full", /exceeded maximum DB size|exceeded D1's maximum account storage/i],
  ["client_disconnected", /can't read from request stream because client disconnected/i],
  [
    "connection_lost",
    /network connection lost|replica disconnected from primary|cannot resolve D1 DB/i,
  ],
  ["reset", /D1 DB reset because|caused object to be reset/i],
] as const

/**
 * 問い合わせや入力を返さずに例外を分類する。データベース由来と分からなければ null、
 * 由来が分かり原因を特定できなければ unknown。接続断などの一般的な文面だけが返る場合は、
 * D1 の呼び出しだけを囲む箇所に限り source を指定できる。書き直して安全かは操作ごとに判断する。
 */
export function findDatabaseFailureKind(
  cause: unknown,
  source?: "d1",
): (typeof reasons)[number][0] | "unknown" | null {
  const visited = new Set<Error>()
  let database = source === "d1"
  let current = cause

  while (current instanceof Error && !visited.has(current)) {
    visited.add(current)

    if (typeof current.message === "string") {
      if (/^\s*Failed query:/i.test(current.message)) {
        // 問い合わせを包む例外には値も入る。分類には内側の例外を使う。
        database = true
      } else if (database || /\bD1(?:\b|_)|\bSQLITE_/.test(current.message)) {
        database = true

        for (const [kind, pattern] of reasons) {
          if (pattern.test(current.message)) {
            return kind
          }
        }
      }
    }

    current = current.cause
  }

  return database ? "unknown" : null
}
