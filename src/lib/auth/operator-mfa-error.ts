/** Fixed messages only: never expose provider text, codes entered by the user, QR or secrets. */
export function operatorMfaError(error:unknown){
 const code=error&&typeof error==='object'&&'code'in error?String(error.code):'';
 switch(code){
  case 'mfa_factor_not_found':return '認証の登録情報が古くなっています。ページを再読み込みし、現在の登録情報でやり直してください。（MFA_FACTOR_NOT_FOUND）';
  case 'mfa_verification_failed':case 'mfa_verification_rejected':return '6桁コードが登録情報と一致しません。読み取った認証アプリの最新コードを確認してください。繰り返し失敗する場合は入力を止めてお知らせください。（MFA_CODE_MISMATCH）';
  case 'mfa_challenge_expired':return '認証要求の有効時間が切れました。新しい6桁コードで再試行してください。（MFA_CHALLENGE_EXPIRED）';
  case 'session_not_found':case 'refresh_token_not_found':case 'bad_jwt':return 'ログイン状態を確認できません。運営者ログインから入り直してください。（MFA_SESSION_REQUIRED）';
  case 'over_request_rate_limit':return '認証の試行回数が多いため制限されています。連続操作を止め、時間をおいてお試しください。（MFA_RATE_LIMIT）';
  case 'mfa_factor_name_conflict':return '認証アプリの登録が既にあります。再登録せず、ページを再読み込みしてください。（MFA_ALREADY_ENROLLED）';
  default:return '認証サービスから結果を確認できません。入力内容や認証設定は変更していません。ページを再読み込みして接続状態を確認してください。（MFA_SERVICE_UNAVAILABLE）';
 }
}
