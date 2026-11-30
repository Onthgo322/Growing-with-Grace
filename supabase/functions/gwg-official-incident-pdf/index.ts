import * as PDFLib from "npm:pdf-lib@1.17.1";
import "./sfn438-map.js";
const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, x-client-info, content-type","Content-Type":"application/json"};
Deno.serve(async(req)=>{
if(req.method==="OPTIONS")return new Response(null,{headers});
if(req.method!=="POST")return new Response("Method not allowed",{status:405,headers});
try{
const token=req.headers.get("Authorization");if(!token)return new Response("Unauthorized",{status:401,headers});
const base=Deno.env.get("SUPABASE_URL")!, key=Deno.env.get("SUPABASE_ANON_KEY")!;
async function rpc(name:string,body:object){const r=await fetch(base+"/rest/v1/rpc/"+name,{method:"POST",headers:{Authorization:token!,apikey:key,"Content-Type":"application/json"},body:JSON.stringify(body)});if(!r.ok)throw new Error("Database request failed: "+r.status);return await r.json();}
const pending=await rpc("gwg_official_pdf_pending",{});if(!pending.length)return Response.json({filed:0,failed:0},{headers});
const t=await fetch("https://www.nd.gov/eforms/Doc/sfn00438.pdf");if(!t.ok)throw new Error("Official template unavailable");
const template=new Uint8Array(await t.arrayBuffer());
let filed=0,failed=0;
for(const p of pending){try{const s=p.snapshot;if(s.report?.["Form revision"]!=="SFN 438 (2-2025)")throw Error("Unsupported revision");const bytes=await (globalThis as any).GWGSFN438.populate(template,{details:s.report,child_name:s.report["Child name"],signatures:s.signatures},PDFLib);let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));if(await rpc("gwg_official_pdf_save",{i:p.archive_id,b:btoa(binary)}))filed++;else failed++;}catch{failed++;}}
return Response.json({filed,failed},{headers});
}catch{return Response.json({error:"Official PDF processing unavailable; reports remain queued."},{status:500,headers});}
});