# 005: SQLはDrizzleで組み、D1の文として一つのバッチで実行する

## 状況

業務のSQLの多くは文字列で書かれている。表と列の名前を変えても型検査で見つからず、表の改名のたびに文字列を探して置き換えている。一方で、一つの書込みは複数の所有者の文を一つの `db.batch` にまとめて原子的に実行する。Systemの認可の確認、業務の記録、Companyの参照の確認、監査の追記が同じバッチに入る。各所有者は `D1PreparedStatement` を返し、組み立てる側がそれを並べる。

## 判断

- 新しく書くSQLと、触れたSQLは、Drizzleのschemaの表と列から組む。固定の形は `QueryBuilder`、JSONの式や相関する副問い合わせは `sql` の断片で書く。
- 組んだ問い合わせは `toD1Statement` でD1の文に変え、これまでどおり `db.batch` に並べる。所有者の間の受け渡しはD1の文のまま変えない。
- D1の結果はDrizzleの写像を通らない。`select` のキーは列の別名にならないので、結果の行は表の列名で読む。
- 値は必ず束縛する。表と列の名前は `sql.identifier` か schema の表と列から作り、外から来た文字列を `sql.raw` に渡さない。
- 同じ形の問い合わせが三つ以上の業務に現れたら、`lib/d1` の部品にまとめる。部品は表を引数で受け取り、schemaに依存しない。

## 理由

- Drizzleの `db.batch` に移す案。Systemの認可やCompanyの参照の確認まで全てDrizzleの形に揃えるまで、どの所有者も移れない。途中の状態で原子性が崩れる。
- 文字列のまま残す案。表の改名で文字列の置き換えに頼り続け、列の取り違えを型検査で見つけられない。
- Drizzleで組んでD1の文に変える案を採る。所有者ごとに少しずつ移せ、バッチの原子性と既存のtriggerによる保護はそのまま残る。

## 結果

- `lib/d1` に `toD1Statement`、`batchGuard`、版を追記する台帳の一覧、保存、版の読み込みの部品を置いた。
- 業務のcontextは、評価、案件、繰り返す業務、作業依頼、現場アプリ、版を追記する台帳を使う18の業務まで移した。
- Companyの従業員名簿と雇用状態の断片は、営業日を引数で受け取って `SQL` を返す。現場アプリのレコード検索は、参照列と名簿の断片を一つの `SQL` に組んで実行する。拡張に公開する最新版の列は、所有者が公開する固定の問い合わせを文字列のまま埋め込む。
- Companyの文の準備（`database/statements/company`）は、値を受け取って `SQL` を返す。呼び出し側が `toD1Statement` でD1の文に変える。
- Systemの記録の保全・撤去（`system/record`）は、値を束縛した `sql` の断片で組む。`database/statements/system/attachment/record-attachment` も値を受け取って `SQL` を返す。
- Systemの認証と主体（`system/identity`）も、値を束縛した `sql` の断片で組む。`database/statements/system/audit/session-rotation` は値を受け取って `SQL` を返す。
- Systemの認可（`system/authorization`）と案件・判断（`system/workflow`）も、値を束縛した `sql` の断片で組む。Systemの承認の確認（`OpenTaskApprovalGuard`）は `SQL` を受け取り、承認済みの条件も断片で足す。`database/statements/system/identity/account-changes` は値を受け取って `SQL` を返す。可変長の一覧は一つのJSONの値で渡し、`json_each` で読む。
- Systemの添付、外部連携、配信、監査、通知（`system/attachment`、`system/integration`、`system/delivery`、`system/audit`、`system/notification`）と、Webの `lib/system` も、値を束縛した `sql` の断片で組む。`database/statements/system/delivery/reconciliation-jobs` は値を受け取って `SQL` を返す。`lib/database` の中断の文も `toD1Statement` で組み、D1の文を返す形は変えない。
- 種類で切り替える表と列の名前は `sql.identifier` で埋め込む。同じ大きなJSONを一つの文で何度も読むときは、`WITH` で一度だけ束縛して参照する。
- テストを除く `packages/core/src` と `apps/web/src` から、位置引数で書いたSQLの文字列は無くなった。拡張の対象を確かめる文（`api/http/require-extension-access`）だけは、所有者が公開する文字列の問い合わせを埋め込むため文字列のまま残す。
- migrationはSQLのまま書く。triggerとviewはDrizzleのschemaで表せない。
