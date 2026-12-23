import { z } from "zod"

/**
 * 高リスク操作の直前の本人確認。MCPは発行せず、人がCLIで取ったトークンだけを受け取る。
 * パスワードやIdPのトークンをMCPへ渡させない。
 */
export const stepUpToken = z
  .string()
  .regex(/^[0-9a-f]{64}$/)
  .describe(
    "Step-up token a person obtained with `base step-up` in the CLI (64 lowercase hex characters, valid for 5 minutes). This server never issues it.",
  )
