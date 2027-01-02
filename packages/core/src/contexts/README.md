# 業務の並びとimportの規則

使う相手が先に来る順で `scripts/web/check-domain-boundaries.ts` の `dependencies` に登録する。順序だけでは利用を許さない。依存していることは、型の参照、再公開、動的な読み込みも含めて検査する。使わなくなった登録と同じ相手の重複も検査する。別の所有者が用意する変更の文は `statements` で個別に登録する。

- 業務からは Company と System、Company からは System の登録した公開操作を利用できる。逆向きの依存は作らない。
- 業務同士でも、見積から商談、受注から見積、請求から仕訳のように、必要な依存だけを登録する。権限の確認や複数の業務の照会を HTTP の入口で組み合わせるだけなら、業務同士の依存を追加しない。
- 境界と集約の一覧は `.docs/contexts.md` にまとめる。境界の間の依存は `scripts/web/check-bounded-contexts.ts` にも登録する。表、ビュー、トリガーの依存には別途 `.docs/decisions/045-sql-dependencies.md` の検査がある。

## ほかの業務に確かめる

ユースケースは照会を呼ばない。確かめることは入口（`apps/web/src/routes`）が先に読み、答えだけを `Props` で渡す。業務の登録順にはよらない。

```ts
// 入口
isAllocated: await new IsOrderAllocated(context).execute({ id: command.id })

// ユースケース
if (props.isAllocated) {
  return new ConflictError("order_allocated")
}
```

- ユースケースは、`interface` のクラスも型もimportしない。`Deps` に並べるのは、自分の業務の Repository と Adapter にする。
- `Props` の項目は必須にする。渡し忘れると型検査で止まる。
- 記録に写す値が要るときは、必要な項目だけの型を `Props` に書く。相手の型を借りない。
- 保存済みの版を読まないと何を確かめるか決まらないときだけ、自分の業務の `infrastructure/adapters` で必要な分を読む。Adapterは登録した相手の `interface` を呼んでよい。
- Systemの承認は、入口が `ReadSystemApprovalEvidence` で申請と判断を読み、読めない失敗も値のまま `Props` で渡す。ユースケースは保存済みの版を読んだ後に `ApprovedSubmission` で確かめる。再送は承認を読めないときも保存済みの版を返せる。
- 監査やアカウントの作成のように、ほかの業務の文を同じバッチで保存するときは、自分の業務の `infrastructure` が組み合わせる。
- 一覧をほかの業務の記録の有無で絞るときは、読んでから落とさない。相手の `interface/queries` が識別子を選ぶ副問い合わせを返し、入口が自分の業務のRepositoryの一覧に渡す。頁の大きさと続きの印を変えずに絞れる（組織の一覧の `external.organizations.ts` が例）。
- SystemとCompanyにも例外は無い。`scripts/web/check-domain-boundaries.ts` が検査する。

## 公開する

- ほかの業務や入口に見せる本体は `interface/queries` と `interface/operations` に置く。相手の Repository、Entity、表は使わない。必要な操作が無ければ、相手の `interface` にクラスを足す。
- 自分の業務の中だけで使う部品は `interface` に置かない。計算と規則は `domain/values` か `domain/services`、DBや外部を使うものは `infrastructure` に置く。
- 別の層のクラスに名前を付け直すだけのファイルは作らない。Repositoryの一部だけを見せるときは、`ReadSystemProcedure` のように用途を名前にしたクラスを書く。SystemとCompanyも同じにする。
- 使う側に `interface` や `ports` を作らない。一つしか実装の無い型を挟むと、読む人が実装を探すことになる。

## 確認の書き方

- 真偽を返す照会は `Is`、`Are`、`Has` で始める。値を返す照会は `Read` で始める。
- 保存の前に `if` で確かめ、理由ごとのエラーを返す。保存と同時に確かめるものは `.docs/decisions/016-check-with-if-before-save.md` に限る。
- 相手の業務が無効か、読む権限が無いときの403は、入口がユースケースを呼ぶ前に返す。

## 業務を足すとき

使う相手が全て先に来る位置を探し、表に登録する。置ける位置が無ければ、業務の分け方が誤っている。参照の片方を真偽の受け渡しに替えるか、共通の事実をそれを確定する業務へ移す。境界ごとの `core` や `shared` は作らない。
