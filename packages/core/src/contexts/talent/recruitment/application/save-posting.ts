import {
  postingCommandSchema,
  type PostingCommand,
} from "@open-base/core/talent/recruitment/domain/posting-command"
import { PostingEntity } from "@open-base/core/talent/recruitment/domain/entities/posting.entity"
import type { PostingRepository } from "@open-base/core/talent/recruitment/infrastructure/repositories/posting.repository"

type Context = Readonly<{
  repository: Pick<PostingRepository, "load" | "save">
  employeeId: string
  /** 選考に関わる人が全員、在籍しているか。 */
  active: (employeeIds: string[]) => Promise<boolean>
}>

/**
 * 求人の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 選考に関わる人は在籍している従業員に限り、変える人自身がその一人でなければならない。
 */
export async function savePosting(c: Context, input: PostingCommand, key: string) {
  const command = postingCommandSchema.parse(input)
  const { replay, latest } = await c.repository.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const posting = PostingEntity.change(latest, command, c.employeeId)
  if (typeof posting === "string") return posting
  if (command.status === "open" && !(await c.active(command.selectors)))
    return "recruitment_selector_unavailable"
  return c.repository.save(posting, key)
}
