import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"

type Context = SystemD1Context

/** CLI loginのbroker stateをhash不要のsingle-use値として短期間だけ保存する。 */
export class CreateSystemCliLoginStateAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async createSystemCliLoginState(
    input: Readonly<{
      state: string
      port: number
      cliState: string
      codeVerifier: string
      createdAt: Date
      expiresAt: Date
    }>,
  ): Promise<null | Error> {
    try {
      await toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO system_cli_login_states
         (state, port, cli_state, code_verifier, created_at, expires_at)
       VALUES (${input.state}, ${input.port}, ${input.cliState}, ${input.codeVerifier}, ${input.createdAt.getTime()}, ${input.expiresAt.getTime()})`,
      ).run()
      return null
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to create System CLI login state")
    }
  }
}
