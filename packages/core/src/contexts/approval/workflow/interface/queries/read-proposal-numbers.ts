import { systemProposalNumbers as numbers } from "@open-base/core/database/schema/approval/workflow/system-procedure"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { UnavailableError } from "@open-base/core/lib/errors"
import { sql } from "drizzle-orm"

type Props = Readonly<{ seriesIds: readonly string[] }>

/** 委任の一覧に載せる提案番号を、本人に見える系列に限ってまとめて引く。 */
export class ReadProposalNumbers {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ReadonlyMap<string, number> | UnavailableError> {
    if (props.seriesIds.length === 0) {
      return new Map()
    }

    try {
      const rows = await this.c.var.database
        .select()
        .from(numbers)
        .where(
          sql`${numbers.seriesId} IN (SELECT value FROM json_each(${JSON.stringify(props.seriesIds)}))`,
        )

      return new Map(rows.map((row) => [row.seriesId, row.number]))
    } catch (cause) {
      return new UnavailableError("delegation_unavailable", undefined, { cause })
    }
  }
}
