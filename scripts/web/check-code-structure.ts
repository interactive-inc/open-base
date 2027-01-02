import { globSync, readFileSync } from "node:fs"
import { basename, relative, resolve } from "node:path"
import process from "node:process"
import ts from "typescript"
import { PERMISSION_CATALOG } from "@/api/http/permissions/permission.catalog"
import { contextsRoot, coreRoot, isCompany, isPlatform, webRoot } from "./ownership"

const packageRoot = resolve(coreRoot, "..")
const repositoryRoot = resolve(packageRoot, "../..")
const cliRoot = resolve(repositoryRoot, "apps/cli")

/**
 * ファイルの役割と、ユースケースの失敗の返し方を検査する。
 *
 * - 一つのファイルが公開するのは、そのファイルの目的の一つだけにする。型、定数、スキーマを添えない。
 * - 業務の中で公開できるのはクラスか、一つの型だけのファイル。計算はクラスのメソッドにし、保存や入力の形は使う側が書く。
 * - ユースケースは失敗を `lib/errors` の `ApplicationError` か所有者の Error で返し、文字列では返さない。
 * - クラスの引数の型と `schema` をほかのファイルから借りない。入力、引数、クラスの項目は、それぞれが自分で書く。
 * - 失敗の符号は一つの型だけで返す。
 * - 入口は、UUIDを小文字に限って受け取る。
 * - Systemに求める権限の名前は、権限の一覧にあるものにする。
 * - クラスの `execute` は、同じファイルの `type Props` を `props: Props` で一つだけ受け取る。
 */
type StructureViolation = Readonly<{ file: string; reason: string }>

/** ファイルが公開する名前と種類。多重定義は一つに数える。 */
function exportsOf(source: ts.SourceFile) {
  const found = new Map<string, "class" | "type" | "value">()
  for (const statement of source.statements) {
    if (ts.isExportDeclaration(statement) || ts.isExportAssignment(statement)) {
      found.set(statement.getText(source), "value")
      continue
    }
    if (
      !ts.canHaveModifiers(statement) ||
      !ts.getModifiers(statement)?.some((it) => it.kind === ts.SyntaxKind.ExportKeyword)
    ) {
      continue
    }
    if (ts.isClassDeclaration(statement)) {
      found.set(statement.name?.text ?? "default", "class")
    } else if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) {
      found.set(statement.name.text, "type")
    } else if (ts.isFunctionDeclaration(statement)) {
      found.set(statement.name?.text ?? "default", "value")
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        found.set(declaration.name.getText(source), "value")
      }
    }
  }
  return found
}

/**
 * 公開する名前を並べるファイル。符号のError、権限の宣言、`lib` の汎用の小さな関数だけがそれ自体を目的にする。
 * 業務の中の `utils.ts` は、対象の決まらない計算の置き場になるので認めない。
 */
const isListing = (file: string) =>
  /^(?:errors|permissions)\.ts$/.test(basename(file)) || file.endsWith("/src/lib/utils.ts")

/**
 * ファイルの目的ではない公開を探す。型、定数、スキーマ、関数を添えると、意味の違う場所から形や計算だけを借りる
 * 入口になる。業務の中ではクラスか、一つの型だけを公開できる。
 */
export function inspectExports(file: string, text: string): StructureViolation[] {
  if (isListing(file)) {
    return []
  }
  const found = exportsOf(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true))
  const names = [...found.keys()]
  if (names.length > 1) {
    return [{ file, reason: `目的の一つだけを公開してください: ${names.join(", ")}` }]
  }
  if (/\/contexts\//.test(file.replaceAll("\\", "/")) && [...found.values()].includes("value")) {
    return [
      {
        file,
        reason: `${names.join(", ")} を公開しています。計算は対象のクラスのメソッドに、保存や入力の形は使う側のファイルに書いてください`,
      },
    ]
  }
  return []
}

