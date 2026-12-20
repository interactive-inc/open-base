import {
  accidentReportSchema,
  type AccidentReport,
} from "@open-base/core/safety/accident/domain/accident-command"
import { AccidentReportEntity } from "@open-base/core/safety/accident/domain/entities/accident-report.entity"
import type { AccidentRepository } from "@open-base/core/safety/accident/infrastructure/repositories/accident.repository"
import type { AccidentReportRepository } from "@open-base/core/safety/accident/infrastructure/repositories/accident-report.repository"

type Context = Readonly<{
  accidents: Pick<AccidentRepository, "readStates" | "requireRevision">
  reports: Pick<AccidentReportRepository, "load" | "requireRevision" | "save">
}>

/**
 * 労働者死傷病報告を出した記録の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。指す災害の
 * 読んだ版と報告の記録の版が、保存の時にも最新であることを同じバッチで確かめる。
 */
export async function recordAccidentReport(
  c: Context,
  input: AccidentReport,
  key: string,
  context: Readonly<{ today: string }>,
) {
  const command = accidentReportSchema.parse(input)
  const { replay, state } = await c.reports.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((state?.revision ?? 0) !== command.expected_revision) return "catalog_write_conflict"
  const accidents = await c.accidents.readStates(command.accident_ids)
  const report = AccidentReportEntity.change(state?.report ?? null, command, {
    today: context.today,
    accidents: accidents.map((entry) => entry.accident),
  })
  if (typeof report === "string") return report
  const references = accidents.map((entry) =>
    c.accidents.requireRevision(entry.accident.id, entry.revision),
  )
  if (state) references.push(c.reports.requireRevision(command.id, state.revision))
  return c.reports.save(report, key, references)
}
