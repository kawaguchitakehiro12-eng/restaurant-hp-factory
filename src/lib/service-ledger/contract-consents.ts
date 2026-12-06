export const CONTRACT_CONSENT_KEYS=['monthly_price','no_initial_fee','no_proration','minimum_six_months','no_early_cancellation','minimum_total','automatic_renewal','automatic_card_payment','next_month_twentieth','arrears_policy','terms','privacy'] as const;
export type ContractConsents=Record<typeof CONTRACT_CONSENT_KEYS[number],boolean>;
export const CONTRACT_CONSENT_LABELS:Record<typeof CONTRACT_CONSENT_KEYS[number],string>={
 monthly_price:'月額料金（税込）',
 no_initial_fee:'初期費用なし',
 no_proration:'初月日割りなし',
 minimum_six_months:'契約開始月を含む最低利用期間6か月',
 no_early_cancellation:'最低利用期間中は解約不可',
 minimum_total:'最低利用期間の料金総額',
 automatic_renewal:'最低利用期間終了後は1か月単位で自動更新',
 automatic_card_payment:'クレジットカードによる自動決済',
 next_month_twentieth:'利用月の翌月20日に通常決済',
 arrears_policy:'未収時の公開停止・強制解約条件',
 terms:'利用規約',
 privacy:'プライバシーポリシー',
};
