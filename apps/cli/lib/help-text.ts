/**
 * base CLI のトップレベルヘルプ。引数なし・ルート直下 --help・未知コマンドの
 * フォールバック表示で使う。コマンド群の網羅は tests/lib/help-text.test.ts で検証し、
 * 新しいコマンド群を追加して追記を忘れるとそのテストで落ちてドリフトを検知する。
 */
export const helpText = `base — アカウントと従業員を管理する CLI

usage: base [command]

commands:
  login                                       ブラウザでサインインしてトークンを取得
  bootstrap                                   Systemと会社を初期化
  whoami                                      自分の情報を表示
  step-up                                     高リスク操作の直前の本人確認
  accounts                                    Account・Identity・Role Binding・従業員との対応（引数なしで一覧）
  employees search                            社員検索 (--q --dept --status)
  employees show <code>                       社員の詳細
  employees register                          社員を登録
  employees update <code>                     社員情報を更新
  employees state                             基準日現在の人事状態
  employees timeline                          入社・配属・異動・退職の履歴

このほかの業務はAPIかMCPから操作します。

options:
  --help, -h                  ヘルプを表示

詳細: base <command> --help`
