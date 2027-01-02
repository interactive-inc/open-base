import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import { ProcedureKeyValue } from "@open-base/core/approval/workflow/domain/values/procedure-key.value"
import { InvalidSystemProposalError } from "@open-base/core/approval/workflow/domain/errors"
import { ProposalDigestValue } from "@open-base/core/approval/workflow/domain/values/proposal-digest.value"
import { z } from "zod"

const revisionSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER)

const submissionSchema = z.object({
  id: z.uuid().lowercase(),
  seriesId: z.uuid(),
  version: revisionSchema,
  procedureKey: z.custom<ProcedureKeyValue["value"]>((value) => ProcedureKeyValue.isValid(value)),
  procedureRevision: revisionSchema,
  createdByAccountId: z.custom<AccountIdValue["value"]>((value) => AccountIdValue.isValid(value)),
  /** 前の版。最初の版だけ null にする。 */
  supersedesProposalId: z.uuid().nullable(),
  createdAt: z.date(),
})

type Props = Readonly<
  z.output<typeof submissionSchema> & {
    /** 出した形のままの本文。保存済みの版を読むときも、整え直さない。 */
    bodyJson: string
    digest: ProposalDigestValue["value"]
  }
>

/** 人へ見せる内容と実行する内容を、一つの本文と要約値に固定した提案の版。 */
export class ProposalEntity {
  readonly id: Props["id"]
  readonly seriesId: Props["seriesId"]
  readonly version: Props["version"]
  readonly procedureKey: Props["procedureKey"]
  readonly procedureRevision: Props["procedureRevision"]
  readonly bodyJson: Props["bodyJson"]
  readonly digest: Props["digest"]
  readonly createdByAccountId: Props["createdByAccountId"]
  readonly supersedesProposalId: Props["supersedesProposalId"]
  readonly createdAt: Props["createdAt"]

  constructor(props: Props) {
    this.id = props.id
    this.seriesId = props.seriesId
    this.version = props.version
    this.procedureKey = props.procedureKey
    this.procedureRevision = props.procedureRevision
    this.bodyJson = props.bodyJson
    this.digest = props.digest
    this.createdByAccountId = props.createdByAccountId
    this.supersedesProposalId = props.supersedesProposalId
    this.createdAt = props.createdAt
    Object.freeze(this)
  }

  static async create(
    props: Readonly<{
      id: string
      seriesId: string
      version: number
      procedureKey: string
      procedureRevision: number
      createdByAccountId: string
      supersedesProposalId: string | null
      createdAt: Date
      body: unknown
    }>,
  ): Promise<ProposalEntity | InvalidSystemProposalError> {
    const parsed = submissionSchema.safeParse(props)

    if (
      !parsed.success ||
      (parsed.data.version === 1) !== (parsed.data.supersedesProposalId === null)
    ) {
      return new InvalidSystemProposalError("invalid_shape")
    }

    const digest = await ProposalDigestValue.ofVersion({ ...parsed.data, body: props.body })

    return digest instanceof Error
      ? digest
      : new ProposalEntity({
          ...parsed.data,
          bodyJson: JSON.stringify(props.body),
          digest: digest.value,
        })
  }
}
