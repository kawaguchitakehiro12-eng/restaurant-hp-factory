'use client';
import {useEffect,useState} from 'react';
export function PreviewBuildBadge(){
 const [build,setBuild]=useState<string|null>(null);
 useEffect(()=>{const controller=new AbortController();void fetch('/api/admin/build',{cache:'no-store',signal:controller.signal}).then(r=>r.ok?r.json():null).then(v=>{if(typeof v?.build==='string'&&/^[a-f0-9]{7}$/.test(v.build))setBuild(v.build);}).catch(()=>{});return()=>controller.abort();},[]);
 return build?<small aria-label="検証Build">Preview Build {build}</small>:null;
}
