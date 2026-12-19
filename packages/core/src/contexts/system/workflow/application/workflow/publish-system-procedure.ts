import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import { InvalidSystemProposalError } from "@open-base/core/system/workflow/domain/errors"
import { ProcedureDefinitionEntity } from "@open-base/core/system/workflow/domain/entities/procedure-definition.entity"
import type { SystemProcedureRepository } from "@open-base/core/system/workflow/infrastructure/repositories/workflow/system-procedure.repository"

export type PublishSystemProcedureCommand = Readonly<{
  key: string
  expectedRevision: number
  title: string
  category: string
  description: string | null
  inputSchema: unknown
  decisionPolicy: unknown
  completionOperationKey: string | null
  createdByAccountId: AccountId
  createdAt: Date
}>
type PublishSystemProcedureContext = Pick<SystemProcedureRepository, "publish">
type Context = PublishSystemProcedureContext

/** 楽観lockを使い、手続の新しい変更不能版だけを公開する。 */
export class PublishSystemProcedure {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async run(
    command: PublishSystemProcedureCommand,
  ): Promise<ProcedureDefinitionEntity | "revision_conflict" | InvalidSystemProposalError | Error> {
    if (!Number.isSafeInteger(command.expectedRevision) || command.expectedRevision < 0) {
      return new InvalidSystemProposalError("invalid_shape")
    }
    const definition = ProcedureDefinitionEntity.create({
      key: command.key,
      revision: command.expectedRevision + 1,
      title: command.title,
      category: command.category,
      description: command.description,
      inputSchema: command.inputSchema,
      decisionPolicy: command.decisionPolicy,
      completionOperationKey: command.completionOperationKey,
      createdByAccountId: command.createdByAccountId,
      createdAt: command.createdAt,
    })

    if (definition instanceof InvalidSystemProposalError) return definition
    const persisted = await this.c.publish(definition, command.expectedRevision)

    return persisted === true ? definition : persisted
  }
}
