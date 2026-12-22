import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpenAttachmentKekFingerprint } from "@open-base/core/system/attachment/interface/operations/open-attachment-kek-fingerprint"
import { z } from "zod"
import type { SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  env: Readonly<{ ATTACHMENT_KEKS?: string }>
  assertions: ReadonlyArray<D1PreparedStatement>
  query: SQL
}>

const keyVersions = z.array(z.object({ version: z.number().int().positive().safe() }))

/** 認可条件を読取の前後で検査し、保存に使った鍵の版と現在の設定の指紋を返す。 */
export class ReadRecordKeyFingerprintsAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async read(props: Props) {
    const statements = [
      ...props.assertions,
      toD1Statement(this.c.env.DB, props.query),
      ...props.assertions,
    ]

    const results = await this.c.env.DB.batch(statements)

    if (results.length !== statements.length || results.some((result) => !result.success)) {
      return new Error("retirement storage key lookup failed")
    }

    const rows = keyVersions.parse(results[props.assertions.length]?.results)
    const versions = rows.map((row) => row.version)

    const fingerprints = await new OpenAttachmentKekFingerprint(this.c)
      .forStorage({ env: props.env })
      .prepare(versions)

    if (fingerprints instanceof Error) {
      return fingerprints
    }

    return { versions, fingerprints }
  }
}
