import { globSync, readFileSync } from "node:fs"
import { basename, relative, resolve } from "node:path"
import process from "node:process"
import ts from "typescript"
import { contextsRoot, coreRoot, webRoot } from "./ownership"

const packageRoot = resolve(coreRoot, "..")
const repositoryRoot = resolve(packageRoot, "../..")

/**
 * ファイルの役割と、ユースケースの失敗の返し方を検査する。
 *
 * - 一つのファイルが公開する処理（関数とクラス）は一つにする。その処理の型、定数、スキーマは添えてよい。
 * - ユースケースは失敗を `lib/errors` の `ApplicationError` か所有者の Error で返し、文字列では返さない。
 */
export type StructureViolation = Readonly<{ file: string; reason: string }>

/** 小さなデータ変換を並べるファイル。関数ごとの直接のテストは context-structure.test.ts が求める。 */
const isCollection = (file: string) => /^(?:errors|utils)\.ts$/.test(basename(file))

/** ファイルが公開する処理（関数とクラス）の名前。型、定数、スキーマは数えない。多重定義は一つに数える。 */
export function exportedOperations(source: ts.SourceFile): string[] {
  const names = new Set<string>()
  for (const statement of source.statements) {
    if (
      !ts.canHaveModifiers(statement) ||
      !ts.getModifiers(statement)?.some((it) => it.kind === ts.SyntaxKind.ExportKeyword)
    )
      continue
    if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement))
      names.add(statement.name?.text ?? "default")
    if (!ts.isVariableStatement(statement)) continue
    for (const declaration of statement.declarationList.declarations) {
      const value = declaration.initializer
      if (value && (ts.isArrowFunction(value) || ts.isFunctionExpression(value)))
        names.add(declaration.name.getText(source))
    }
  }
  return [...names]
}

export function inspectSingleRole(file: string, text: string): StructureViolation[] {
  if (isCollection(file)) return []
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const names = exportedOperations(source)
  if (names.length <= 1) return []
  return [{ file, reason: `一つのファイルが複数の処理を公開しています: ${names.join(", ")}` }]
}

/** `execute` の戻り値の型に、文字列そのものが含まれるユースケースを探す。 */
export function inspectUseCaseFailures(program: ts.Program, file: string): StructureViolation[] {
  const source = program.getSourceFile(file)
  if (!source) return []
  const checker = program.getTypeChecker()
  const violations: StructureViolation[] = []
  for (const statement of source.statements) {
    if (!ts.isClassDeclaration(statement)) continue
    for (const member of statement.members) {
      if (!ts.isMethodDeclaration(member) || member.name.getText() !== "execute") continue
      const signature = checker.getSignatureFromDeclaration(member)
      if (!signature) continue
      const result = checker.getAwaitedType(checker.getReturnTypeOfSignature(signature))
      const variants = result?.isUnion() ? result.types : result ? [result] : []
      const strings = variants.filter((type) => type.flags & ts.TypeFlags.StringLike)
      if (strings.length > 0)
        violations.push({
          file,
          reason: `ユースケースが文字列を返しています。失敗は lib/errors の Error で返してください: ${strings
            .map((type) => checker.typeToString(type))
            .join(", ")}`,
        })
    }
  }
  return violations
}

/** api/http 直下に置ける、どの業務にも属さない部品。業務の合成は分類のディレクトリに置く。 */
const HTTP_ROOT_FILES = new Set([
  "catalog-heads-migration.d1.test.ts",
  "catalog-query.schema.ts",
  "create-route-app.ts",
  "factory.ts",
  "lazy-route-handlers.ts",
  "linked-catalog-query.schema.ts",
  "require-extension-access.ts",
  "verify-approval.ts",
])

export function inspectHttpRoot(files: readonly string[]): StructureViolation[] {
  return files
    .filter((file) => !HTTP_ROOT_FILES.has(basename(file)))
    .map((file) => ({
      file,
      reason:
        "api/http の直下には置けません。業務の分類か、認証などの役割のディレクトリに置いてください",
    }))
}

function productionFiles(pattern: string, root: string): string[] {
  return globSync(pattern, { cwd: root })
    .map((file) => resolve(root, file))
    .filter((file) => !/\.test(?:-support)?\.ts$|\/tests\//.test(file))
}

/** 対象のファイル。routes はHTTP methodを、DBのschemaと関連は表を並べて公開するので除く。 */
function singleRoleFiles(): string[] {
  return [
    ...productionFiles("**/*.ts", contextsRoot),
    ...productionFiles("lib/**/*.ts", coreRoot),
    ...["api", "lib", "mcp", "worker"].flatMap((directory) =>
      productionFiles(`${directory}/**/*.ts`, webRoot),
    ),
  ]
}

function main(): void {
  const only = process.argv.slice(2)
  const selected = (file: string) =>
    only.length === 0 || only.some((prefix) => file.startsWith(resolve(repositoryRoot, prefix)))
  const files = singleRoleFiles().filter(selected)
  const useCases = productionFiles("*/*/application/**/*.ts", contextsRoot).filter(selected)
  const config = ts.readConfigFile(resolve(packageRoot, "tsconfig.json"), (path) =>
    ts.sys.readFile(path),
  )
  if (config.error) throw new Error("core の tsconfig.json を読めません")
  const options = ts.parseJsonConfigFileContent(config.config, ts.sys, packageRoot).options
  const program = ts.createProgram(useCases, { ...options, noEmit: true })
  const httpRoot = resolve(webRoot, "api/http")
  const violations = [
    ...inspectHttpRoot(globSync("*.ts", { cwd: httpRoot }).map((file) => resolve(httpRoot, file))),
    ...files.flatMap((file) => inspectSingleRole(file, readFileSync(file, "utf8"))),
    ...useCases.flatMap((file) => inspectUseCaseFailures(program, file)),
  ]
  if (violations.length > 0) {
    for (const violation of violations)
      console.error(`${relative(repositoryRoot, violation.file)}: ${violation.reason}`)
    console.error(`${violations.length} 件の構成の違反があります`)
    process.exit(1)
  }
  console.log(
    `一つの役割のファイル ${files.length} 件、Errorで失敗を返すユースケース ${useCases.length} 件を確認しました`,
  )
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) main()
