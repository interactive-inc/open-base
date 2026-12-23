import { expect, test } from "vitest"
import {
  inspectHttpRoot,
  inspectSingleRole,
  inspectBorrowedShapes,
  inspectDeps,
  inspectExecuteProps,
  inspectBusinessPorts,
  inspectInterfaceRoot,
  inspectFailureCodes,
  inspectRelays,
  inspectPointlessAliases,
  inspectUnusedTypes,
} from "./check-code-structure"

test("処理を二つ公開するファイルを断り、添えた型、定数、スキーマと多重定義は許す", () => {
  const mixed = "export function a() {}\nexport class B {}"
  expect(inspectSingleRole("a.ts", mixed)).toHaveLength(1)
  expect(
    inspectSingleRole("a.ts", "export const a = () => 1\nexport const b = () => 2"),
  ).toHaveLength(1)
  const single = `export type A = string
export const LIMIT = 1
export function a(value: string): string
export function a(value: number): number
export function a(value: unknown) { return value }
function hidden() {}`
  expect(inspectSingleRole("a.ts", single)).toEqual([])
  expect(inspectSingleRole("errors.ts", mixed)).toEqual([])
})

test("HTTPの合成の直下には、登録した共通の部品だけを置く", () => {
  expect(inspectHttpRoot(["api/http/factory.ts"])).toEqual([])
  expect(inspectHttpRoot(["api/http/example-references.ts"])).toHaveLength(1)
})

test("引数の型の公開と、domainの外でのクラスのschemaの利用を拒否する", () => {
  const value = "/contexts/a/b/domain/values/order.value.ts"
  const route = "/routes/orders.ts"
  const imported = 'import { OrderValue } from "@open-base/core/a/b/domain/values/order.value"\n'
  expect(inspectBorrowedShapes(value, "type Props = {}\nexport type Command = Props")).toHaveLength(
    1,
  )
  expect(
    inspectBorrowedShapes(value, "type Props = {}\nexport type Command = Readonly<Props>"),
  ).toHaveLength(1)
  expect(inspectBorrowedShapes(value, "type Props = {}")).toEqual([])
  expect(inspectBorrowedShapes(route, `${imported}use(OrderValue.schema)`)).toHaveLength(1)
  expect(inspectBorrowedShapes(route, `${imported}new OrderValue({})`)).toEqual([])
})

test("executeは props: Props を一つだけ受け取る", () => {
  const inspect = (parameters: string) =>
    inspectExecuteProps("a.ts", `class A { async execute(${parameters}) {} }`)
  for (const allowed of ["", "props: Props", "props: Props<T>"]) {
    expect(inspect(allowed)).toEqual([])
  }
  for (const rejected of [
    "id: string",
    "input: Props",
    "props: { id: string }",
    "props: Props, at: Date",
  ]) {
    expect(inspect(rejected)).toHaveLength(1)
  }
})

test("Depsにはモジュールだけを並べる", () => {
  const inspect = (deps: string) =>
    inspectDeps(
      "a.ts",
      `import type { Actor } from "@open-base/core/a/b/domain/values/actor.value"\ntype Local = {}\ntype Deps = ${deps}`,
    )
  expect(inspect("Readonly<{ orders: OrderRepository; approval: VerifyApproval }>")).toEqual([])
  for (const rejected of [
    "Readonly<{ today: string }>",
    "Readonly<{ now: Date }>",
    "Readonly<{ actor: Actor }>",
    "Readonly<{ checks: Local }>",
    "Readonly<{ checks: Checks<WriteEffect> }>",
    "Readonly<{ find: (id: string) => boolean }>",
    "Readonly<{ find(id: string): boolean }>",
    "Readonly<{ reader: Readonly<{ find: () => void }> }>",
    "Readonly<{ orders: OrderRepository }> & Checks",
  ]) {
    expect(inspect(rejected)).toHaveLength(1)
  }
})

