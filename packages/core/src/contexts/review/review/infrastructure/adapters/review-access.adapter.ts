import {
  ApplicationError,
  ForbiddenError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ReviewSession } from "@open-base/core/review/review/domain/values/review-session.value"
import type { ReviewSheetEntity } from "@open-base/core/review/review/domain/entities/review-sheet.entity"
import { RequireSystemCaseAccess } from "@open-base/core/approval/workflow/interface/queries/require-system-case-access"
import { ReviewReadAuthorityAdapter } from "@open-base/core/review/review/infrastructure/adapters/review-read-authority.adapter"

/** 評価シートを今も読める人かを確かめる。権限の多さで判断資格を補完しない。 */
export class ReviewAccessAdapter {
  constructor(private readonly c: Context) {}

  /** 今もシートを読めることを確かめる文を返す。操作する人の権限と在籍の確かめは、入口が渡した文が受け持つ。 */
  async read(
    session: ReviewSession,
    sheet: ReviewSheetEntity,
  ): Promise<ReadonlyArray<D1PreparedStatement> | ApplicationError> {
    if (!session.actor.permissions.has("review:read")) {
      return new ForbiddenError("permission_required")
    }

    const guards: D1PreparedStatement[] = []

    if (sheet.approval !== null) {
      const guard = await new RequireSystemCaseAccess(this.c).prepare({
        caseId: sheet.approval.case_id,
        accountId: session.actor.accountId,
        at: session.now(),
      })

      if (guard instanceof Error) {
        return new UnavailableError("review_authority_unavailable", undefined, { cause: guard })
      }

      guards.push(guard(session.now()))
    }

    if (
      sheet.ownerAccountId === session.actor.accountId ||
      session.actor.permissions.has("review:read:all")
    ) {
      return guards
    }

    const authority = await new ReviewReadAuthorityAdapter(this.c).prepare(session, sheet)

    return authority instanceof ApplicationError ? authority : [...guards, ...authority]
  }

  /**
   * 同じ冪等キーの再送で前の結果を返す前に、呼んだ人が今もシートを読めるかを確かめる。読めなければ前の結果を返さず、
   * シートが無いものとして答える。前に送ったときに読めても、権限、在籍、判断の資格、委任を失った後の再送では中身を
   * 渡さない。返すのは読めたシートと、結果を返すのと同じ時点で確かめる文。
   */
  async revealReplay(session: ReviewSession, sheet: ReviewSheetEntity | null) {
    if (sheet === null) {
      return new NotFoundError("sheet_not_found")
    }

    const guards = await this.read(session, sheet)

    if (guards instanceof ForbiddenError) {
      return new NotFoundError("sheet_not_found", undefined, { cause: guards })
    }

    return guards instanceof ApplicationError ? guards : { sheet, guards }
  }
}
