import type { SystemProcedureRepository } from "@open-base/core/system/workflow/infrastructure/repositories/workflow/system-procedure.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { InvalidSystemProposalError } from "@open-base/core/system/workflow/domain/errors"
import { ProcedureDefinitionEntity } from "@open-base/core/system/workflow/domain/entities/procedure-definition.entity"

type Props = Readonly<{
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

export type PublishSystemProcedureCommand = Props
type Deps = Readonly<{
  systemProcedureRepository: SystemProcedureRepository
}>

/** 楽観lockを使い、手続の新しい変更不能版だけを公開する。 */
export class PublishSystemProcedure {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<ProcedureDefinitionEntity | "revision_conflict" | InvalidSystemProposalError | Error> {
    if (!Number.isSafeInteger(props.expectedRevision) || props.expectedRevision < 0) {
      return new InvalidSystemProposalError("invalid_shape")
    }
    const definition = ProcedureDefinitionEntity.create({
      key: props.key,
      revision: props.expectedRevision + 1,
      title: props.title,
      category: props.category,
      description: props.description,
      inputSchema: props.inputSchema,
      decisionPolicy: props.decisionPolicy,
      completionOperationKey: props.completionOperationKey,
      createdByAccountId: props.createdByAccountId,
      createdAt: props.createdAt,
    })

    if (definition instanceof InvalidSystemProposalError) return definition
    const persisted = await this.deps.systemProcedureRepository.publish(
      {},
      definition,
      props.expectedRevision,
    )

    return persisted === true ? definition : persisted
  }
}
