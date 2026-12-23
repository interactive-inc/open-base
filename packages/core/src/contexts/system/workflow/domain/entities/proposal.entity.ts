import { ProcedureKeyValue } from "@open-base/core/system/workflow/domain/values/procedure-key.value"
import type { AccountId } from "@open-base/core/system/identity/domain/values/account-id.value"
import { InvalidSystemProposalError } from "@open-base/core/system/workflow/domain/errors"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/proposal-digest.value"
import { z } from "zod"

const zAccountId = z.uuid().brand<"AccountId">()

const propsSchema = z
  .object({
    id: z.uuid().brand<"ProposalId">(),
    seriesId: z.uuid().brand<"ProposalSeriesId">(),
    version: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    procedureKey: z.custom<ProcedureKeyValue["value"]>((value) => ProcedureKeyValue.isValid(value)),
    procedureRevision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    bodyJson: z.string().min(1).max(1_000_000),
    digest: z.custom<ProposalDigestValue["value"]>((value) => ProposalDigestValue.isValid(value)),
    createdByAccountId: zAccountId,
    supersedesProposalId: z.uuid().brand<"ProposalId">().nullable(),
    createdAt: z.date(),
  })
  .strict()

type Props = z.output<typeof propsSchema>

/** 人間へ提示する内容と実行内容を同じcanonical JSONとdigestへ固定する提案版。 */
export class ProposalEntity {
  readonly id: Props["id"]
  readonly seriesId: Props["seriesId"]
  readonly version: number
  readonly procedureKey: ProcedureKeyValue["value"]
  readonly procedureRevision: number
  readonly bodyJson: string
  readonly digest: ProposalDigestValue["value"]
  readonly createdByAccountId: AccountId
  readonly supersedesProposalId: Props["supersedesProposalId"]
  readonly #createdAtEpochMilliseconds: number

  private constructor(props: Props) {
    this.id = props.id
    this.seriesId = props.seriesId
    this.version = props.version
    this.procedureKey = props.procedureKey
    this.procedureRevision = props.procedureRevision
    this.bodyJson = props.bodyJson
    this.digest = props.digest
    this.createdByAccountId = props.createdByAccountId
    this.supersedesProposalId = props.supersedesProposalId
    this.#createdAtEpochMilliseconds = props.createdAt.getTime()
    Object.freeze(this)
  }

  static async create(input: {
    id: string
    seriesId: string
    version: number
    procedureKey: string
    procedureRevision: number
    body: unknown
    createdByAccountId: AccountId
    supersedesProposalId: string | null
    createdAt: Date
  }): Promise<ProposalEntity | InvalidSystemProposalError> {
    const body = CanonicalSystemJsonValue.create(input.body)

    if (body instanceof InvalidSystemProposalError) {
      return body
    }

    const digest = await ProposalDigestValue.create(body)

    const parsed = propsSchema.safeParse({
      id: input.id,
      seriesId: input.seriesId,
      version: input.version,
      procedureKey: input.procedureKey,
      procedureRevision: input.procedureRevision,
      bodyJson: body.toString(),
      digest: digest.value,
      createdByAccountId: input.createdByAccountId,
      supersedesProposalId: input.supersedesProposalId,
      createdAt: input.createdAt,
    })

    if (!parsed.success) {
      return new InvalidSystemProposalError("invalid_shape")
    }

    if (!Number.isFinite(parsed.data.createdAt.getTime())) {
      return new InvalidSystemProposalError("invalid_chronology")
    }

    return new ProposalEntity(parsed.data)
  }

  static async restore(input: unknown): Promise<ProposalEntity | InvalidSystemProposalError> {
    const parsed = propsSchema.safeParse(input)

    if (!parsed.success) {
      return new InvalidSystemProposalError("invalid_shape")
    }

    let body: unknown

    try {
      body = JSON.parse(parsed.data.bodyJson)
    } catch (cause) {
      return new InvalidSystemProposalError("invalid_json", { cause })
    }

    const canonical = CanonicalSystemJsonValue.create(body)

    if (
      canonical instanceof InvalidSystemProposalError ||
      canonical.toString() !== parsed.data.bodyJson
    ) {
      return new InvalidSystemProposalError("invalid_json")
    }

    const digest = await ProposalDigestValue.create(canonical)

    if (digest.value !== parsed.data.digest) {
      return new InvalidSystemProposalError("digest_mismatch")
    }

    if (!Number.isFinite(parsed.data.createdAt.getTime())) {
      return new InvalidSystemProposalError("invalid_chronology")
    }

    return new ProposalEntity(parsed.data)
  }

  get createdAt(): Date {
    return new Date(this.#createdAtEpochMilliseconds)
  }
}
