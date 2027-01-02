import { ApplicationError, UnavailableError, UnexpectedError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ReviewSession } from "@open-base/core/review/review/domain/values/review-session.value"
import { ReviewPhaseValue } from "@open-base/core/review/review/domain/values/review-phase.value"
import { ReviewSheetRepository } from "@open-base/core/review/review/infrastructure/repositories/review-sheet.repository"
import { SystemProposals } from "@open-base/core/approval/workflow/interface/queries/system-proposals"
import type { SystemProposalView } from "@open-base/core/approval/workflow/domain/values/system-proposal-view.value"
import { PrepareProcedureDecision } from "@open-base/core/company/procedure/interface/operations/prepare-procedure-decision"
import { RequireSystemCaseAccess } from "@open-base/core/approval/workflow/interface/queries/require-system-case-access"

type Props = Readonly<{
  session: ReviewSession
  cycleId: string | undefined
  limit: number
  offset: number
}>

/** Systemの案件を一度に読む数。 */
const PROPOSALS_PER_READ = 100

/**
 * Systemの担当案件を、評価期間と、今この人が判断できるかで絞った評価シートの一覧。`offset` と `limit` は、絞った後の
 * 並びで数える。
 */
export class ReviewInboxAdapter {
  constructor(private readonly c: Context) {}

  async execute(props: Props) {
    const repository = new ReviewSheetRepository(this.c)
    const end = props.offset + props.limit
    const entries = []

    // 続きがあるかを答えるために、ページの次の一件まで探す。
    for (let read = 0; entries.length <= end; read += PROPOSALS_PER_READ) {
      const pending = await this.proposals().list({
        creatorAccountIds: null,
        actorAccountId: props.session.actor.accountId,
        statuses: ["pending"],
        procedureKey: null,
        createdFrom: null,
        createdTo: null,
        includeCancelled: false,
        sort: "created_at_asc",
        limit: PROPOSALS_PER_READ,
        offset: read,
        at: props.session.now(),
      })

      if (pending instanceof Error) {
        return new UnavailableError("review_inbox_unavailable", undefined, { cause: pending })
      }

      for (const proposal of pending.proposals) {
        if (entries.length > end) {
          break
        }

        const entry = await this.findDecidable(props, proposal)

        if (entry instanceof ApplicationError) {
          return entry
        }

        if (entry !== null) {
          entries.push(entry)
        }
      }

      if (read + PROPOSALS_PER_READ >= pending.total) {
        break
      }
    }

    const data = entries.slice(props.offset, end)
    const changed = await repository.verify(data.flatMap((entry) => entry.guards))

    return changed ?? { data, next_offset: entries.length > end ? end : null }
  }

  /** 案件が今の版を指すシートで、期間が合い、この人が今の段階をまだ判断できるときだけ返す。 */
  private async findDecidable(props: Props, proposal: SystemProposalView) {
    const repository = new ReviewSheetRepository(this.c)
    const payload: unknown = JSON.parse(proposal.bodyJson)

    if (
      typeof payload !== "object" ||
      payload === null ||
      !("sheet_id" in payload) ||
      typeof payload.sheet_id !== "string"
    ) {
      return null
    }

    const sheet = await repository.find(payload.sheet_id)

    if (sheet instanceof ApplicationError) {
      return sheet
    }

    if (
      sheet === null ||
      sheet.approval?.proposal_id !== proposal.proposalId ||
      (props.cycleId !== undefined && sheet.cycleId !== props.cycleId)
    ) {
      return null
    }

    const target = {
      proposal_version: proposal.version,
      proposal_digest: proposal.digest,
      task_key: proposal.currentTaskKey!,
      task_round: proposal.currentTaskRound!,
    }

    // 判断できるかを見る前に固定し、見てから返すまでの間に案件が変われば止める。
    const caseGuard = await new RequireSystemCaseAccess(this.c).prepare({
      caseId: proposal.caseId,
      accountId: props.session.actor.accountId,
      at: props.session.now(),
    })

    if (caseGuard instanceof Error) {
      return new UnavailableError("review_authority_unavailable", undefined, { cause: caseGuard })
    }

    // 却下できるかで見る。次の段階が決まらない申請と、申請者が退職した申請は、承認できなくても却下できる。
    const prepared = await new PrepareProcedureDecision(this.c).execute({
      caseId: proposal.caseId,
      decisionPolicyJson: proposal.decisionPolicyJson,
      actor: props.session.actor,
      action: "reject",
      decisionTarget: {
        proposalVersion: target.proposal_version,
        proposalDigest: target.proposal_digest,
        taskKey: target.task_key,
        taskRound: target.task_round,
      },
      comment: null,
      decidedAt: props.session.now(),
      authoritySubject: null,
    })

    // 読めなかったシートを、判断できないシートとして黙って外さない。
    if (prepared instanceof UnexpectedError) {
      return new UnavailableError("review_inbox_unavailable", undefined, { cause: prepared })
    }

    if (prepared instanceof ApplicationError) {
      return null
    }

    return {
      sheet,
      decision_target: target,
      guards: [
        caseGuard(props.session.now()),
        ...prepared.guards,
        repository.guard(sheet.id, sheet.revision),
      ],
    }
  }

  private proposals() {
    return new SystemProposals(this.c).withVisibility({
      visibleCompletionOperationKeys: ReviewPhaseValue.all().map(
        (phase) => phase.completionOperationKey,
      ),
    })
  }
}
