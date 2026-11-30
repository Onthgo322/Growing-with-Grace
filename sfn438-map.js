// SFN 438 (2-2025), coordinates measured on official 1088 x 1408 rendering.
// Coordinates are top-origin; scale to actual PDF page size.
(function(g){
const textFields={'Program Name':[53,190,700],'Telephone Number':[765,190,260],'Child name':[53,238,700],Age:[925,238,100],'Date of Incident':[53,286,188],'Time of Incident':[252,286,140],'Name of Legal Guardian or Parent Notified':[517,286,505],'Notified By':[53,334,700],'Time Notified':[765,334,145],'Other location':[760,430,256],'Describe Equipment Involved':[53,477,970],'Fall height':[350,523,87],'Type of surface':[565,523,169],'Depth of surface':[868,523,112],'Other cause':[183,605,600],'Describe Incident':[53,650,970],'Other injury type':[183,760,600],'Other trunk location':[376,980,350],'Other arm location':[592,940,145],'Other leg location':[880,940,143],'Describe Injury':[53,1060,970],'Describe Action Taken':[53,1108,970],'Follow-up Plan':[53,1228,970],'Staff Signature':[53,1276,740],'Staff signature date':[813,1276,210]};
const checks={};
function add(prefix,items){for(const [k,x,y] of items)checks[prefix+k]=[x,y];}
add('Location: ',[['On Site',325,356],['Off Site',485,356],['Bathroom',61,384],['Doorway',61,404],['Hall',61,424],['Kitchen',189,384],['Vehicle',189,404],['Outside',189,424],['Playground',325,384],['Field Trip',325,404],['Unknown location',325,424],['Classroom',485,384],['Office',485,404],['Lunchroom',629,384],['Large Muscle Room/Gym',629,404]]);
add('Cause: ',[['Fall to surface',61,520],['Fall from running or tripping',61,540],['Injured by object',61,560],['Insect sting/bite',61,580],['Hit or pushed',309,540],['Slipped',309,560],['Eating or choking',309,580],['Pinched by equipment',509,560],['Pinched by person',509,580],['Bitten by human',661,560],['Bitten by animal',661,580],['Motor Vehicle',805,540],['Cut',805,560],['Unknown/not witnessed',805,580]]);
add('Injury type: ',[['Bite',61,696],['Crushing injury',61,716],['Sliver',61,736],['Burn',389,696],['Skinned/Scrape',389,716],['Broken bone',389,736],['Bump',557,696],['Nose Bleed',557,716],['Puncture',557,736],['Scratch',693,696],['Sprain/Strain',693,716],['Bruise or swelling',693,736],['Sting',845,696],['Loss of consciousness',845,716]]);
add('Body location: ',[['Scalp',61,832],['Face',61,852],['Ear',61,872],['Right Ear',125,872],['Left Ear',173,872],['Eye',61,892],['Right Eye',125,892],['Left Eye',173,892],['Nose',61,912],['Mouth',61,932],['Teeth',61,952],['Tongue',61,972],['Lip',61,992],['Forehead',61,1012],['Neck',245,832],['Collar Bone',245,852],['Chest',245,872],['Stomach',245,892],['Buttocks',245,912],['Genital Area',245,932],['Right Shoulder',349,952],['Left Shoulder',397,952],['Right Arm',517,812],['Left Arm',565,812],['Arm',469,832],['Elbow',469,852],['Wrist',469,872],['Hand',469,912],['Thumb',469,892],['Finger',469,912],['Right Leg',797,812],['Left Leg',845,812],['Leg',757,832],['Ankle',757,852],['Foot',757,872],['Knee',757,892],['Toe',757,912]]);
// The state form has no generic Hand checkbox: preserve it in the arm other field.
delete checks['Body location: Hand'];
async function populate(template,row,lib=g.PDFLib){
const doc=await lib.PDFDocument.load(template,{ignoreEncryption:false});if(doc.getPageCount()!==1)throw Error('Expected one-page SFN 438');const page=doc.getPage(0),{width,height}=page.getSize(),sx=width/1088,sy=height/1408,font=await doc.embedFont(lib.StandardFonts.Helvetica),sigFont=await doc.embedFont(lib.StandardFonts.TimesRomanItalic);
const d={...row.details};d['Child name']=row.child_name||d['Child name'];if(d['Body location: Hand']==='Yes')d['Other arm location']=[d['Other arm location'],'Hand'].filter(Boolean).join('; ');
const yes=k=>d[k]===true||d[k]==='Yes';const tick=(x,y)=>{page.drawLine({start:{x:(x-4)*sx,y:height-(y-4)*sy},end:{x:(x+4)*sx,y:height-(y+4)*sy},thickness:0.9});page.drawLine({start:{x:(x-4)*sx,y:height-(y+4)*sy},end:{x:(x+4)*sx,y:height-(y-4)*sy},thickness:0.9});};
function write(v,x,y,w,signature=false){if(v==null||v==='')return;const t=String(v).replace(/\s+/g,' ').trim(),f=signature?sigFont:font;let size=10*sx;const max=w*sx;size=Math.min(size,max/Math.max(1,f.widthOfTextAtSize(t,1)));if(size<5*sx)throw Error('Field too long for official form: '+t.slice(0,35));page.drawText(t,{x:x*sx,y:height-y*sy,size,font:f});}
function time(k,a,b){const v=d[k];if(!v)return;const m=String(v).match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);if(!m)return;const h=Number(m[1]);const mer=m[3]?.toUpperCase()||(h>=12?'PM':'AM');d[k]=(h%12||12)+':'+m[2];tick(...(mer==='AM'?a:b));}
time('Time of Incident',[405,280],[461,280]);time('Time Notified',[917,328],[981,328]);
for(const [k,xy] of Object.entries(textFields))write(d[k],...xy,k==='Staff Signature');
for(const [k,xy] of Object.entries(checks))if(yes(k))tick(...xy);
if(d.Gender==='Male')tick(774,231);if(d.Gender==='Female')tick(846,231);
if(d['Bite: skin broken?']==='Yes')tick(253,696);if(d['Bite: skin broken?']==='No')tick(309,696);
if(d['Medical attention required?']==='Yes')tick(453,1132);if(d['Medical attention required?']==='No')tick(525,1132);
for(const [k,x,y] of [['Other location',629,424],['Other cause',61,600],['Other injury type',61,756],['Other trunk location',245,972],['Other arm location',469,932],['Other leg location',757,932]])if(d[k])tick(x,y);
if(yes('Cause: Pinched by equipment')||yes('Cause: Pinched by person'))tick(485,540);
if(yes('Cause: Bitten by human')||yes('Cause: Bitten by animal'))tick(637,540);
if(yes('Body location: Right Shoulder')||yes('Body location: Left Shoulder'))tick(245,952);
const signatures=row.signatures||[];if(signatures.length){write(signatures.map(s=>s.signature).join('; '),53,1324,740,true);write(new Date(signatures[0].signed_at).toLocaleDateString('en-US',{timeZone:'America/Chicago'}),813,1324,210);}
if(row.test===true)write('FICTIONAL TEST - NOT FOR FILING',650,125,370);
return doc.save();
}
g.GWGSFN438={populate,textFields,checks};
})(globalThis);
