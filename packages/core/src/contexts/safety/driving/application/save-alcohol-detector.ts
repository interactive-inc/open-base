import {
  alcoholDetectorSchema,
  type AlcoholDetector,
} from "@open-base/core/safety/driving/domain/driving-command"
import { AlcoholDetectorEntity } from "@open-base/core/safety/driving/domain/entities/alcohol-detector.entity"
import type { AlcoholDetectorRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-detector.repository"

type Context = Readonly<{
  detectors: Pick<AlcoholDetectorRepository, "load" | "requireRevision" | "save">
}>

/**
 * アルコール検知器の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。読んだ版が保存の時にも
 * 最新であることを同じバッチで確かめる。
 */
export async function saveAlcoholDetector(c: Context, input: AlcoholDetector, key: string) {
  const command = alcoholDetectorSchema.parse(input)
  const { replay, state } = await c.detectors.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((state?.revision ?? 0) !== command.expected_revision) return "catalog_write_conflict"
  const detector = AlcoholDetectorEntity.change(state?.detector ?? null, command)
  if (typeof detector === "string") return detector
  const references: D1PreparedStatement[] = []
  if (state) references.push(c.detectors.requireRevision(command.id, state.revision))
  return c.detectors.save(detector, key, references)
}
