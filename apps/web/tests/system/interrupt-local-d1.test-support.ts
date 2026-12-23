/**
 * `statement` に合う文を組み立てた後の、最初の一括の実行の直前に、別の要求を一度だけ済ませるD1を返す。
 * 読んでから保存するまでの間に、同時の要求が状態を進めた場合を作る。
 */
export function interruptLocalD1(
  database: D1Database,
  statement: RegExp,
  interrupt: () => Promise<unknown>,
): D1Database {
  let state: "waiting" | "armed" | "done" = "waiting"
  return new Proxy(database, {
    get(target, property) {
      if (property === "prepare") {
        return (query: string) => {
          if (state === "waiting" && statement.test(query)) {
            state = "armed"
          }
          return target.prepare(query)
        }
      }
      if (property === "batch") {
        return async (statements: D1PreparedStatement[]) => {
          if (state === "armed") {
            state = "done"
            await interrupt()
          }
          return target.batch(statements)
        }
      }
      return Reflect.get(target, property)
    },
  })
}
