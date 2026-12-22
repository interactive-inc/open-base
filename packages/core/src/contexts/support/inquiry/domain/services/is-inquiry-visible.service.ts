export class IsInquiryVisibleService {
  /**
   * 問い合わせを読む人に見せてよいか。引き上げたカスタマーハラスメントの事案の問い合わせは、引き上げた事案を読める
   * 人だけが見られる。見られない問い合わせは、無いものとして扱う。
   */
  isInquiryVisible(state: Readonly<{ escalated: boolean }> | null, canReadEscalated: boolean) {
    return state !== null && (!state.escalated || canReadEscalated)
  }
}
