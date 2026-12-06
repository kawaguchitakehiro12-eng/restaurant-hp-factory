import Link from 'next/link';
import {notFound} from 'next/navigation';
import {GuestSupportForm} from '@/components/customer/GuestSupportForm';
import {guestSupportPreviewEnabled} from '@/lib/service-ledger/config';

export default function Page(){
 if(!guestSupportPreviewEnabled())notFound();
 return <main className="admin-card">
  <h1>ログインに関するお問い合わせ</h1>
  <p>検証用の窓口です。架空のメールアドレスと、個人情報や認証情報を含まない画像を使ってください。</p>
  <GuestSupportForm/>
  <Link href="/customer/login">ログインに戻る</Link>
 </main>;
}