/** クラスが静的な項目としてスキーマを公開していないか。検証はコンストラクタとメソッドで行い、形は貸さない。 */
export function inspectPublicSchemas(file: string, text: string): StructureViolation[] {
  if (!/\/contexts\//.test(file.replaceAll("\\", "/"))) {
    return []
  }
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const violations: StructureViolation[] = []
  for (const statement of source.statements) {
    if (!ts.isClassDeclaration(statement)) {
      continue
    }
    for (const member of statement.members) {
      const isHidden = ts.canHaveModifiers(member)
        ? ts.getModifiers(member)?.some((it) => it.kind === ts.SyntaxKind.PrivateKeyword)
        : true
      if (!ts.isPropertyDeclaration(member) || isHidden || !member.initializer) {
        continue
      }
      const value = member.initializer.getText(source)
      if (/schema$/i.test(member.name.getText(source)) || /^z\s*\./.test(value)) {
        violations.push({
          file,
          reason: `${statement.name?.text}.${member.name.getText(source)} はスキーマの公開です。private にして、検証をメソッドで行ってください`,
        })
      }
    }
  }
  return violations
}

/** 静的なメンバーだけのクラスを断る。関数の置き場をクラスの形にしただけで、計算の対象になる値が無い。 */
export function inspectStaticBags(file: string, text: string): StructureViolation[] {
  if (!/\/contexts\//.test(file.replaceAll("\\", "/"))) {
    return []
  }
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  return source.statements.filter(ts.isClassDeclaration).flatMap((statement) => {
    const isBag =
      statement.members.length > 0 &&
      !statement.heritageClauses &&
      statement.members.every(
        (member) =>
          ts.canHaveModifiers(member) &&
          ts.getModifiers(member)?.some((it) => it.kind === ts.SyntaxKind.StaticKeyword),
      )
    return isBag
      ? [
          {
            file,
            reason: `${statement.name?.text} は静的なメンバーだけです。計算の対象になる値を持つクラスのメソッドにしてください`,
          },
        ]
      : []
  })
}

/** `execute` の引数が、同じファイルに書いた `props: Props` 一つになっているか。引数の無いものはそのままでよい。 */
export function inspectExecuteProps(file: string, text: string): StructureViolation[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const violations: StructureViolation[] = []
  for (const statement of source.statements) {
    if (!ts.isClassDeclaration(statement)) {
      continue
    }
    for (const member of statement.members) {
      if (!ts.isMethodDeclaration(member) || member.name.getText(source) !== "execute") {
        continue
      }
      const parameters = member.parameters.map((it) => it.getText(source)).join(", ")
      if (parameters === "" || /^props: Props(?:<\w+>)?$/.test(parameters)) {
        continue
      }
      violations.push({
        file,
        reason: `execute は同じファイルの type Props を props: Props で受け取ってください: ${parameters.replace(/\s+/g, " ")}`,
      })
    }
  }
  return violations
}

/** `execute` の戻り値の型に、文字列そのものが含まれるユースケースを探す。 */
export function inspectUseCaseFailures(program: ts.Program, file: string): StructureViolation[] {
  const source = program.getSourceFile(file)
  if (!source) {
    return []
  }
  const checker = program.getTypeChecker()
  const violations: StructureViolation[] = []
  for (const statement of source.statements) {
    if (!ts.isClassDeclaration(statement)) {
      continue
    }
    for (const member of statement.members) {
      if (!ts.isMethodDeclaration(member) || member.name.getText() !== "execute") {
        continue
      }
      const signature = checker.getSignatureFromDeclaration(member)
      if (!signature) {
        continue
      }
      const result = checker.getAwaitedType(checker.getReturnTypeOfSignature(signature))
      const variants = result?.isUnion() ? result.types : result ? [result] : []
      const strings = variants.filter((type) => type.flags & ts.TypeFlags.StringLike)
      if (strings.length > 0) {
        violations.push({
          file,
          reason: `ユースケースが文字列を返しています。失敗は lib/errors の Error で返してください: ${strings
            .map((type) => checker.typeToString(type))
            .join(", ")}`,
        })
      }
    }
  }
  return violations
}

