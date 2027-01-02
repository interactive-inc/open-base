import { z } from "zod"

const schema = z.object({
  ownerEmployeeId: z.string().min(1).nullable(),
  changedByAccountId: z.string().min(1),
  revision: z.int().positive(),
  status: z.enum(["active", "archived"]),
})

type Props = z.input<typeof schema>

/** 保存した集計条件の公開範囲と版。個人用は本人に限り、共有の編集には別に権限を求める。 */
export class ReportDefinitionValue {
  private readonly ownerEmployeeId
  private readonly changedByAccountId
  readonly revision
  readonly isArchived
  readonly isShared

  constructor(props: Props) {
    const version = schema.parse(props)

    this.ownerEmployeeId = version.ownerEmployeeId
    this.changedByAccountId = version.changedByAccountId
    this.revision = version.revision
    this.isArchived = version.status === "archived"
    this.isShared = version.ownerEmployeeId === null
    Object.freeze(this)
  }

  isVisibleTo(employeeId: string | null) {
    return this.isShared || this.ownerEmployeeId === employeeId
  }

  canEdit(employeeId: string | null, canEditShared: boolean) {
    return this.isShared ? canEditShared : this.isVisibleTo(employeeId)
  }

  /** 非表示は版を進めない。訂正は直後の同一主体・同一内容だけを再送とする。 */
  change(
    input: Readonly<
      { expectedRevision: number } & (
        | { action: "archive" }
        | { action: "revise"; accountId: string; sameContent: boolean }
      )
    >,
  ) {
    if (input.action === "revise") {
      if (this.isArchived) {
        return "archived"
      }

      if (
        this.revision === input.expectedRevision + 1 &&
        this.changedByAccountId === input.accountId &&
        input.sameContent
      ) {
        return "replay"
      }
    }

    if (this.revision !== input.expectedRevision) {
      return "conflict"
    }

    return this.isArchived ? "replay" : "apply"
  }
}
