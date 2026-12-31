import { hasUniqueKeys } from "@open-base/core/lib/utils"

type Section = Readonly<{ key: string; weight: number; requires_score?: boolean }>
type Goal = Readonly<{ id: string; section_key: string; weight: number }>
type Assessment = Readonly<{ goal_id: string; score: number }>
type Props<S extends Section> = Readonly<{
  sections: readonly S[]
  scale: readonly { value: number }[]
  weight_mode?: "section" | "overall"
}>

/** 検査済みの方針の配点。記述のみの区分も提出時の配点には含め、得点の分母からは除く。 */
export class ReviewWeightingValue<S extends Section> {
  private readonly sections
  private readonly scale
  private readonly overall

  constructor(props: Props<S>) {
    this.sections = props.sections
    this.scale = props.scale
    this.overall = props.weight_mode === "overall"
    Object.freeze(this)
  }

  goalError(goals: readonly Goal[], submitted: boolean) {
    if (!hasUniqueKeys(goals, (goal) => goal.id)) {
      return "duplicate_goal"
    }

    if (
      goals.some((goal) => !Number.isInteger(goal.weight) || goal.weight < 1 || goal.weight > 100)
    ) {
      return "invalid_goal_weights"
    }

    const weights = new Map(this.sections.map((section) => [section.key, 0]))
    let total = 0

    for (const goal of goals) {
      const weight = weights.get(goal.section_key)

      if (weight === undefined) {
        return "unknown_evaluation_section"
      }

      weights.set(goal.section_key, weight + goal.weight)
      total += goal.weight
    }

    if (!submitted) {
      return null
    }

    const scored = this.sections.some(
      (section) => section.requires_score !== false && weights.get(section.key) !== 0,
    )

    if (
      !scored ||
      (this.overall
        ? total !== 100
        : this.sections.some((section) => weights.get(section.key) !== 100))
    ) {
      return "goal_weights_must_total_100"
    }

    return null
  }

  /** 採点対象と回答が一対一なら、集計にも使う点数の索引を返す。点の尺度とコメントは呼び出す側が検査する。 */
  scoresByGoal(
    goals: readonly Goal[],
    assessments: readonly Assessment[],
  ): ReadonlyMap<string, number> | null {
    const scored = new Set(
      this.sections
        .filter((section) => section.requires_score !== false)
        .map((section) => section.key),
    )

    const scores = new Map(assessments.map((assessment) => [assessment.goal_id, assessment.score]))

    if (scores.size !== assessments.length) {
      return null
    }

    let expected = 0

    for (const goal of goals) {
      if (!scored.has(goal.section_key)) {
        continue
      }

      if (!scores.has(goal.id)) {
        return null
      }

      expected++
    }

    return scores.size === expected ? scores : null
  }

  /** 提出条件を満たした目標と scoresByGoal の結果を使う。整数で合計してから割り、丸めの境界を保つ。 */
  summarize(goals: readonly Goal[], scores: ReadonlyMap<string, number>) {
    const totals = new Map<string, { weight: number; points: number }>()

    for (const goal of goals) {
      const score = scores.get(goal.id)

      if (score === undefined) {
        continue
      }

      const subtotal = totals.get(goal.section_key) ?? { weight: 0, points: 0 }

      subtotal.weight += goal.weight
      subtotal.points += score * goal.weight
      totals.set(goal.section_key, subtotal)
    }

    let weighted = 0
    let weight = 0

    const sections = this.sections.map((section) => {
      const subtotal = totals.get(section.key)

      if (!subtotal || section.requires_score === false) {
        return { ...section, weighted_score: 0 }
      }

      const factor = this.overall ? 1 : section.weight

      weighted += subtotal.points * factor
      weight += subtotal.weight * factor

      return { ...section, weighted_score: subtotal.points / subtotal.weight }
    })

    const minimum = this.scale[0]!.value
    const maximum = this.scale.at(-1)!.value

    if (weight <= 0 || maximum <= minimum || !Number.isSafeInteger(weighted)) {
      throw new RangeError("Invalid scoring weights or scale")
    }

    return {
      weighted_score: Math.round((weighted * 10000) / weight) / 10000,
      normalized_score:
        Math.round(((weighted - minimum * weight) * 10000) / (weight * (maximum - minimum))) / 100,
      sections,
    }
  }
}
