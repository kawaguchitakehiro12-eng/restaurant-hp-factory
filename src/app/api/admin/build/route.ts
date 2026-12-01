import {NextResponse} from 'next/server';
import {requireOperatorApi} from '@/lib/auth/operator';
export async function GET(){
 const denied=await requireOperatorApi();if(denied)return denied;
 const sha=process.env.VERCEL_GIT_COMMIT_SHA;
 return NextResponse.json({build:process.env.VERCEL_ENV==='preview'&&sha&&/^[a-f0-9]{40}$/i.test(sha)?sha.slice(0,7):null},{headers:{'Cache-Control':'private, no-store'}});
}
