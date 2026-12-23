import type { SystemD1Context } from "@open-base/core/lib/database/system-d1-context"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"

/** canonical System SessionのD1 transactionをローカルD1で検証するtest context。 */
export class SystemSessionTestContext {
  private constructor(
    readonly database: D1Database,
    readonly context: SystemD1Context,
  ) {
    Object.freeze(this)
  }

  static async create(): Promise<SystemSessionTestContext> {
    const database = await createLocalD1Database()

    return new SystemSessionTestContext(
      database,
      Object.freeze({ env: Object.freeze({ DB: database }) }),
    )
  }
}