/**
 * クラスの引数の型の公開（`export type X = Props`）と、domainの外からのクラスの `schema` の利用を探す。
 * 形が同じというだけで借りると、一方の都合の変更が意味の違う場所まで伝わる。
 */
export function inspectBorrowedShapes(file: string, text: string): StructureViolation[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const violations: StructureViolation[] = []
  const domainNames = new Set<string>()
  for (const statement of source.statements) {
    if (
      ts.isTypeAliasDeclaration(statement) &&
      statement.modifiers?.some((it) => it.kind === ts.SyntaxKind.ExportKeyword) &&
      /^(?:Readonly<)?Props>?$/.test(statement.type.getText(source))
    ) {
      violations.push({
        file,
        reason: `引数の型 Props を ${statement.name.text} として公開しています。使う側は必要な項目を自分で書いてください`,
      })
    }
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      !statement.moduleSpecifier.text.includes("/domain/")
    ) {
      continue
    }
    const bindings = statement.importClause?.namedBindings
    if (bindings && ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) {
        domainNames.add(element.name.text)
      }
    }
  }
  if (/\/domain\//.test(file)) {
    return violations
  }
  const borrowed = new Set<string>()
  const visit = (node: ts.Node): void => {
    if (
      ts.isPropertyAccessExpression(node) &&
      node.name.text === "schema" &&
      ts.isIdentifier(node.expression) &&
      domainNames.has(node.expression.text)
    ) {
      borrowed.add(node.expression.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  for (const name of borrowed) {
    violations.push({
      file,
      reason: `${name}.schema をdomainの外で使っています。入力や保存の形は使う側の所有者が自分で書いてください`,
    })
  }
  return violations
}

/** モジュールではなく値を表す型。日時、主体、設定などは `Props` で受け取る。 */
const VALUE_TYPES = new Set(["Date", "CalendarDate", "WriteEffect", "D1PreparedStatement"])

/**
 * ユースケースの `Deps` が、名前の付いたモジュール（Repository、Adapter、公開操作、port）だけを並べているか。
 * 関数の型、その場の型、ほかの型との合成、値、domainの値とEntityを断る。
 */
export function inspectDeps(file: string, text: string): StructureViolation[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const local = new Set<string>()
  const domain = new Set<string>()
  for (const statement of source.statements) {
    if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) {
      local.add(statement.name.text)
    }
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
      continue
    }
    const bindings = statement.importClause?.namedBindings
    if (!/\/domain\/(?:values|entities)\//.test(statement.moduleSpecifier.text)) {
      continue
    }
    if (bindings && ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) {
        domain.add(element.name.text)
      }
    }
  }
  const deps = source.statements.find(
    (it): it is ts.TypeAliasDeclaration => ts.isTypeAliasDeclaration(it) && it.name.text === "Deps",
  )
  if (!deps) {
    return []
  }
  const members =
    ts.isTypeReferenceNode(deps.type) && deps.type.typeName.getText(source) === "Readonly"
      ? deps.type.typeArguments?.[0]
      : undefined
  if (deps.typeParameters || !members || !ts.isTypeLiteralNode(members)) {
    return [{ file, reason: "Deps は Readonly<{ 名前: モジュール }> だけで書いてください" }]
  }
  return members.members.flatMap((member) => {
    const type = ts.isPropertySignature(member) ? member.type : undefined
    if (type && ts.isTypeReferenceNode(type) && !type.typeArguments) {
      const name = type.typeName.getText(source)
      if (!VALUE_TYPES.has(name) && !local.has(name) && !domain.has(name)) {
        return []
      }
    }
    return [
      {
        file,
        reason: `Deps の ${member.name?.getText(source) ?? "項目"} がモジュールではありません。値は Props に、下の業務の公開操作はクラスのまま並べてください`,
      },
    ]
  })
}

type SourceText = Readonly<{ file: string; text: string }>

