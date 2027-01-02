import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { PlanPhaseChangeValue } from "@open-base/core/delivery/plan/domain/values/plan-phase-change.value"
import { PlanPhaseEntity } from "@open-base/core/delivery/plan/domain/entities/plan-phase.entity"
import { PlanGraphValue } from "@open-base/core/delivery/plan/domain/values/plan-graph.value"

const projectId = crypto.randomUUID()

/** 名前から決まる識別子。並びも名前の順になる。 */
const idOf = (name: string) =>
  `00000000-0000-4000-8000-${Array.from(name)
    .map((letter) => (letter.charCodeAt(0) - 96).toString(16).padStart(2, "0"))
    .join("")
    .padEnd(12, "0")}`

function node(
  name: string,
  extra: Readonly<{
    parent?: string
    depends_on?: string[]
    cancelled?: boolean
    starts_on?: string
  }> = {},
) {
  return new PlanPhaseEntity({
    version: new PlanPhaseChangeValue({
      id: idOf(name),
      expected_revision: extra.cancelled ? 1 : 0,
      project_id: projectId,
      parent_id: extra.parent ? idOf(extra.parent) : null,
      kind: "phase",
      name,
      description: "",
      assignee_id: null,
      starts_on: extra.starts_on ?? "2027-04-01",
      ends_on: "2027-05-31",
      depends_on: (extra.depends_on ?? []).map(idOf),
      progress: "not_started",
      action: extra.cancelled ? "cancel" : "register",
      reason: "Plan",
    }),
    depth: extra.parent ? 2 : 1,
  })
}

const chain = [
  node("a"),
  node("b", { depends_on: ["a"] }),
  node("c", { depends_on: ["b"] }),
  node("d", { depends_on: ["a", "c"] }),
]

const isCyclic = (phases: PlanPhaseEntity[], name: string, dependsOn: string[]) =>
  new PlanGraphValue({ phases }).isCyclicWith({
    id: idOf(name),
    depends_on: dependsOn.map(idOf),
  })

test("前の工程から依存をたどって自分に戻れるときだけ循環とする", () => {
  expect(isCyclic(chain, "a", ["d"])).toBe(true)
  expect(isCyclic(chain, "a", ["a"])).toBe(true)
  expect(isCyclic(chain, "b", ["a", "c"])).toBe(true)
  // 枝分かれして合流するだけの依存は循環ではない。
  expect(isCyclic(chain, "e", ["b", "d"])).toBe(false)
  expect(isCyclic(chain, "c", ["a"])).toBe(false)
})

test("変更する工程の古い依存は使わず、新しい依存で判定する", () => {
  // c は b に依存していたが、a だけに付け替えるなら、b が c に依存しても循環しない。
  const changed = [
    ...chain.filter((phase) => phase.id !== idOf("c")),
    node("c", { depends_on: ["a"] }),
  ]

  expect(isCyclic(changed, "b", ["c"])).toBe(false)
  expect(isCyclic(chain, "b", ["c"])).toBe(true)
})

test("まだ無い工程から始まる循環も検出する", () => {
  const phases = [node("a", { depends_on: ["b"] }), node("b", { depends_on: ["c"] })]

  expect(isCyclic(phases, "c", ["a"])).toBe(true)
  expect(isCyclic(phases, "c", [])).toBe(false)
})

test("遅れは後の工程と親の工程へ近い順に伝わり、取り消した工程を通らない", () => {
  const graph = new PlanGraphValue({
    phases: [
      node("design"),
      node("screen", { parent: "design" }),
      node("build", { depends_on: ["design"], starts_on: "2027-05-01" }),
      node("review", { depends_on: ["design"], starts_on: "2027-04-20" }),
      node("drop", { depends_on: ["design"], cancelled: true }),
      node("after", { depends_on: ["drop"] }),
      node("launch", { depends_on: ["build", "review"] }),
    ],
  })
  const affected = (name: string) =>
    graph.affectedByDelayOf(idOf(name)).map((impact) => ({
      name: impact.phase.version.name,
      distance: impact.distance,
      via: impact.via,
      relation: impact.relation,
    }))

  expect(affected("screen")).toEqual([
    { name: "design", distance: 1, via: idOf("screen"), relation: "parent" },
    { name: "review", distance: 2, via: idOf("design"), relation: "dependency" },
    { name: "build", distance: 2, via: idOf("design"), relation: "dependency" },
    { name: "launch", distance: 3, via: idOf("build"), relation: "dependency" },
  ])
  // 親が遅れても子の工程には伝えない。
  expect(affected("design").map((item) => item.name)).not.toContain("screen")
  expect(affected("drop")).toEqual([])
  expect(affected("none")).toEqual([])
})

test("子、後の工程、作業報告の残る工程は消さず、何も指されない工程だけを消す", () => {
  const phases = [
    node("a"),
    node("b", { parent: "a" }),
    node("c", { depends_on: ["a"] }),
    node("d"),
  ]
  const graph = new PlanGraphValue({ phases })

  expect(graph.refuseDeletion(idOf("a"), false)).toMatchObject({
    constructor: ConflictError,
    code: "plan_phase_has_children",
  })
  expect(
    new PlanGraphValue({
      phases: phases.filter((phase) => phase.id !== idOf("b")),
    }).refuseDeletion(idOf("a"), false),
  ).toMatchObject({ constructor: ConflictError, code: "plan_phase_has_dependents" })
  expect(graph.refuseDeletion(idOf("d"), true)).toMatchObject({
    constructor: ConflictError,
    code: "plan_phase_has_reports",
  })
  expect(graph.refuseDeletion(idOf("d"), false)).toBeNull()
  // 葉の工程と、後の工程から指されていない工程は消せる。
  expect(graph.refuseDeletion(idOf("b"), false)).toBeNull()
  expect(graph.refuseDeletion(idOf("c"), false)).toBeNull()
})
