---
name: 通知
slug: messaging
kind: 汎用
contexts: messaging/notification, messaging/delivery
status: 目標
---

# 通知

通知の宛先と既読、外への配送の試みを持つ。

- 決める人: 知らせる業務。
- 一緒に守ること: 同じ知らせを二度届けない。届いたと確かめられないものは不明とする。
- 外へ渡すもの: 配信の状態。一斉通知の初回に確定した宛先。
- この境界の言葉: 宛先、既読、配送。意味は[[glossary|用語集]]の「通知」にある。

## 機能

- [[notifications-and-integrations|通知と外部連携]]（必須）

## コード

集約は `messaging/notification`、`messaging/delivery`。

- 直接使う境界: [[boundaries/access|認証と権限]]。
- 直接使われる境界: 全ての境界から使ってよい。今は3の境界が使う。