/**
 * どのファイルも読み込まない型の公開を探す。公開したままにすると、意味の違う場所から形だけを借りる入口になる。
 * 参照元には型を定義したファイルの名前（拡張子なし）で照らすので、同名のファイルがあれば見逃す側に倒れる。
 */
export function inspectUnusedTypes(
  definitions: readonly SourceText[],
  consumers: readonly SourceText[],
): StructureViolation[] {
  const used = new Set<string>()
  const nameOf = (path: string) => basename(path).replace(/\.(?:tsx?|js)$/, "")
  for (const consumer of consumers) {
    const source = ts.createSourceFile(consumer.file, consumer.text, ts.ScriptTarget.Latest, true)
    const visit = (node: ts.Node): void => {
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
        const bindings = node.importClause?.namedBindings
        const from = nameOf(node.moduleSpecifier.text)
        if (bindings && ts.isNamedImports(bindings)) {
          for (const it of bindings.elements) {
            used.add(`${from}#${(it.propertyName ?? it.name).text}`)
          }
        } else if (bindings) {
          used.add(`${from}#*`)
        }
      }
      if (
        ts.isImportTypeNode(node) &&
        ts.isLiteralTypeNode(node.argument) &&
        ts.isStringLiteral(node.argument.literal)
      ) {
        used.add(`${nameOf(node.argument.literal.text)}#${node.qualifier?.getText(source) ?? "*"}`)
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
  const violations: StructureViolation[] = []
  for (const definition of definitions) {
    const from = nameOf(definition.file)
    if (used.has(`${from}#*`)) {
      continue
    }
    const source = ts.createSourceFile(
      definition.file,
      definition.text,
      ts.ScriptTarget.Latest,
      true,
    )
    for (const statement of source.statements) {
      if (!ts.isTypeAliasDeclaration(statement) && !ts.isInterfaceDeclaration(statement)) {
        continue
      }
      if (!statement.modifiers?.some((it) => it.kind === ts.SyntaxKind.ExportKeyword)) {
        continue
      }
      if (used.has(`${from}#${statement.name.text}`)) {
        continue
      }
      violations.push({
        file: definition.file,
        reason: `型 ${statement.name.text} を公開していますが、どのファイルも使っていません。export を外してください`,
      })
    }
  }
  return violations
}

/** Coreの `interface` の直下にあるファイル。公開操作は `operations`、`queries`、`ports` に置く。 */
export function inspectInterfaceRoot(files: readonly string[]): StructureViolation[] {
  return files
    .filter((file) => /\/interface\/[^/]+\.ts$/.test(file.replaceAll("\\", "/")))
    .map((file) => ({
      file,
      reason:
        "interface の直下には置けません。入口の入力の形は apps/web の api/http に、公開操作は operations、queries、ports に置いてください",
    }))
}

/** 業務の間に、一つしか実装の無い型を挟ませない。規則は packages/core/src/contexts/README.md に書く。 */
export function inspectBusinessPorts(files: readonly string[]): StructureViolation[] {
  return files
    .filter((file) => {
      const owner = file
        .replaceAll("\\", "/")
        .match(/\/contexts\/([^/]+\/[^/]+)\/interface\/ports\//)?.[1]
      return owner !== undefined && !isPlatform(owner) && !isCompany(owner)
    })
    .map((file) => ({
      file,
      reason:
        "業務に ports は作れません。下の業務はクラスを直接使い、上の業務に使われているかは入口が真偽を Props で渡してください",
    }))
}

/** 公開する本体を `interface` に置かせる。別の層のクラスに名前を付け直すだけのファイルは、読む人が本体を探すことになる。 */
export function inspectRelays(file: string, source: string): StructureViolation[] {
  if (!/\/contexts\/[^/]+\/[^/]+\/interface\//.test(file.replaceAll("\\", "/"))) {
    return []
  }

  return ts
    .createSourceFile(file, source, ts.ScriptTarget.Latest, true)
    .statements.filter(
      (statement) =>
        ts.isExportDeclaration(statement) ||
        (ts.isVariableStatement(statement) &&
          statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) &&
          statement.declarationList.declarations.some(
            (declaration) =>
              declaration.initializer !== undefined && ts.isIdentifier(declaration.initializer),
          )),
    )
    .map(() => ({
      file,
      reason:
        "名前を付け直すだけの公開はできません。本体のクラスを interface に置くか、必要な操作だけを持つクラスを書いてください",
    }))
}

type FailureCode = Readonly<{ file: string; type: string; code: string }>

const FAILURE_TYPES = new Set([
  "NotFoundError",
  "ForbiddenError",
  "ConflictError",
  "ValidationError",
  "UnprocessableError",
  "PayloadTooLargeError",
  "TooManyRequestsError",
  "UnavailableError",
])

/**
 * Error を作る式から、型と符号の組を取り出す。符号を省いた式は、説明をそのまま符号に使う。
 * Company の Error は同じ意味の `lib/errors` の型として数える。`CompanyApplication` で始まる型は符号を先に受け取る。
 */
function failureCodes(file: string, text: string): FailureCode[] {
  const codes: FailureCode[] = []
  const visit = (node: ts.Node) => {
    if (ts.isNewExpression(node) && ts.isIdentifier(node.expression)) {
      const name = node.expression.text
      const type = name.replace(/^Company(?:Application)?/, "")
      const first = node.arguments?.[0]
      const second = node.arguments?.[1]
      const omitted = second === undefined || second.getText() === "undefined"
      const code = name.startsWith("CompanyApplication") || omitted ? first : second
      if (FAILURE_TYPES.has(type) && code && ts.isStringLiteral(code)) {
        codes.push({ file, type, code: code.text })
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true))
  return codes
}

/** 一つの符号は一つの型で返す。呼び出し側が符号だけで、対象が無いのか参照先を使えないのかを見分けられるようにする。 */
export function inspectFailureCodes(sources: readonly SourceText[]): StructureViolation[] {
  const codes = sources.flatMap((source) => failureCodes(source.file, source.text))
  const types = new Map<string, Set<string>>()
  for (const failure of codes) {
    types.set(failure.code, (types.get(failure.code) ?? new Set()).add(failure.type))
  }

  return codes.flatMap((failure) => {
    const used = [...(types.get(failure.code) ?? [])].sort()
    if (used.length > 1) {
      return [
        {
          file: failure.file,
          reason: `符号 ${failure.code} を ${used.join(" と ")} で返しています。意味ごとに符号を分けてください`,
        },
      ]
    }
    if (failure.type === "NotFoundError" && failure.code.endsWith("unavailable")) {
      return [
        {
          file: failure.file,
          reason: `符号 ${failure.code} は、操作の対象が無いことを表す _not_found で終えてください`,
        },
      ]
    }
    if (failure.type !== "NotFoundError" && failure.code.endsWith("_not_found")) {
      return [
        {
          file: failure.file,
          reason: `符号 ${failure.code} は NotFoundError だけに使います。参照先を使えないときは _unavailable で終えてください`,
        },
      ]
    }
    return []
  })
}

/** api/http 直下に置ける、どの業務にも属さない部品。業務の合成は分類のディレクトリに置く。 */
const HTTP_ROOT_FILES = new Set([
  "catalog-heads-migration.d1.test.ts",
  "catalog-query.schema.ts",
  "create-route-app.ts",
  "factory.ts",
  "lazy-route-handlers.ts",
  "linked-catalog-query.schema.ts",
  "record-ids.schema.ts",
  "public-factory.ts",
  "require-extension-access.ts",
  "read-request-submission.ts",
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

/**
 * 項目を変数へ移すだけの行を断る。`props.scope` のように、項目をそのまま読む。同じ名前の変数と、`props` から移す
 * 変数を対象にする。内側の関数で使う変数は、確かめた型を保つために要るので許す。
 */
export function inspectPointlessAliases(file: string, text: string): StructureViolation[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const violations: StructureViolation[] = []
  function isUsedInClosure(scope: ts.Node, name: string): boolean {
    let used = false
    function visit(node: ts.Node, nested: boolean) {
      const isMember =
        (ts.isPropertyAccessExpression(node.parent) || ts.isPropertyAssignment(node.parent)) &&
        node.parent.name === node
      if (nested && !isMember && ts.isIdentifier(node) && node.text === name) {
        used = true
      }
      ts.forEachChild(node, (child) => visit(child, nested || ts.isFunctionLike(node)))
    }
    ts.forEachChild(scope, (child) => visit(child, false))
    return used
  }
  function visit(node: ts.Node) {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      ts.isPropertyAccessExpression(node.initializer) &&
      !node.initializer.questionDotToken &&
      node.parent.flags & ts.NodeFlags.Const
    ) {
      const path = node.initializer.getText().split(".")
      const isMoved = path[0] === "props" || (path.length === 2 && path[1] === node.name.text)
      const isPath = path.every((name) => /^\w+$/.test(name))
      if (isPath && isMoved && !isUsedInClosure(node.parent.parent.parent, node.name.text)) {
        violations.push({
          file,
          reason: `${node.getText()} は項目を移すだけです。${node.initializer.getText()} をそのまま使ってください`,
        })
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return violations
}

/**
 * 入口が受け取るUUIDを、小文字に限っているか。DBの照合は大文字と小文字を区別するので、大文字のUUIDは、ある記録を無いと
 * 答えたり、ドメインの検証で例外になったりする。
 */
export function inspectUuidCase(file: string, text: string): StructureViolation[] {
  // `c.var.uuid()` は新しい識別子を作る。
  return [...text.matchAll(/(?<!\bvar)\.\s*uuid\(\)(?!\s*\.\s*lowercase\(\))/g)].map(() => ({
    file,
    reason: "UUIDは z.uuid().lowercase() で受け取ってください。大文字のUUIDは記録と一致しません",
  }))
}

/**
 * Systemに求める権限の名前が、権限の一覧にあるか。Companyの中だけの名前などを求めると、対応する権限を持つ人も断られ、
 * `system:admin` を持つ人だけが通る。
 */
export function inspectSystemPermissions(file: string, text: string): StructureViolation[] {
  if (!/\bnew Authorize(?:Human|Machine)Operation\b/.test(text)) {
    return []
  }
  const names: string[] = []
  const visit = (node: ts.Node, requested: boolean): void => {
    if (requested && ts.isArrayLiteralExpression(node)) {
      names.push(...node.elements.filter(ts.isStringLiteral).map((element) => element.text))
    }
    const isPermissions = ts.isPropertyAssignment(node) && node.name.getText() === "permissions"
    ts.forEachChild(node, (child) => visit(child, requested || isPermissions))
  }
  visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true), false)
  return names
    .filter((name) => !PERMISSION_CATALOG.some((entry) => entry.key === name))
    .map((name) => ({ file, reason: `${name} は権限の一覧にありません` }))
}

/**
 * 文字列を確かめたことの目印（zodの `brand`）を、値のクラスだけが付けているか。ほかのファイルで同じ目印を付けると、
 * 確かめ方の写しが増え、一部だけが古い確かめ方のまま残る。
 */
export function inspectBrands(sources: readonly SourceText[]): StructureViolation[] {
  const owners = new Map<string, string>()

  return sources.flatMap((source) =>
    [...new Set([...source.text.matchAll(/\bbrand<\s*"([^"]+)"/g)].map((match) => match[1] ?? ""))]
      .filter((name) => {
        const owner = owners.get(name)
        owners.set(name, owner ?? source.file)

        return owner !== undefined || !source.file.includes("/domain/values/")
      })
      .map((name) => ({
        file: source.file,
        reason: `${name} は、確かめるクラスを domain/values に一つ置き、new で作ってください。目印だけを付けないでください`,
      })),
  )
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
  if (config.error) {
    throw new Error("core の tsconfig.json を読めません")
  }
  const options = ts.parseJsonConfigFileContent(config.config, ts.sys, packageRoot).options
  const program = ts.createProgram(useCases, { ...options, noEmit: true })
  const httpRoot = resolve(webRoot, "api/http")
  const shapes = [...files, ...productionFiles("routes/**/*.ts", webRoot).filter(selected)]
  const read = (file: string): SourceText => ({ file, text: readFileSync(file, "utf8") })
  const typed = [
    ...shapes,
    ...productionFiles("database/**/*.ts", coreRoot).filter(selected),
    ...productionFiles("{app,lib}/**/*.ts", cliRoot).filter(selected),
  ]
    .filter((file) => file !== resolve(webRoot, "api/app.ts"))
    .map(read)
  const consumers = [
    ...globSync("**/*.ts", { cwd: coreRoot }).map((file) => resolve(coreRoot, file)),
    ...globSync("{src,tests}/**/*.{ts,tsx}", { cwd: resolve(webRoot, "..") }).map((file) =>
      resolve(webRoot, "..", file),
    ),
    ...globSync("{app,lib,tests}/**/*.ts", { cwd: cliRoot }).map((file) => resolve(cliRoot, file)),
    ...globSync("*.ts", { cwd: import.meta.dirname }).map((file) =>
      resolve(import.meta.dirname, file),
    ),
  ].map(read)
  const violations = [
    ...shapes.flatMap((file) => inspectBorrowedShapes(file, readFileSync(file, "utf8"))),
    ...typed.flatMap((source) => inspectPointlessAliases(source.file, source.text)),
    ...productionFiles("**/*.ts", webRoot)
      .filter(selected)
      .flatMap((file) => inspectUuidCase(file, readFileSync(file, "utf8"))),
    // 外部からの従業員の取り込みは、名前を直すと取り込める機械の主体が変わるので、扱いを決めるまで除く。
    ...[...productionFiles("**/*.ts", contextsRoot), ...productionFiles("**/*.ts", webRoot)]
      .filter(selected)
      .filter((file) => !file.endsWith("/external-identity-import.repository.ts"))
      .flatMap((file) => inspectSystemPermissions(file, readFileSync(file, "utf8"))),
    ...inspectBrands(
      [...productionFiles("**/*.ts", coreRoot), ...productionFiles("**/*.ts", webRoot)].map(read),
    ),
    ...inspectUnusedTypes(typed, consumers),
    ...inspectFailureCodes(
      [...productionFiles("**/*.ts", coreRoot), ...productionFiles("**/*.ts", webRoot)].map(read),
    ),
    ...inspectInterfaceRoot(files),
    ...inspectBusinessPorts(files),
    ...inspectHttpRoot(globSync("*.ts", { cwd: httpRoot }).map((file) => resolve(httpRoot, file))),
    ...files.flatMap((file) => inspectRelays(file, readFileSync(file, "utf8"))),
    ...files.flatMap((file) => inspectExports(file, readFileSync(file, "utf8"))),
    ...files.flatMap((file) => inspectPublicSchemas(file, readFileSync(file, "utf8"))),
    ...files.flatMap((file) => inspectStaticBags(file, readFileSync(file, "utf8"))),
    ...files.flatMap((file) => inspectExecuteProps(file, readFileSync(file, "utf8"))),
    ...useCases.flatMap((file) => inspectDeps(file, readFileSync(file, "utf8"))),
    ...useCases.flatMap((file) => inspectUseCaseFailures(program, file)),
  ]
  if (violations.length > 0) {
    for (const violation of violations) {
      console.error(`${relative(repositoryRoot, violation.file)}: ${violation.reason}`)
    }
    console.error(`${violations.length} 件の構成の違反があります`)
    process.exit(1)
  }
  console.log(
    `一つの役割のファイル ${files.length} 件、Errorで失敗を返すユースケース ${useCases.length} 件を確認しました`,
  )
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  main()
}
