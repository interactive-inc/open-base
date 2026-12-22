import type { Context } from "@open-base/core/lib/database/execution-context"
import { FinalizePreservedRecordPersistenceAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/finalize-preserved-record-persistence.adapter"

type Authorization = Parameters<FinalizePreservedRecordPersistenceAdapter["withAuthorization"]>[0]

/** 原記録の確定に、実行許可と、保存と同時に確かめる資格の再検査を結び付ける。 */
export class OpenAuthorizedFinalization {
  constructor(
    private readonly c: Context,
    private readonly authorization: Authorization,
  ) {
    Object.freeze(this)
  }

  authorize() {
    return new FinalizePreservedRecordPersistenceAdapter(this.c).authorize(this.authorization)
  }

  find(command: Parameters<FinalizePreservedRecordPersistenceAdapter["find"]>[1]) {
    return new FinalizePreservedRecordPersistenceAdapter(this.c).find(this.authorization, command)
  }

  executeAuthorized(
    input: Parameters<FinalizePreservedRecordPersistenceAdapter["executeAuthorized"]>[1],
  ) {
    return new FinalizePreservedRecordPersistenceAdapter(this.c).executeAuthorized(
      this.authorization,
      input,
    )
  }
}
