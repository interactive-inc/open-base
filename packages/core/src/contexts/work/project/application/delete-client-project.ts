import type { ClientProjectRepository } from "@open-base/core/work/project/infrastructure/repositories/client-project.repository"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { Context, WriteEffect } from "@open-base/core/lib/database/execution-context"
import type { ClientProjectChange } from "@open-base/core/work/project/domain/values/client-project-change.value"

/** 合成側が他の業務の公開操作から用意する。 */
export type ClientProjectDeletionReferences<Effect extends object> = Readonly<{
  /** 他の業務の記録（工程と作業報告）がこの案件を指していないことを、削除と同じバッチで確かめる文。 */
  unreferenced: (projectId: string) => readonly Effect[]
}>

type Deps = Readonly<{
  clientProjectRepository: ClientProjectRepository
}> &
  ClientProjectDeletionReferences<WriteEffect>

type Props = Readonly<{
  readonly id: string
  readonly expected_revision: number
  kind: ClientProjectChange["kind"]
}>

/**
 * 案件か工数を全ての版ごと消す。案件と工数は危険度の低い記録なので、完了した案件も取り消した工数も消せる。工数は記録した
 * 本人だけが消せ、他の人の工数は無いものとして扱う。工数、工程、作業報告が指す案件は、それらを先に消すまで消さない。読んだ
 * 最新の版を前提にし、消したことは監査に残す。再送は無い記録として返す。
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
    const result = await this.deps.clientProjectRepository.delete(
      props.kind,
      command,
      props.kind === "project" ? this.deps.unreferenced(command.id) : [],
    )
    if (result === "catalog_record_unavailable") return "client_project_unavailable"
    if (result === "catalog_record_referenced" || result === "reference_unavailable")
      return "client_project_referenced"
    if (typeof result === "string") return "client_project_write_conflict"
    return result
  }
}
