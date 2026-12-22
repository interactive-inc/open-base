import { DecisionTaskEntity } from "@open-base/core/system/workflow/domain/entities/decision-task.entity"

type DecisionTaskSnapshot = Readonly<Pick<DecisionTaskEntity, "evaluate">>

export class RestoreDecisionTaskSnapshotService {
  restore(...input: Parameters<typeof DecisionTaskEntity.create>) {
    const record = DecisionTaskEntity.create(...input)

    if (record instanceof Error) {
      return record
    }

    return Object.freeze({ evaluate: record.evaluate.bind(record) } satisfies DecisionTaskSnapshot)
  }
}
