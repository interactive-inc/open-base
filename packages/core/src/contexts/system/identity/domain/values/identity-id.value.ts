import type { z } from "zod"

/**
 * Adapterが十分なentropyで生成する、正規化しないopaque Identity ID。
 * 外から届いた文字列は、受け取るファイルが UUID であることを確かめてからこの型にする。
 */
export type IdentityId = string & z.core.$brand<"IdentityId">
