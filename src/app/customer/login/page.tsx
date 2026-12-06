import {CustomerLogin} from "@/components/customer/CustomerLogin";
import Link from 'next/link';
import {guestSupportPreviewEnabled} from '@/lib/service-ledger/config';
export default function Page(){return <><CustomerLogin/>{guestSupportPreviewEnabled()&&<p><Link href="/customer/login-help">ログインに関するお問い合わせ</Link></p>}</>;}
