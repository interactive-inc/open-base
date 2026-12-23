import type { z } from "zod"

/**
 * System IAM Roleの同一性を表す識別子。
 * 外から届いた文字列は、受け取るファイルが UUID であることを確かめてからこの型にする。
 */
export type IamRoleId = string & z.core.$brand<"IamRoleId">