test("使われていない型の公開を拒否する", () => {
  const order = { file: "order.ts", text: "export type Order = string\ntype Hidden = number" }
  const user = (text: string) => [{ file: "user.ts", text }]
  expect(inspectUnusedTypes([order], user(""))).toHaveLength(1)
  expect(inspectUnusedTypes([order], user('import type { Order } from "@/a/order"'))).toEqual([])
  expect(inspectUnusedTypes([order], user('import type { Order } from "@/a/other"'))).toHaveLength(
    1,
  )
  expect(inspectUnusedTypes([order], user('type A = import("./order").Order'))).toEqual([])
})

test("Coreのinterfaceの直下に入力の形を置かない", () => {
  expect(inspectInterfaceRoot(["/contexts/a/b/interface/order-input.ts"])).toHaveLength(1)
  expect(inspectInterfaceRoot(["/contexts/a/b/interface/queries/read-order.ts"])).toEqual([])
})

test("業務の間にportsを挟まず、SystemとCompanyの接続点は許す", () => {
  const port = (path: string) => inspectBusinessPorts([`/contexts/${path}`])
  expect(port("commerce/order/interface/ports/order-references.ts")).toHaveLength(1)
  expect(port("system/attachment/interface/ports/scanner.ts")).toEqual([])
  expect(port("company/workforce/interface/ports/read.ts")).toEqual([])
  expect(port("commerce/order/interface/queries/read-order.ts")).toEqual([])
})

test("interface で別の層のクラスに名前を付け直すだけの公開を断る", () => {
  const file = "/contexts/system/workflow/interface/operations/a.ts"
  expect(inspectRelays(file, "export const OpenA = A")).toHaveLength(1)
  expect(
    inspectRelays(file, "export const OpenA: new (c: Context) => { find: A['find'] } = A"),
  ).toHaveLength(1)
  expect(inspectRelays(file, 'export { A } from "./b"')).toHaveLength(1)
  expect(inspectRelays(file, "export class A {}\nexport const LIMIT = 1")).toEqual([])
  expect(inspectRelays("/contexts/system/workflow/lib/a.ts", "export const B = A")).toEqual([])
})

test("一つの符号を違う型で返すことと、型に合わない符号の終わり方を断る", () => {
  const source = (file: string, text: string) => ({ file, text })
  const missing = source("a.ts", 'new NotFoundError("asset_not_found", undefined, { cause })')
  const unusable = source("b.ts", 'new ConflictError("asset_unavailable")')
  expect(inspectFailureCodes([missing, unusable, unusable])).toEqual([])
  expect(
    inspectFailureCodes([unusable, source("c.ts", 'new ForbiddenError("asset_unavailable")')]),
  ).toHaveLength(2)
  expect(
    inspectFailureCodes([source("c.ts", 'new NotFoundError("asset_unavailable")')]),
  ).toHaveLength(1)
  expect(
    inspectFailureCodes([source("c.ts", 'new ConflictError("無い", "asset_not_found")')]),
  ).toHaveLength(1)
  const conflict = source("d.ts", 'new CompanyConflictError("古い版です", "action_stale")')
  const invalid = source(
    "e.ts",
    'new CompanyApplicationValidationError("action_stale", "不正です")',
  )
  expect(inspectFailureCodes([conflict, conflict])).toEqual([])
  expect(inspectFailureCodes([conflict, invalid])).toHaveLength(2)
})

test("項目を変数へ移すだけの行を断り、計算した値と内側の関数で使う変数は許す", () => {
  const inspect = (body: string) =>
    inspectPointlessAliases("a.ts", `function run(props: Props) {\n${body}\n}`)
  expect(inspect("const scope = props.scope\nreturn scope")).toHaveLength(1)
  expect(inspect("const unit = props.scope.unit\nreturn unit")).toHaveLength(1)
  expect(inspect("const replay = loaded.replay\nreturn replay")).toHaveLength(1)
  expect(inspect("const db = this.db\nreturn rows.map((row) => row.db)\n")).toHaveLength(1)
  expect(inspect("const active = props.status === 'active'\nreturn active")).toEqual([])
  expect(inspect("const data = parsed.result\nreturn data")).toEqual([])
  expect(
    inspect(
      "const zone = props.zone\nif (!zone) { return null }\nreturn (at: Date) => toDate(at, zone)",
    ),
  ).toEqual([])
})
