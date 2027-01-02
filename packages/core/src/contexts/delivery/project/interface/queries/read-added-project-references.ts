import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApplicationError } from "@open-base/core/lib/errors"
import type { ClientProjectChangeValue } from "@open-base/core/delivery/project/domain/values/client-project-change.value"
import { ClientProjectRepository } from "@open-base/core/delivery/project/infrastructure/repositories/client-project.repository"

type Props = Readonly<{
  command: ClientProjectChangeValue
  key: string
}>

/**
 * 保存しようとする版が新しく指す参照を読む。入口が、参照先を読む権限の確認と外部台帳への問い合わせを、要るときだけ行う
 * ために使う。保存済みの版の再送と、版の合わない変更では空を返し、断る理由はユースケースが返す。
 */
export class ReadAddedProjectReferences {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const repository = new ClientProjectRepository(this.c)

    const none = {
      members: [],
      customerId: null,
      offeringId: null,
      opportunityId: null,
      objective: null,
      allocation: null,
    }

    if (await repository.replay(props.key, props.command)) {
      return none
    }

    const previous = await repository.load(props.command)

    return previous instanceof ApplicationError
      ? none
      : props.command.referencesAddedTo(previous?.version ?? null)
  }
}
