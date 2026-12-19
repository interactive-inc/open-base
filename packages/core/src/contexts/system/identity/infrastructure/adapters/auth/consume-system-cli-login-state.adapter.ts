import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"

type Context = SystemD1Context

/** 未失効のCLI login stateをDELETE RETURNINGで一度だけ消費する。 */
export class ConsumeSystemCliLoginStateAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async consumeSystemCliLoginState(
    state: string,
    now: Date,
  ): Promise<Readonly<{ port: number; cliState: string; codeVerifier: string }> | null | Error> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`DELETE FROM system_cli_login_states
       WHERE state = ${state} AND expires_at > ${now.getTime()}
       RETURNING port, cli_state, code_verifier`,
      ).first<{ port: number; cli_state: string; code_verifier: string }>()
      return row === null
        ? null
        : { port: row.port, cliState: row.cli_state, codeVerifier: row.code_verifier }
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to consume System CLI login state")
    }
  }
}
