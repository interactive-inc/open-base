import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"

/** ポートだけを使う単体テストで、意図しないDBへのアクセスを検出する。 */
export const unitContext: Context = {
  get env(): never {
    throw new Error("Unexpected environment access in unit test")
  },
  var: {
    wallTime: () => {
      throw new Error("Unexpected clock access in unit test")
    },
    uuid: () => crypto.randomUUID(),
    now: () => {
      throw new Error("Unexpected clock access in unit test")
    },
    get database(): never {
      throw new Error("Unexpected database access in unit test")
    },
    get revisions(): never {
      throw new Error("Unexpected revision access in unit test")
    },
  },
}

/** 時刻に依存するユースケースにもDB接続を渡さず、指定した時計だけを提供する。 */
export function createUnitContext(
  now: () => Date,
  uuid: () => string = () => crypto.randomUUID(),
): Context {
  return {
    get env(): never {
      throw new Error("Unexpected environment access in unit test")
    },
    var: {
      now,
      wallTime: () => now().getTime(),
      uuid,
      get database(): never {
        throw new Error("Unexpected database access in unit test")
      },
      get revisions(): never {
        throw new Error("Unexpected revision access in unit test")
      },
    },
  }
}

/** 指定した操作だけを差し替える。未指定の操作がDBを使うと unitContext が検出する。 */
export function repositoryFake<R extends object>(
  Repository: new (context: Context) => R,
  methods: Partial<R>,
  instance = new Repository(unitContext),
): R {
  return new Proxy(instance, {
    get(target, key) {
      if (Object.hasOwn(methods, key)) {
        return Reflect.get(methods, key)
      }
      return Reflect.get(target, key)
    },
  })
}

/** バッチへの受け渡しを検査するためだけの識別子。SQLの実行機能は持たない。 */
export function fakeWriteEffect<T extends object>(value: T): T & WriteEffect {
  return value as T & WriteEffect
}
