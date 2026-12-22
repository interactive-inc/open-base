import {
  type OperationRiskDeclaration,
  RISK_LEVELS,
} from "@open-base/core/system/authorization/lib/access/operation-risk"
import type {
  OperationRiskEntry,
  OperationRiskVariant,
} from "@/api/http/risk/operation-risk.catalog"

const UNREADABLE = Symbol("unreadable")

function valueAt(body: unknown, path: string): unknown {
  let current: unknown = body
  for (const key of path.split(".")) {
    if (current === null || typeof current !== "object" || Array.isArray(current)) {
      return undefined
    }
    current = (current as Record<string, unknown>)[key]
  }
  return current
}

function matches(variant: OperationRiskVariant, body: unknown): boolean | typeof UNREADABLE {
  if (body === null || typeof body !== "object") {
    return UNREADABLE
  }
  return Object.entries(variant.match).every(([path, allowed]) => {
    const value = valueAt(body, path)
    return typeof value === "string" && allowed.includes(value)
  })
}

/**
 * 宣言と検証済みの本文から、この要求に当てる段階と統制を決める。本文の値で上がる段階は、
 * 一致した中で最も高いものを当てる。本文を評価できなければ、宣言した中で最も高い段階に倒す。
 */
export function resolveOperationRisk(
  entry: OperationRiskEntry,
  method: string,
  body: unknown,
): OperationRiskDeclaration {
  let level = entry.level
  let approval = entry.approval === true
  let decision = entry.decision === true
  for (const variant of entry.variants ?? []) {
    const matched = matches(variant, body)
    if (matched === false) {
      continue
    }
    if (RISK_LEVELS.indexOf(variant.level) > RISK_LEVELS.indexOf(level)) {
      level = variant.level
    }
    approval ||= variant.approval === true
    decision ||= variant.decision === true
  }
  return {
    level,
    write: method !== "GET" && entry.read !== true,
    stepUp: entry.stepUp === true,
    approval,
    selfAuthenticating: entry.selfAuthenticating === true,
    decision,
    humanOnly: entry.humanOnly === true,
  }
}
