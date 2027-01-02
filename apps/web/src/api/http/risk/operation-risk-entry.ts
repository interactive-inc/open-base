import type { RiskLevelValue } from "@open-base/core/access/authorization/domain/values/risk-level.value"
import type { featureSlugs } from "@/api/http/risk/feature-slugs"

/** 検証済みの本文の値で段階を上げる条件。キーは `.` で区切った項目の経路、値は一致を許す値の一覧。 */
type OperationRiskVariant = Readonly<{
  match: Readonly<Record<string, ReadonlyArray<string>>>
  /** 番号など、値によらず指定されたときにだけ適用する項目。 */
  present?: string
  level: RiskLevelValue["name"]
  /** Systemの申請と判断の承認を、業務が同じ保存の単位で確かめる。 */
  approval?: true
  /** 人の判断。route が専用の画面からの要求だけを受け付け、それ以外には画面のURLを返す。 */
  decision?: true
}>

/**
 * 一つの操作の危険度の宣言。段階が統制を決め、明示の項目は段階が求めるより強い統制だけを足す。
 *
 * - `feature` は機能文書の `slug`。機能に属さない基盤の読み取りだけ `null` にできる。
 * - `read` は POST でも状態を変えない操作（検索、計算、書き出し）。GET は常に読み取り。
 * - `stepUp` は段階が重大でなくても直前の再認証を求める。
 * - `selfAuthenticating` は操作そのものが資格情報を検証する（サインイン、再認証、復旧）。
 * - `humanOnly` は読み取りも含めて人の本人のセッションだけに許し、AIと他のサービスを拒否する。
 * - `variants` は本文の値で段階を上げる。一致した中で最も高い段階を当て、本文を評価できなければ
 *   宣言した中で最も高い段階を当てる。
 */
export type OperationRiskEntry = Readonly<{
  feature: (typeof featureSlugs)[number] | null
  level: RiskLevelValue["name"]
  read?: true
  stepUp?: true
  approval?: true
  decision?: true
  selfAuthenticating?: true
  humanOnly?: true
  variants?: ReadonlyArray<OperationRiskVariant>
}>
