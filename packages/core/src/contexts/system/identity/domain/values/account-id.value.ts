import type { z } from "zod"

/**
 * AccountEntity の同一性を表す識別子。
 *
 * adapter や JWT との境界で余計な変換を生まないよう、不変な branded string として
 * 表現する。値は UUID で、正規化せず、等価性は文字列値だけで決まる。
 * 外から届いた文字列は、受け取るファイルが UUID であることを確かめてからこの型にする。
 */
export type AccountId = string & z.core.$brand<"AccountId">
