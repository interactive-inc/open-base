import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemProcedureRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/system-procedure.repository"

type Props = Readonly<{
  category: string | null
  limit: number
  offset: number
}>

/** 使える手続きの定義を、カテゴリで絞って今の版で読む。 */
export class ReadSystemProcedures {
  constructor(private readonly c: Context) {}

  execute(props: Props) {
    return new SystemProcedureRepository(this.c).findMany({
      category: props.category,
      limit: props.limit,
      offset: props.offset,
    })
  }
}
