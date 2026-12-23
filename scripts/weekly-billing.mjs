// Scheduled weekly billing. Friday primary run and weekend catch-up in America/Chicago.
// Requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and BILLING_USER_ID secrets.
// Deliberately refuses to charge unless billing is explicitly enabled for a child.
const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY,owner=process.env.BILLING_USER_ID;
const dryRun=process.env.BILLING_DRY_RUN!=='false';

const headers={apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'};
async function query(table,params=''){const r=await fetch(url+'/rest/v1/'+table+'?'+params,{headers});if(!r.ok)throw Error(table+' read failed '+r.status+': '+await r.text());return r.json();}
const chicago=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit',weekday:'short'});
const shift=(s,n)=>{const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
// A delayed scheduled run uses the most recent local Friday, not the actual run date.
// Friday and its weekend retries all address exactly the same service week.
function billingFriday(date){
 const parts=Object.fromEntries(chicago.formatToParts(date).map(x=>[x.type,x.value]));
 const daysSinceFriday={Fri:0,Sat:1,Sun:2,Mon:3,Tue:4,Wed:5,Thu:6}[parts.weekday];
 return shift([parts.year,parts.month,parts.day].join('-'),-daysSinceFriday);
}
const iso=billingFriday(new Date());
const weekStart=shift(iso,3),weekEnd=shift(iso,7);
function serviceSegments(start,end,entry,amount,split){
 const cents=Math.round(amount*100);
 if(!split)return [{week_start:start,week_end:end,entry_date:entry,amount:cents/100,notes:''}];
 const segments=[];
 for(let i=0;i<5;i++){
  const day=shift(start,i),month=day.slice(0,7),daily=Math.round(cents*(i+1)/5)-Math.round(cents*i/5);
  let s=segments[segments.length-1];
  if(!s||s.week_start.slice(0,7)!==month){s={week_start:day,week_end:day,entry_date:entry.slice(0,7)===month?entry:day,amountCents:0};segments.push(s);}
  s.week_end=day;s.amountCents+=daily;
 }
 return segments.map(({amountCents,...s})=>({...s,amount:amountCents/100,notes:'Calendar-month tuition allocation; weekly rate divided across five service weekdays.'}));
}
function overlaps(t,row){return t.child_id===row.child_id&&t.entry_type==='Charge'&&String(t.category||'').toUpperCase()!=='CCAP'&&t.week_start<=row.week_end&&t.week_end>=row.week_start;}
function covered(t,row){return overlaps(t,row)&&t.week_start<=row.week_start&&t.week_end>=row.week_end;}
// Safe self-tests: no database access or billing writes.
if(process.env.BILLING_SELF_TEST==='true'){
 const assert=(condition,label)=>{if(!condition)throw Error('Self-test failed: '+label);console.log('PASS '+label);};
 const testAge=(birth,monday)=>ageOn(birth,shift(monday,-1));
 const segments=serviceSegments('2026-12-28','2027-01-01','2026-12-25',220.50,true);
 assert(segments.length===2&&segments[0].amount===176.4&&segments[1].amount===44.1&&segments[1].entry_date==='2027-01-01','Monthly split across year end');
 assert(serviceSegments('2026-11-02','2026-11-06','2026-10-30',245,true)[0].entry_date==='2026-11-02','Entry assigned to service month');
 assert(serviceSegments('2026-12-28','2027-01-01','2026-12-25',220.51,true).reduce((a,b)=>a+Math.round(b.amount*100),0)===22051,'Split preserves total cents');
 assert(serviceSegments('2026-12-28','2027-01-01','2026-12-25',245,false).length===1,'Ordinary weekly billing remains unchanged');
 const r={...segments[1],child_id:'a'},q={...segments[0],child_id:'a',entry_type:'Charge',category:'Regular daycare'};
 assert(!overlaps(q,r),'Separate calendar-month segments are not duplicates');
 assert(covered({...q,week_end:'2027-01-01'},r),'Existing whole-week charge prevents duplicate segment');
 for(const d of ['2026-12-11T18:15:00Z','2026-12-12T09:19:48Z','2026-12-13T18:15:00Z','2026-12-14T08:00:00Z']){
  assert(billingFriday(new Date(d))==='2026-12-11','Friday/catch-up uses original billing date: '+d);
 }
 assert(billingFriday(new Date('2026-12-18T18:15:00Z'))==='2026-12-18','Next Friday uses next billing date');
 assert(billingFriday(new Date('2026-07-11T02:00:00Z'))==='2026-07-10','Chicago summer timezone is honored');
 assert(testAge('2024-11-07','2026-11-09')===2,'Saturday birthday applies next Monday');
 assert(testAge('2024-11-08','2026-11-09')===2,'Sunday birthday applies next Monday');
 assert(testAge('2024-11-07','2026-11-02')===1,'No early rate increase');
 assert(testAge('2024-11-07','2026-11-16')===2,'New rate continues following week');
 assert(testAge('2024-11-06','2026-11-09')===2,'Friday birthday from previous week recognized');
 assert(testAge('2024-11-10','2026-11-09')===1,'Tuesday birthday waits until next Monday');
 assert(testAge('2024-11-11','2026-11-09')===1,'Wednesday birthday waits until next Monday');
 assert(testAge('2024-11-12','2026-11-09')===1,'Thursday birthday waits until next Monday');
 assert(testAge('2024-11-13','2026-11-09')===1,'Friday birthday waits until next Monday');
 assert(testAge('2024-11-09','2026-11-09')===1,'Monday birthday does not change current week');
 assert(testAge('2024-11-09','2026-11-16')===2,'Monday birthday changes following week');
 assert(alreadyCharged('a',[{child_id:'a',entry_type:'Charge',category:'Regular daycare'}]),'Existing weekly charge is skipped');
 assert(!alreadyCharged('a',[{child_id:'a',entry_type:'Charge',category:'CCAP'}]),'CCAP-only charge is not treated as regular charge');
 process.exit(0);
}

if(!url||!key||!owner)throw Error('Missing required billing secrets; no charges created');
const [children,rates,existing]=await Promise.all([
 query('daycare_children','select=*&user_id=eq.'+encodeURIComponent(owner)),
 query('daycare_rates','select=*&user_id=eq.'+encodeURIComponent(owner)),
 query('daycare_transactions','select=child_id,entry_type,category,week_start,week_end&user_id=eq.'+encodeURIComponent(owner)+'&week_start=lte.'+weekEnd+'&week_end=gte.'+weekStart)
]);
function ageOn(birth,date){let y=+date.slice(0,4)- +birth.slice(0,4);if(date.slice(5)<birth.slice(5))y--;return y;}
function category(c){if(!c.date_of_birth||c.rate_category==='Before/After School Care')return c.rate_category;
// Rate changes only after birthday week. Age as of Monday sets the rate for the whole week.
const age=ageOn(c.date_of_birth,shift(weekStart,-1));
return age<2?'Infant':age<3?'2-Year':age<4?'3-Year':age<5?'4-Year':'5–12 Years';
}
function alreadyCharged(childId,transactions){return transactions.some(t=>t.child_id===childId&&t.entry_type==='Charge'&&String(t.category||'').toUpperCase()!=='CCAP');}
const candidates=[];
const skipped=[];
const billingErrors=[];
function childLabel(c){return c.name||[c.first_name,c.last_name].filter(Boolean).join(' ')||String(c.id);}
function skip(c,reason){skipped.push({name:childLabel(c),reason});}
for(const c of children){
 if(c.auto_weekly_billing!==true)continue;
 if(c.non_billable===true){skip(c,'Non-billable');continue;}
 if(c.receives_ccap===true){skip(c,'CCAP enabled');continue;}
 if(c.child_status!=='Active'||c.active===false){skip(c,'Status: '+String(c.child_status));continue;}
 if(c.first_day_of_care&&c.first_day_of_care>weekStart){skip(c,'Care starts after billing week begins: '+c.first_day_of_care+' (review if partial)');continue;}
 if(c.last_day_of_care&&c.last_day_of_care<weekStart){skip(c,'Last day of care before billing week: '+c.last_day_of_care);continue;}
 if(c.last_day_of_care&&c.last_day_of_care<weekEnd){skip(c,'Partial week ending '+c.last_day_of_care+' requires review');continue;}
 if(c.split_billing_by_month!==true&&alreadyCharged(c.id,existing)){skip(c,'Already has a charge for billing week');continue;}
 const cat=category(c);
 const rate=rates.filter(r=>r.category===cat&&r.effective_date<=weekStart).sort((a,b)=>b.effective_date.localeCompare(a.effective_date))[0];
 const amount=c.rate_type==='fixed'?Number(c.fixed_weekly_rate):rate?Number(rate.school_day)*(1-Number(c.employee_discount_percent||0)/100):NaN;
 if(!Number.isFinite(amount)||amount<=0){skip(c,'Missing or invalid rate for '+String(cat));billingErrors.push(childLabel(c)+': missing or invalid rate for '+String(cat));continue;}
 for(const segment of serviceSegments(weekStart,weekEnd,iso,amount,c.split_billing_by_month===true)){
  const row={user_id:owner,child_id:c.id,entry_type:'Charge',category:'Regular daycare',payment_method:null,...segment};
  if(existing.some(t=>covered(t,row))){skip(c,'Existing charge covers '+row.week_start+' to '+row.week_end);continue;}
  if(existing.some(t=>overlaps(t,row))){billingErrors.push(childLabel(c)+': overlapping charge requires review '+row.week_start+' to '+row.week_end);continue;}
  candidates.push(row);
 }
}
console.log('Friday '+iso+': '+candidates.length+' eligible weekly charges');
console.log('Auto billing checked: '+children.filter(c=>c.auto_weekly_billing===true).length);
for(const row of candidates){const c=children.find(c=>c.id===row.child_id);console.log('ELIGIBLE: '+childLabel(c)+' | amount: '+row.amount.toFixed(2)+' | '+row.week_start+' to '+row.week_end);}
for(const item of skipped)console.log('SKIPPED: '+item.name+' | '+item.reason);
if(dryRun){console.log('DRY RUN ONLY: no charges will be saved. Eligible count: '+candidates.length);process.exit(0);}
if(!candidates.length){if(billingErrors.length)throw Error('Billing errors: '+billingErrors.join('; '));console.log('No new charges needed; all eligible children already billed or skipped.');process.exit(0);}
if(process.env.BILLING_LIVE_APPROVED!=='true')throw Error('Live billing is locked pending final approval; no charges saved');
// Recheck each row immediately before insertion. A database uniqueness constraint is still recommended for concurrency safety.
for(const row of candidates){
 const found=await query('daycare_transactions','select=child_id,entry_type,category,week_start,week_end&user_id=eq.'+encodeURIComponent(owner)+'&child_id=eq.'+row.child_id+'&entry_type=eq.Charge&week_start=lte.'+row.week_end+'&week_end=gte.'+row.week_start);
 if(found.some(t=>covered(t,row))){console.log('Skipped already charged '+row.child_id);continue;}
 if(found.some(t=>overlaps(t,row))){billingErrors.push(row.child_id+': overlapping charge requires review');continue;}
 const r=await fetch(url+'/rest/v1/daycare_transactions',{method:'POST',headers:{...headers,Prefer:'return=minimal'},body:JSON.stringify(row)});
 if(!r.ok)throw Error('Charge save failed for '+row.child_id+': '+r.status+' '+await r.text());
 console.log('Saved weekly charge for '+row.child_id);
}
// Verify persisted weekly charges after all writes; a failed verification makes the
// scheduled GitHub Actions run fail, triggering the user's failure notification.
const verified=await query('daycare_transactions','select=child_id,entry_type,category,week_start,week_end&user_id=eq.'+encodeURIComponent(owner)+'&week_start=lte.'+weekEnd+'&week_end=gte.'+weekStart);
const missing=candidates.filter(row=>!verified.some(t=>covered(t,row)));
for(const row of missing){const c=children.find(c=>String(c.id)===String(row.child_id));billingErrors.push(childLabel(c||row)+': weekly charge was not found after saving');}
if(billingErrors.length){console.error('BILLING VERIFICATION FAILED:\\n'+billingErrors.join('\\n'));process.exitCode=1;}
else console.log('BILLING VERIFICATION PASSED: all '+candidates.length+' expected new weekly charges are present.');
