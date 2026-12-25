/** 書き込みを確定した後に応答だけが途切れるDB。読み取りはそのまま答える。 */
export function loseResponses(db: D1Database): D1Database {
  const losing = (statement: D1PreparedStatement, isWrite: boolean): D1PreparedStatement =>
    new Proxy(statement, {
      get(target, key) {
        const value = Reflect.get(target, key)

        if (typeof value !== "function") {
          return value
        }

        return (...input: unknown[]) => {
          const result = Reflect.apply(value, target, input)

          if (key === "bind") {
            return losing(result as D1PreparedStatement, isWrite)
          }

          return isWrite
            ? Promise.resolve(result).then(() => {
                throw new Error("response lost")
              })
            : result
        }
      },
    })

  return new Proxy(db, {
    get(target, key) {
      if (key === "prepare") {
        return (query: string) =>
          losing(target.prepare(query), /^\s*(insert|update|delete)/i.test(query))
      }

      if (key === "batch") {
        return async (statements: D1PreparedStatement[]) => {
          await target.batch(statements)

          throw new Error("response lost")
        }
      }

      return Reflect.get(target, key)
    },
  })
}
