import ts from "typescript"
import { expect, test } from "vitest"
import { findImportCycles, findUnusedDeclarations, reach } from "./check-unused-code"

const program = (files: Readonly<Record<string, string>>) => {
  const options: ts.CompilerOptions = { target: ts.ScriptTarget.ESNext, noLib: true, noEmit: true }
  const host = ts.createCompilerHost(options)
  host.getSourceFile = (file, target) => {
    const text = files[file]
    return text === undefined ? undefined : ts.createSourceFile(file, text, target, true)
  }
  host.fileExists = (file) => file in files
  host.resolveModuleNameLiterals = (literals) =>
    literals.map(({ text }) => ({
      resolvedModule: { resolvedFileName: text, extension: ts.Extension.Ts },
    }))
  return ts.createProgram(Object.keys(files), options, host)
}

const unused = (files: Readonly<Record<string, string>>) =>
  findUnusedDeclarations(program(files), new Set(Object.keys(files))).map(({ name }) => name)

test("起点からimportをたどれるファイルだけを使っているとみなす", () => {
  const modules = new Map(
    [
      { file: "/entry.ts", imports: new Set(["/a.ts"]) },
      { file: "/a.ts", imports: new Set(["/entry.ts"]) },
      { file: "/b.ts", imports: new Set(["/a.ts"]) },
    ].map((module) => [module.file, module]),
  )
  expect([...reach(modules, ["/entry.ts"])].toSorted()).toEqual(["/a.ts", "/entry.ts"])
})

test("ほかから使われない公開の宣言を見つける", () => {
  expect(
    unused({
      "/entry.ts": 'import { used } from "/a.ts"\nused()',
      "/a.ts": "export function used() {}\nexport function dead() {}\nexport type Dead = 1",
    }),
  ).toEqual(["dead", "Dead"])
})

test("動的importと名前空間のimportは全ての宣言を使うとみなす", () => {
  expect(
    unused({
      "/entry.ts": 'import * as a from "/a.ts"\nconst b = import("/b.ts")',
      "/a.ts": "export const one = 1",
      "/b.ts": "export const two = 2",
    }),
  ).toEqual([])
})

test("呼ばれないメソッドは、同じ名前の別のメソッドが呼ばれていても見つける", () => {
  expect(
    unused({
      "/entry.ts": 'import { A, B } from "/a.ts"\nnew A().read()\nnew B()',
      "/a.ts": "export class A { read() {} }\nexport class B { read() { this.read() } }",
    }),
  ).toEqual(["B.read"])
})

test("共通の依存先や試験からの参照を除き、本体を循環する経路だけを返す", () => {
  const imports = { a: ["b", "c"], b: ["c"], c: ["b"], x: ["x"], test: ["test", "a"] }
  const modules = new Map(
    Object.entries(imports).map(([file, paths]) => [file, { file, imports: new Set(paths) }]),
  )
  expect(findImportCycles(modules, ["a", "b", "c", "x"])).toEqual([
    ["b", "c", "b"],
    ["x", "x"],
  ])
})
