import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { LicenseRepository } from "@open-base/core/asset/license/infrastructure/repositories/license.repository"
import { LicenseAssignmentRepository } from "@open-base/core/asset/license/infrastructure/repositories/license-assignment.repository"

type Props = Readonly<{
  query: CatalogQuery & { renews_by?: string }
  reviewOn: string | undefined
  activeOn: (ids: readonly string[], on: string) => Promise<ReadonlySet<string>>
}>

/** 割当は現在数だけ。基準日が変えるのは担当者の在籍判定だけで、過去の空席を推定しない。 */
export class ReadLicenses {
  constructor(private readonly c: Context) {}
  async execute(props: Props) {
    const rows = await new LicenseRepository(this.c).list(props.query)

    if (props.query.history) {
      return rows.map((row) => ({ ...row, assigned: null }))
    }

    const assigned = await new LicenseAssignmentRepository(this.c).countActive(
      rows.map((row) => row.id),
      rows,
    )

    const owners = props.reviewOn
      ? await props.activeOn(
          [...new Set(rows.filter((row) => row.status === "active").map((row) => row.owner_id))],
          props.reviewOn,
        )
      : null

    return rows.map((row) => {
      const used = assigned.get(row.id) ?? 0

      return {
        ...row,
        assigned: used,
        ...(owners
          ? {
              review_on: props.reviewOn,
              owner_employment:
                row.status !== "active"
                  ? null
                  : owners.has(row.owner_id)
                    ? ("active" as const)
                    : ("inactive" as const),
              available_seats: row.status === "active" ? row.seats - used : 0,
            }
          : {}),
      }
    })
  }
}
