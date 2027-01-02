---
name: 認証と権限
slug: access
kind: 汎用
contexts: access/identity, access/authorization, access/integration
status: 目標
---

# 認証と権限

誰が操作しているかを確かめ、何をしてよいかを決める。機械とAIの主体、外の仕組みの接続も持つ。

- 決める人: 権限を管理する人。
- 一緒に守ること: 停止したアカウントは、全ての資格が使えない。権限を読めないときは断る。
- 外へ渡すもの: 主体、持つ権限、代理の連なり。報告時刻と猶予から判定した応答の期限。
- この境界の言葉: 主体、本人確認、ロール、許可。意味は[[glossary|用語集]]の「認証と権限」にある。

## 機能

- [[ai-authority|AIの代理実行と例外権限]]（必須）
- [[identity|認証とアカウント]]（必須）
- [[notifications-and-integrations|通知と外部連携]]（必須）
- [[risk-levels|危険度]]（必須）
- [[roles-and-permissions|ロールと権限]]（必須）

## コード

集約は `access/identity`、`access/authorization`、`access/integration`。

- 直接使う境界: [[boundaries/audit|監査]]。
- 直接使われる境界: 全ての境界から使ってよい。今は9の境界が使う。
