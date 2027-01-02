import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { ClientProjectRepository } from "@open-base/core/delivery/project/infrastructure/repositories/client-project.repository"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Deps = Readonly<{
  clientProjectRepository: ClientProjectRepository
}>

type Props = Readonly<{
  readonly id: string
  readonly expected_revision: number
  kind: "project" | "effort"
  /** 工程、作業報告、請求の予定、売上の計上のどれかが案件を指しているか、ファイルが付いているか。どれも案件を参照する側なので、入口が読んで渡す。 */
  isReferenced: boolean
}>

/**
 * 案件か工数を全ての版ごと消す。案件と工数は危険度の低い記録なので、完了した案件も取り消した工数も消せる。工数は記録した
 * 人でなくても消せる。工数、工程、作業報告が指す案件は、それらを先に消すまで消さない。お金の記録（請求の予定と売上の計上）が
 * 指す案件は、その記録を消せないので残す。読んだ最新の版を前提にする。再送は無い記録として返す。
 */
export class DeleteClientProject {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new RevisionToDelete({
      id: props.id,
      expected_revision: props.expected_revision,
    })

    if (props.kind === "project" && props.isReferenced) {
      const project = await this.deps.clientProjectRepository.latest(props.id)

      if (project instanceof ApplicationError) {
        return project
      }

      if (!project) {
        return new NotFoundError("client_project_not_found")
      }

      return new ConflictError("client_project_referenced")
    }

    const result = await this.deps.clientProjectRepository.delete(props.kind, command)

    if (result instanceof NotFoundError) {
      return new NotFoundError("client_project_not_found", undefined, { cause: result })
    }

    if (result instanceof ApplicationError && result.code === "catalog_record_referenced") {
      return new ConflictError("client_project_referenced", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("client_project_write_conflict", undefined, { cause: result })
    }

    return result
  }
}
