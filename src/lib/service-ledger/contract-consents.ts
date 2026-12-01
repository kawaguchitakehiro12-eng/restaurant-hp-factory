export const CONTRACT_CONSENT_KEYS=['monthly_price','no_initial_fee','no_proration','minimum_six_months','no_early_cancellation','minimum_total','automatic_renewal','automatic_card_payment','next_month_twentieth','arrears_policy','terms','privacy'] as const;
export type ContractConsents=Record<typeof CONTRACT_CONSENT_KEYS[number],boolean>;
