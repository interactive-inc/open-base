import { expect, test } from "vitest"
import {
  inspectHttpRoot,
  inspectExports,
  inspectPublicSchemas,
  inspectStaticBags,
  inspectBorrowedShapes,
  inspectDeps,
  inspectExecuteProps,
  inspectBusinessPorts,
  inspectInterfaceRoot,
  inspectFailureCodes,
  inspectRelays,
  inspectPointlessAliases,
  inspectUnusedTypes,
  inspectBrands,
  inspectSystemPermissions,
  inspectUuidCase,
} from "./check-code-structure"

const owned = "/packages/core/src/contexts/a/b/domain/values/order.value.ts"

test("ファイルの目的に添えた型、定数、スキーマの公開を断り、多重定義は一つに数える", () => {
  const input = "/apps/web/src/api/http/a/order-input.ts"
  for (const extra of ["type A = string", "const LIMIT = 1", "const schema = z.string()"]) {
    expect(inspectExports(owned, `export ${extra}\nexport class Order {}`)).toHaveLength(1)
    expect(inspectExports(owned, `${extra}\nexport class Order {}`)).toEqual([])
  }
  const overloaded = `export function a(value: string): string
export function a(value: number): number
export function a(value: unknown) { return value }`
  expect(inspectExports(input, overloaded)).toEqual([])
  expect(inspectExports(input, "export const a = 1, b = 2")).toHaveLength(1)
  expect(inspectExports(input, 'export const a = 1\nexport { b } from "./b"')).toHaveLength(1)
})

test("業務の中ではクラスか一つの型だけを公開でき、名前を並べるファイルは数えない", () => {
  expect(inspectExports(owned, "export type Order = string")).toEqual([])
  for (const text of [
    "export const orderRules = Object.freeze({})",
    "export const orderSchema = z.string()",
    "export function totalOf() {}",
    "export default 1",
  ]) {
    expect(inspectExports(owned, text)).toHaveLength(1)
  }
  const listing = "export class A {}\nexport class B {}"
  for (const path of [
    "contexts/a/b/domain/errors.ts",
    "contexts/a/b/permissions.ts",
    "lib/utils.ts",
  ]) {
    expect(inspectExports(`/packages/core/src/${path}`, listing)).toEqual([])
  }
  expect(
    inspectExports("/packages/core/src/contexts/a/b/interface/queries/utils.ts", listing),
  ).toHaveLength(1)
})

test("クラスの静的な項目でのスキーマの公開を断る", () => {
  const inspect = (member: string) => inspectPublicSchemas(owned, `export class A { ${member} }`)
  expect(inspect("static readonly schema = build()")).toHaveLength(1)
  expect(inspect("static readonly id = z.uuid()")).toHaveLength(1)
  expect(inspect("private static readonly schema = z.uuid()")).toEqual([])
  expect(inspect("static readonly LIMIT = 1")).toEqual([])
})

test("静的なメンバーだけのクラスを断り、値を持つクラスの静的なメソッドは許す", () => {
  const inspect = (members: string) => inspectStaticBags(owned, `export class A { ${members} }`)
  expect(inspect("static total() {}")).toHaveLength(1)
  expect(inspect("static total() {} private static readonly LIMIT = 1")).toHaveLength(1)
  expect(inspect("readonly id = 1; static of() {}")).toEqual([])
  expect(inspectStaticBags(owned, "export class A extends Error {}")).toEqual([])
})

test("HTTPの合成の直下には、登録した共通の部品だけを置く", () => {
  expect(inspectHttpRoot(["api/http/factory.ts"])).toEqual([])
  expect(inspectHttpRoot(["api/http/example-references.ts"])).toHaveLength(1)
})

test("入口のUUIDは小文字に限り、新しい識別子を作る呼び出しは数えない", () => {
  for (const text of ["z.uuid()", "z.uuid().optional()", "z.string().uuid()", "z\n  .uuid()"]) {
    expect(inspectUuidCase("a.ts", text)).toHaveLength(1)
  }
  for (const text of ["z.uuid().lowercase()", "z\n  .uuid()\n  .lowercase()", "c.var.uuid()"]) {
    expect(inspectUuidCase("a.ts", text)).toEqual([])
  }
})

test("確かめた文字列の目印は、domain/values の一つのファイルだけが付けられる", () => {
  const text = 'z.uuid().brand<"OrderId">()'
  const other = "/packages/core/src/contexts/a/b/domain/values/order-id.value.ts"
  expect(inspectBrands([{ file: owned, text: `${text}\n${text}` }])).toEqual([])
  expect(inspectBrands([{ file: owned, text: 'type Id = string & $brand<"OrderId">' }])).toEqual([])
  expect(inspectBrands([{ file: "/apps/web/src/routes/orders.ts", text }])).toHaveLength(1)
  expect(
    inspectBrands([
      { file: owned, text },
      { file: other, text },
    ]),
  ).toHaveLength(1)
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
  expect(port("sales/order/interface/ports/order-references.ts")).toHaveLength(1)
  expect(port("attachment/attachment/interface/ports/scanner.ts")).toEqual([])
  expect(port("company/workforce/interface/ports/read.ts")).toEqual([])
  expect(port("sales/order/interface/queries/read-order.ts")).toEqual([])
})

test("interface で別の層のクラスに名前を付け直すだけの公開を断る", () => {
  const file = "/contexts/approval/workflow/interface/operations/a.ts"
  expect(inspectRelays(file, "export const OpenA = A")).toHaveLength(1)
  expect(
    inspectRelays(file, "export const OpenA: new (c: Context) => { find: A['find'] } = A"),
  ).toHaveLength(1)
  expect(inspectRelays(file, 'export { A } from "./b"')).toHaveLength(1)
  expect(inspectRelays(file, "export class A {}\nexport const LIMIT = 1")).toEqual([])
  expect(inspectRelays("/contexts/approval/workflow/lib/a.ts", "export const B = A")).toEqual([])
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

test("Systemに求める権限の名前が一覧に無ければ断り、ほかの用途の名前は見ない", () => {
  const inspect = (permissions: string, query = "new AuthorizeHumanOperation(c)") =>
    inspectSystemPermissions("a.ts", `await ${query}.execute({ ${permissions}, now })`)
  expect(inspect('permissions: ["employee:lifecycle:apply", "system:admin"]')).toEqual([])
  expect(inspect('permissions: ["system:admin", "employee:write"]')).toHaveLength(1)
  expect(
    inspect('permissions: ["employee:write"]', "new AuthorizeMachineOperation(c)"),
  ).toHaveLength(1)
  expect(
    inspect('permissions: mode === "own" ? ["system:admin"] : ["employee:write"]'),
  ).toHaveLength(1)
  expect(inspect("permissions: [permission]")).toEqual([])
  expect(inspect('permissions: ["employee:write"]', "CompanyActorValue")).toEqual([])
  const typed = "type Props = { permissions: ReadonlyArray<string>\n now: Date }"
  expect(
    inspectSystemPermissions("a.ts", `${typed}\nnew AuthorizeHumanOperation(c)\nrow["name"]`),
  ).toEqual([])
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
