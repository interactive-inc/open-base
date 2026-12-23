# 消費税

消費税の規則の版と、自社と取引先の消費税の登録情報を所有する。税額の計算は記録と税額の計算までにとどめ、申告書を作らず、特例を選ばず、課税区分を判定しない。

## 規則の版

税率と経過措置は `domain/values/tax-rate-version.value.ts`、登録の無い相手からの仕入を控除できる割合は `tax-deduction-version.value.ts`、一つの相手からの仕入の上限は `tax-unregistered-cap.value.ts` に、施行日の順の版として持つ。請求書の税額は `tax-invoice.value.ts`、仕入の控除は `tax-purchase.value.ts` が、これらの版を日付で選んで計算する。

- 版は取引の日付で選ぶ。上限だけは課税期間の初日で選ぶ。版の無い日付は計算しない。
- 公開した版の値は変えない。改正は新しい版を足し、前の版の `ends_on` を決める。`tax-rule-versions.test.ts` が公開した値を固定し、版が隙間なく続くことを確かめる。
- 各版に根拠、出典、確認日を持たせる。税制改正のたびに版を足し、切り替えの前日と当日をまたぐ試験を足す。
- 税率は分子と分母の整数で持ち、BigIntで割り、端数処理を一回だけ行う。

## 他のcontextから使う

請求、経費、仕訳はこの公開操作を呼び、結果を自分の版に固定する。

- `interface/operations/tax-calculator` の `invoice` は、一枚の請求書の税率ごとの対価と税額、明細ごとの税率と規則の版を返す。`deduction` は一つの仕入の控除できる割合を、上限の中と外に分けて返す。`rules` は日付で選んだ版、`versions` は全ての版を返す。入力はここで検証し、形が違えば `code` が `tax_input_invalid` の `UnprocessableError` を返す。
- `interface/operations/tax-registrations` は、自社の登録情報と、取引の日付に取引先が登録していたかを読む。読んだ版は監査に残る。
- `interface/queries/is-tax-profile-version-current` は、計算に使った登録情報の版が最新で、取り消されていないかを返す。

## 登録情報

`tax_profile_revisions` に版を追記する。自社か取引先ごとに取り消していないものは一つで、相手は変えられず、更新と削除はtriggerが拒否する。取引先は `external/counterparty` の `is-customer-version-current` で名称と版が最新かを確かめ、古ければ `tax_profile_counterparty_outdated` で断る。

## 検証

計算と版の遷移は `domain` の隣の単体試験、保存、権限、監査、triggerは `apps/web/src/routes/accounting.taxes.d1.test.ts` でローカルD1に対して確かめる。
