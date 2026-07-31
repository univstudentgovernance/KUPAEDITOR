const $=s=>document.querySelector(s);
const $$=s=>[...document.querySelectorAll(s)];
const sample=`고려대학교 행정학과 학생회칙

제1장 총칙

제1조(목적) 이 회칙은 고려대학교 행정학과 학생회의 민주적인 운영에 필요한 사항을 규정함을 목적으로 한다.

제2조(명칭) 이 회는 고려대학교 행정학과 학생회라 한다.

제3조(회원) ① 이 회의 회원은 고려대학교 행정학과에 재학 중인 학생으로 한다.
② 회원은 이 회의 자치활동에 참여할 권리를 가진다.

부칙

제1조(시행일) 이 회칙은 공포한 날부터 시행한다.`;

let applied=[];
let appliedDraft="";
let draftBuffer="";
let revisionType="일부개정";
let suggestionValue="";
let suggestionTimer=0;
let inspectionResults=[];
let currentRevisionHistory=[];
const clean=t=>t.replace(/\r\n?/g,"\n").replace(/\u00a0/g," ").replace(/[ \t]+\n/g,"\n").replace(/\n{3,}/g,"\n\n").trim();
const joinHeadingAndFirstParagraph=t=>String(t||"").replace(
  /(제\s*\d+\s*조(?:의\s*\d+)?\s*(?:\([^)\n]+\)|【[^】\n]+】))[ \t]*\n[ \t]*(?=①)/g,
  "$1 "
);
const esc=s=>(s||"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const addendaPattern="부\\s*칙(?:\\s*(?:<[^>\\n]*>|〈[^〉\\n]*〉|【[^】\\n]*】|\\([^\\)\\n]*\\)))?";

function splitLaw(text){
  const normalized=clean(text);
  const marker=new RegExp(`(^|\\n)\\s*${addendaPattern}\\s*(?=\\n|$)`,"m").exec(normalized);
  if(!marker)return{main:normalized,addenda:"",hasAddenda:false};
  const start=marker.index+marker[1].length;
  const bodyStart=start+marker[0].slice(marker[1].length).length;
  const laterHeaders=new RegExp(`(^|\\n)\\s*${addendaPattern}\\s*(?=\\n|$)`,"gm");
  const addenda=normalized.slice(bodyStart).replace(laterHeaders,"$1").trim();
  return{main:normalized.slice(0,start).trim(),addenda,hasAddenda:true};
}

function parseSection(text,section){
  const re=/(^|\n)\s*(제\s*\d+\s*조(?:의\s*\d+)?)\s*(\([^)\n]*\)|【[^】\n]*】)?/g;
  const hits=[...text.matchAll(re)];
  return hits.map((m,i)=>{
    const start=m.index+m[1].length,end=i+1<hits.length?hits[i+1].index:text.length;
    const raw=text.slice(start,end).trim(),line=raw.split("\n")[0],ends=[line.indexOf(")"),line.indexOf("】")].filter(x=>x>=0),titleEnd=ends.length?Math.min(...ends):-1;
    return{
      key:m[2].replace(/\s/g,""),
      heading:titleEnd>=0?line.slice(0,titleEnd+1).trim():m[2].replace(/\s/g,""),
      body:titleEnd>=0?(line.slice(titleEnd+1)+"\n"+raw.split("\n").slice(1).join("\n")).trim():"",
      section
    };
  });
}

function articles(text){
  const law=splitLaw(text),result=[];
  const preamble=/(^|\n)\s*전\s*문\s*(?=\n|$)/m.exec(law.main);
  if(preamble){
    const tail=law.main.slice(preamble.index+preamble[0].length);
    const boundary=/(^|\n)\s*(제\s*\d+\s*장|제\s*\d+\s*조)/m.exec(tail);
    result.push({key:"전문",heading:"전문",body:tail.slice(0,boundary?boundary.index:tail.length).trim(),section:"preamble",group:"preamble"});
  }
  return[...result,...inspectionArticles(text).map(item=>({
    key:item.key,heading:item.heading,body:item.body,section:item.section,group:item.group
  }))];
}

function inspectionArticles(text){
  const normalized=text.replace(/\r\n?/g,"\n").replace(/\u00a0/g," ");
  const addendaRe=new RegExp(`(^|\\n)\\s*${addendaPattern}\\s*(?=\\n|$)`,"gm");
  const addendaHits=[...normalized.matchAll(addendaRe)],addenda=addendaHits[0];
  const addendaStart=addenda?addenda.index+addenda[1].length:-1;
  const re=/(^|\n)([ \t]*)(제\s*\d+\s*조(?:의\s*\d+)?)\s*(\([^)\n]*\)|【[^】\n]*】)?/g;
  const hits=[...normalized.matchAll(re)];
  return hits.map((m,index)=>{
    const start=m.index+m[1].length,nextArticle=index+1<hits.length?hits[index+1].index:normalized.length;
    const nextAddenda=addendaHits.find(hit=>hit.index>start)?.index??normalized.length;
    const end=Math.min(nextArticle,nextAddenda);
    const raw=normalized.slice(start,end).trimEnd(),first=raw.split("\n")[0];
    const titleEnd=Math.max(first.indexOf(")"),first.indexOf("】"));
    const number=m[3].replace(/\s/g,""),parts=/제(\d+)조(?:의(\d+))?/.exec(number);
    const section=addendaStart>=0&&start>addendaStart?"addenda":"main";
    const addendaBlock=section==="addenda"?addendaHits.filter(hit=>hit.index<start).length:0;
    return{
      key:number,
      heading:titleEnd>=0?first.slice(0,titleEnd+1).trim():number,
      body:titleEnd>=0?(first.slice(titleEnd+1)+"\n"+raw.split("\n").slice(1).join("\n")).trim():"",
      raw,start,end,
      section,group:section==="addenda"?`addenda:${addendaBlock}`:"main",
      number:Number(parts?.[1]||0),sub:Number(parts?.[2]||0)
    };
  });
}

const circled=["","①","②","③","④","⑤","⑥","⑦","⑧","⑨","⑩","⑪","⑫","⑬","⑭","⑮","⑯","⑰","⑱","⑲","⑳"];
function inspectLaw(text,types,sections,source){
  const items=inspectionArticles(text).filter(x=>sections.has(x.section)),results=[];
  const add=(type,item,message,severity="warning",offset=0,length=null)=>results.push({
    type,item:item?.key||"전체",message,severity,source,
    start:(item?.start||0)+Math.max(0,offset),
    length:Math.max(1,length??item?.heading?.length??1)
  });
  const bySectionKey=new Map();
  items.forEach(item=>{
    const key=item.group+":"+item.key;
    bySectionKey.set(key,[...(bySectionKey.get(key)||[]),item]);
  });
  if(types.has("number")){
    for(const group of bySectionKey.values()){
      if(group.length>1)group.slice(1).forEach(item=>add("조문번호",item,`${item.key}가 같은 구역에서 중복되었습니다.`,"error"));
    }
    items.forEach(item=>{
      const validRound=/^제\d+조(?:의\d+)?\([^)]+\)$/.test(item.heading);
      const validSquare=/^제\d+조(?:의\d+)?【[^】]+】$/.test(item.heading);
      if(!articleTitle(item))add("조문번호",item,"조문 제명이 없거나 괄호가 완성되지 않았습니다.");
      else if(!validRound&&!validSquare)add("조문번호",item,"조문 제명은 ‘제○조(제목)’ 또는 ‘제○조【제목】’ 형식으로 작성하십시오.");
      const doubled=/([①-⑳])\s*\1/.exec(item.body);
      if(doubled)add("조문번호",item,`${doubled[1]} 항 번호가 연속하여 두 번 입력되었습니다.`,"error",item.raw.indexOf(doubled[0]),doubled[0].length);
      const markers=[...item.body.matchAll(/[①-⑳]/g)].map(m=>circled.indexOf(m[0]));
      markers.forEach((value,index)=>{
        if(index&&value<=markers[index-1])add("조문번호",item,`${circled[value]} 항의 순서 또는 중복 여부를 확인하십시오.`);
      });
    });
  }
  if(types.has("order")){
    for(const group of new Set(items.map(x=>x.group))){
      const sequence=items.filter(x=>x.group===group);
      sequence.forEach((item,index)=>{
        if(!index)return;
        const previous=sequence[index-1],before=previous.number*1000+previous.sub,now=item.number*1000+item.sub;
        if(now<=before)add("체계순서",item,`${previous.key} 다음에 ${item.key}가 배치되어 조문 순서가 역행하거나 중복됩니다.`,"error");
        else if(!previous.sub&&!item.sub&&item.number>previous.number+1)add("체계순서",item,`${previous.key} 다음 조문이 ${item.key}입니다. 누락 또는 이동 여부를 확인하십시오.`);
      });
    }
  }
  if(types.has("spacing")){
    items.forEach(item=>{
      const repeated=/[ \t]{2,}/.exec(item.raw);
      if(repeated)add("띄어쓰기",item,"두 칸 이상의 연속된 공백이 있습니다.","warning",repeated.index,repeated[0].length);
      const punctuation=/\s+[,.!?;:]/.exec(item.raw);
      if(punctuation)add("띄어쓰기",item,"문장부호 앞에 불필요한 공백이 있습니다.","warning",punctuation.index,punctuation[0].length);
      const articleSpace=/제\s+\d+\s*조|제\d+\s+조/.exec(item.raw);
      if(articleSpace)add("띄어쓰기",item,"‘제○조’의 조문번호 안에 불필요한 공백이 있습니다.","warning",articleSpace.index,articleSpace[0].length);
      const noSpace=/[①-⑳](?=\S)/.exec(item.body);
      if(noSpace)add("띄어쓰기",item,`${noSpace[0]} 뒤를 띄어 쓰지 않았습니다.`,"warning",item.raw.indexOf(noSpace[0]),noSpace[0].length);
    });
  }
  if(types.has("citation")){
    const all=inspectionArticles(text),mainMap=new Map(),sectionMap=new Map();
    all.forEach(item=>{
      if(item.section==="main"&&!mainMap.has(item.key))mainMap.set(item.key,item);
      const key=item.group+":"+item.key;if(!sectionMap.has(key))sectionMap.set(key,item);
    });
    items.forEach(item=>{
      for(const match of item.body.matchAll(/제\s*(\d+)\s*조(?:의\s*(\d+))?(?:\s*제\s*(\d+)\s*항)?/g)){
        const key=`제${Number(match[1])}조${match[2]?`의${Number(match[2])}`:""}`;
        const localTarget=sectionMap.get(item.group+":"+key);
        const target=item.section==="addenda"?(localTarget||mainMap.get(key)):(mainMap.get(key)||localTarget);
        if(!target){add("인용조문",item,`인용한 ${key}를 찾을 수 없습니다.`,"error",item.raw.indexOf(match[0]),match[0].length);continue}
        if(match[3]){
          const marker=circled[Number(match[3])];
          if(!marker||!target.body.includes(marker))add("인용조문",item,`${key}제${Number(match[3])}항을 인용하지만 해당 항을 찾을 수 없습니다.`,"error",item.raw.indexOf(match[0]),match[0].length);
        }
      }
    });
  }
  if(types.has("abbreviation")){
    const declarations=new Map();
    items.forEach(item=>{
      const unquoted=/이하[^.\n]{0,35}(?:라|이라)\s*한다/.exec(item.body);
      if(unquoted&&!/[“"][^”"]+[”"]/.test(item.body))add("단축용어",item,"단축용어를 선언했으나 용어를 따옴표로 구분하지 않았습니다.","warning",item.raw.indexOf(unquoted[0]),unquoted[0].length);
      for(const match of item.body.matchAll(/이하\s*[“"]([^”"]+)[”"](?:이|라|이라)?\s*한다/g)){
        const term=match[1].trim();
        if(declarations.has(term))add("단축용어",item,`단축용어 “${term}”이 중복하여 정의되었습니다.`);
        else declarations.set(term,item);
        const total=(text.match(new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),"g"))||[]).length;
        if(total<2)add("단축용어",item,`정의한 단축용어 “${term}”이 이후에 사용되지 않습니다.`);
      }
    });
  }
  return results;
}

function articleTitle(article){
  const match=/[\(【]([^\)】]+)[\)】]/.exec(article?.heading||"");
  return match?clean(match[1]).replace(/\s+/g," "):"";
}

function compareTexts(currentText,revisedText){
  const old=articles(currentText),next=articles(revisedText);
  const oldUsed=new Set(),nextUsed=new Set(),pairs=[];
  const oldTitles=new Map(),nextTitles=new Map();
  old.forEach((item,index)=>{
    const title=articleTitle(item);
    if(title){const key=item.group+":"+title;oldTitles.set(key,[...(oldTitles.get(key)||[]),index])}
  });
  next.forEach((item,index)=>{
    const title=articleTitle(item);
    if(title){const key=item.group+":"+title;nextTitles.set(key,[...(nextTitles.get(key)||[]),index])}
  });
  for(const [title,oldIndexes] of oldTitles){
    const nextIndexes=nextTitles.get(title)||[];
    if(oldIndexes.length===1&&nextIndexes.length===1){
      const oi=oldIndexes[0],ni=nextIndexes[0];
      oldUsed.add(oi);nextUsed.add(ni);pairs.push([oi,ni]);
    }
  }
  old.forEach((before,oi)=>{
    if(oldUsed.has(oi))return;
    const ni=next.findIndex((after,index)=>!nextUsed.has(index)&&after.group===before.group&&after.key===before.key);
    if(ni>=0){oldUsed.add(oi);nextUsed.add(ni);pairs.push([oi,ni])}
  });
  const result=[];
  pairs.sort((a,b)=>a[1]-b[1]).forEach(([oi,ni])=>{
    const before=old[oi],after=next[ni];
    const bodyChanged=clean(before.body)!==clean(after.body);
    const headingChanged=clean(before.heading)!==clean(after.heading);
    if(before.key!==after.key)result.push({kind:bodyChanged||articleTitle(before)!==articleTitle(after)?"이동ㆍ개정":"이동",old:before,next:after});
    else if(bodyChanged||headingChanged)result.push({kind:"개정",old:before,next:after});
  });
  old.forEach((item,index)=>{if(!oldUsed.has(index))result.push({kind:"삭제",old:item})});
  next.forEach((item,index)=>{if(!nextUsed.has(index))result.push({kind:"신설",next:item})});
  return result;
}

function changes(){return compareTexts($("#current").value,$("#revised").value)}

function units(body){
  const value=clean(body);
  if(!value)return[];
  const paragraphHits=[...value.matchAll(/(^|\n)\s*([①-⑳])\s*/g)];
  const hits=paragraphHits.length?paragraphHits:[...value.matchAll(/(^|\n)\s*(\d+\.)\s*/g)];
  if(!hits.length)return[{id:"body",text:value}];
  return hits.map((m,i)=>{
    const start=m.index+m[0].length,end=i+1<hits.length?hits[i+1].index:value.length;
    return{id:m[2],text:value.slice(start,end).trim()};
  });
}

function textDifference(before,after){
  before=before||"";after=after||"";
  let prefix=0;
  while(prefix<before.length&&prefix<after.length&&before[prefix]===after[prefix])prefix++;
  let suffix=0;
  while(suffix<before.length-prefix&&suffix<after.length-prefix&&before[before.length-1-suffix]===after[after.length-1-suffix])suffix++;
  return{
    prefix:before.slice(0,prefix),
    oldPart:before.slice(prefix,before.length-suffix),
    newPart:after.slice(prefix,after.length-suffix),
    suffix:before.slice(before.length-suffix)
  };
}

function quoted(value){return`“${String(value).replace(/[“”]/g,'"')}”`}
function hasBatchim(value){
  const chars=[...String(value).trim()],code=chars.length?chars.at(-1).charCodeAt(0):0;
  return code>=0xac00&&code<=0xd7a3&&(code-0xac00)%28!==0;
}
function josa(value,batchim,open){return hasBatchim(value)?batchim:open}
function directionJosa(value){
  const chars=[...String(value).trim()],code=chars.length?chars.at(-1).charCodeAt(0):0;
  if(code<0xac00||code>0xd7a3)return"로";
  const jong=(code-0xac00)%28;
  return jong===0||jong===8?"로":"으로";
}
function unitReference(articleKey,id){
  if(/[①-⑳]/.test(id))return`${articleKey}제${circled.indexOf(id)}항`;
  if(/^\d+\.$/.test(id))return`${articleKey}제${Number(id.slice(0,-1))}호`;
  return articleKey;
}
const objectParticle=ref=>/[조호]$/.test(ref)?"를":"을";
function partialRevision(ref,before,after){
  const diff=textDifference(before,after),unchanged=diff.prefix.length+diff.suffix.length;
  const ratio=unchanged/Math.max(before.length,after.length,1);
  if(Math.max(diff.oldPart.length,diff.newPart.length)>140||ratio<0.45)return"";
  if(diff.oldPart&&diff.newPart)return`${ref} 중 ${quoted(diff.oldPart)}${josa(diff.oldPart,"을","를")} ${quoted(diff.newPart)}${directionJosa(diff.newPart)} 한다.`;
  if(diff.oldPart&&!diff.newPart)return`${ref} 중 ${quoted(diff.oldPart)}${josa(diff.oldPart,"을","를")} 삭제한다.`;
  if(!diff.oldPart&&diff.newPart){
    const anchor=diff.prefix.trim().slice(-24);
    if(anchor)return`${ref} 중 ${quoted(anchor)} 다음에 ${quoted(diff.newPart)}${josa(diff.newPart,"을","를")} 삽입한다.`;
    const next=diff.suffix.trim().slice(0,24);
    if(next)return`${ref} 중 ${quoted(next)} 앞에 ${quoted(diff.newPart)}${josa(diff.newPart,"을","를")} 삽입한다.`;
  }
  return"";
}

function underlinePair(before,after){
  before=before||"";after=after||"";
  let prefix=0;
  while(prefix<before.length&&prefix<after.length&&before[prefix]===after[prefix])prefix++;
  let suffix=0;
  while(suffix<before.length-prefix&&suffix<after.length-prefix&&before[before.length-1-suffix]===after[after.length-1-suffix])suffix++;
  const mark=(text,start,end)=>esc(text.slice(0,start))+"<u>"+esc(text.slice(start,end))+"</u>"+esc(text.slice(end));
  return{
    old:mark(before,prefix,before.length-suffix),
    next:mark(after,prefix,after.length-suffix)
  };
}

function comparisonCells(change){
  if(change.kind==="신설")return{old:"〈신　설〉",next:`<b>${underlinePair("",change.next.heading).next}</b> ${underlinePair("",change.next.body).next}`};
  if(change.kind==="삭제")return{old:`<b>${underlinePair(change.old.heading,"").old}</b> ${underlinePair(change.old.body,"").old}`,next:"〈삭　제〉"};
  const oldUnits=units(change.old.body),newUnits=units(change.next.body);
  const oldMap=new Map(oldUnits.map(x=>[x.id,x.text])),newMap=new Map(newUnits.map(x=>[x.id,x.text]));
  const ids=[...new Set([...oldMap.keys(),...newMap.keys()])];
  const headingDiff=underlinePair(change.old.heading,change.next.heading);
  let oldHtml=`<b>${headingDiff.old}</b>`,newHtml=`<b>${headingDiff.next}</b>`;
  ids.forEach((id,index)=>{
    const a=oldMap.get(id),b=newMap.get(id);
    const separator=index===0?" ":"<br>";
    if(a!==undefined&&b!==undefined&&clean(a)===clean(b)){
      oldHtml+=separator+(id==="body"?"":esc(id)+" ")+"(생　략)";
      newHtml+=separator+(id==="body"?"":esc(id)+" ")+"(현행과 같음)";
    }else{
      const diff=underlinePair(a||"",b||"");
      oldHtml+=separator+(id==="body"?"":esc(id)+" ")+(a===undefined?"〈신　설〉":diff.old);
      newHtml+=separator+(id==="body"?"":esc(id)+" ")+(b===undefined?"〈삭　제〉":diff.next);
    }
  });
  return{old:oldHtml,next:newHtml};
}

function sentence(c){
  const key=(c.next||c.old).key,prefix=(c.next||c.old).section==="addenda"?"부칙 ":"";
  if(c.unmapped)return`전문ㆍ편제 등 중 다음 부분을 다음과 같이 한다.\n${c.next.body}`;
  if((c.next||c.old).section==="preamble")return`전문을 다음과 같이 한다.\n\n전문\n${c.next?.body||""}`;
  if(c.kind==="신설")return`${prefix}${key}를 다음과 같이 신설한다.\n${c.next.heading} ${c.next.body}`;
  if(c.kind==="삭제")return`${prefix}${key}를 삭제한다.`;
  if(c.kind==="이동")return`${prefix}${c.old.key}를 ${c.next.key}로 이동한다.`;
  if(c.kind==="이동ㆍ개정")return`${prefix}${c.old.key}를 ${c.next.key}로 이동하여 다음과 같이 한다.\n${c.next.heading} ${c.next.body}`;
  const before=c.old,after=c.next,oldTitle=articleTitle(before),newTitle=articleTitle(after);
  const oldUnits=units(before.body),newUnits=units(after.body);
  const oldMap=new Map(oldUnits.map(x=>[x.id,x.text])),newMap=new Map(newUnits.map(x=>[x.id,x.text]));
  const sameUnitScheme=oldUnits.length&&newUnits.length&&oldUnits.every(x=>newMap.has(x.id))&&newUnits.every(x=>oldMap.has(x.id));
  const titleChanged=oldTitle!==newTitle;
  if(!sameUnitScheme){
    if(oldUnits.length||newUnits.length){
      const ids=[...new Set([...oldMap.keys(),...newMap.keys()])],lines=[];
      if(titleChanged)lines.push(`${prefix}${key}의 제목 중 ${quoted(oldTitle)}${josa(oldTitle,"을","를")} ${quoted(newTitle)}${directionJosa(newTitle)} 한다.`);
      for(const id of ids){
        const oldText=oldMap.get(id),newText=newMap.get(id),ref=`${prefix}${unitReference(key,id)}`;
        if(oldText===undefined)lines.push(`${ref}${objectParticle(ref)} 다음과 같이 신설한다.\n${id==="body"?"":id+" "}${newText}`);
        else if(newText===undefined)lines.push(`${ref}${objectParticle(ref)} 삭제한다.`);
        else if(clean(oldText)!==clean(newText)){
          const partial=partialRevision(ref,oldText,newText);
          lines.push(partial||`${ref}${objectParticle(ref)} 다음과 같이 한다.\n${id==="body"?"":id+" "}${newText}`);
        }
      }
      if(lines.length)return lines.join("\n\n");
    }
    return`${prefix}${key}를 다음과 같이 한다.\n${after.heading} ${after.body}`;
  }
  const changedIds=oldUnits.filter(x=>clean(x.text)!==clean(newMap.get(x.id)||"")).map(x=>x.id);
  if(titleChanged&&changedIds.length>Math.max(1,oldUnits.length/2))return`${prefix}${key}를 다음과 같이 한다.\n${after.heading} ${after.body}`;
  const lines=[];
  if(titleChanged)lines.push(`${prefix}${key}의 제목 중 ${quoted(oldTitle)}${josa(oldTitle,"을","를")} ${quoted(newTitle)}${directionJosa(newTitle)} 한다.`);
  for(const id of changedIds){
    const ref=`${prefix}${unitReference(key,id)}`,oldText=oldMap.get(id),newText=newMap.get(id);
    const partial=partialRevision(ref,oldText,newText);
    lines.push(partial||`${ref}${objectParticle(ref)} 다음과 같이 한다.\n${id==="body"?"":id+" "}${newText}`);
  }
  return lines.length?lines.join("\n\n"):`${prefix}${key}를 다음과 같이 한다.\n${after.heading} ${after.body}`;
}

function renderCounts(){
  const c=changes();
  $("#oldCount").textContent=articles($("#current").value).filter(x=>x.key!=="전문").length+"개 조문";
  $("#changeCount").textContent=c.length+"개 변경";
}

function runInspection(){
  const source=document.querySelector('input[name="inspectionSource"]:checked')?.value||"revised";
  const text=source==="current"?$("#current").value:$("#revised").value;
  const types=new Set($$('input[name="inspectionType"]:checked').map(x=>x.value));
  const sections=new Set($$('input[name="inspectionSection"]:checked').map(x=>x.value));
  if(!types.size){$("#inspectionSummary").textContent="검사항목을 하나 이상 선택하십시오.";return}
  if(!sections.size){$("#inspectionSummary").textContent="검사대상을 하나 이상 선택하십시오.";return}
  inspectionResults=inspectLaw(text,types,sections,source);
  $("#inspectionSummary").textContent=`조문 검사 결과 · 전체 ${inspectionResults.length}건 · 오류 ${inspectionResults.filter(x=>x.severity==="error").length}건`;
  $("#downloadInspection").disabled=!inspectionResults.length;
  $("#inspectionBody").innerHTML=inspectionResults.length?inspectionResults.map((result,index)=>`<tr data-result="${index}"><td>${index+1}</td><td class="severity-${result.severity}">${esc(result.type)}</td><td>${esc(result.item)}</td><td>${esc(result.message)}</td></tr>`).join(""):`<tr><td colspan="4">선택한 항목에서 발견된 문제가 없습니다.</td></tr>`;
  $$("#inspectionBody [data-result]").forEach(row=>row.onclick=()=>jumpInspection(Number(row.dataset.result)));
}

function jumpInspection(index){
  const result=inspectionResults[index];if(!result)return;
  const editor=result.source==="current"?$("#current"):$("#revised");
  showPage("edit");
  setTimeout(()=>{
    editor.focus({preventScroll:true});editor.setSelectionRange(result.start,result.start+result.length);
    const before=editor.value.slice(0,result.start),lines=before.split("\n").length;
    const lineHeight=parseFloat(getComputedStyle(editor).lineHeight)||30;
    editor.scrollTop=Math.max(0,(lines-3)*lineHeight);
    editor.classList.remove("inspection-target");void editor.offsetWidth;editor.classList.add("inspection-target");
    $("#status").textContent=`조문검사 강조 · ${result.item} · ${result.message}`;
    setTimeout(()=>editor.classList.remove("inspection-target"),1800);
  },350);
}

function downloadInspection(){
  if(!inspectionResults.length)return;
  const quote=value=>`"${String(value).replace(/"/g,'""')}"`;
  const rows=[["번호","검사항목","대상조문","검토결과"],...inspectionResults.map((x,index)=>[index+1,x.type,x.item,x.message])];
  const blob=new Blob(["\ufeff"+rows.map(row=>row.map(quote).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=`${$("#lawName").value||"자치규칙"}_조문검사.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

async function applyChanges(){
  $("#revised").blur();
  await new Promise(resolve=>setTimeout(resolve,60));
  appliedDraft=$("#revised").value;
  $("#applyChanges").disabled=true;
  $("#status").textContent="개정내용을 분석하고 있습니다.";
  try{
    const current=$("#current").value,revised=appliedDraft;
    applied=compareTexts(current,revised);
    if(current!==revised&&!applied.length){
      const index=[...current].findIndex((character,i)=>character!==revised[i]);
      applied.push({
        kind:"개정",unmapped:true,
        old:{key:"조문외",heading:"전문ㆍ편제 등",body:index>=0?current.slice(Math.max(0,index-40),index+80):"",section:"main",group:"main"},
        next:{key:"조문외",heading:"전문ㆍ편제 등",body:index>=0?revised.slice(Math.max(0,index-40),index+80):"",section:"main",group:"main"}
      });
    }
    const oldCount=articles(current).filter(x=>x.key!=="전문").length;
    const newCount=articles(revised).filter(x=>x.key!=="전문").length;
    const denominator=Math.max(oldCount,newCount,1);
    const structural=applied.filter(x=>["신설","삭제"].includes(x.kind)).length;
    revisionType=applied.length/denominator>=0.67||(applied.length/denominator>=0.5&&structural/denominator>=0.25)?"전부개정":"일부개정";
    const draftKey=`kupaeditor:draft:${$("#lawName").value||"자치규칙"}`;
    localStorage.setItem(draftKey,JSON.stringify({content:revised,savedAt:new Date().toISOString()}));
    window.lastSavedDraft="브라우저";
    $("#revisionType").textContent=revisionType;
    $("#revisionType").classList.toggle("full",revisionType==="전부개정");
    if(current===revised){
      throw Error(`현행과 개정안이 완전히 같습니다. 양쪽 모두 ${current.length}자입니다.`);
    }
  }catch(error){
    $("#status").textContent=`반영 실패: ${error.message}`;
    throw error;
  }finally{
    $("#applyChanges").disabled=false;
  }
  const name=$("#lawName").value||"자치규칙";
  $("#tabCount").textContent=`${applied.length}개 변경`;
  const amendmentText=revisionType==="전부개정"
    ?`${name} 전부개정안\n\n${name} 전부를 다음과 같이 개정한다.\n\n${appliedDraft}\n\n부칙\n\n이 규정은 공포 후 48시간이 경과한 날부터 시행한다.`
    :`${name} 일부개정안\n\n${name} 일부를 다음과 같이 개정한다.\n\n${applied.map(sentence).join("\n\n")}\n\n부칙\n\n이 규정은 공포 후 48시간이 경과한 날부터 시행한다.`;
  $("#amendment").textContent=applied.length?amendmentText:"변경된 조문이 없습니다.";
  $("#compareBody").innerHTML=applied.length?applied.map((x,i)=>{
    const cells=comparisonCells(x),kind=(x.next||x.old).section,section=kind==="addenda"?"부칙":kind==="preamble"?"전문":"본칙";
    return`<tr><td><span class="section-label">${section}</span>${cells.old}</td><td><span class="section-label">${section}</span>${cells.next}</td></tr>`;
  }).join(""):`<tr><td colspan="3">변경된 조문이 없습니다.</td></tr>`;
  const now=new Date().toLocaleTimeString("ko-KR",{hour:"2-digit",minute:"2-digit",second:"2-digit"});
  const saved=window.lastSavedDraft?` · ${window.lastSavedDraft} 자동 저장`:"";
  $("#status").textContent=`${now} 개정내용 반영 완료 · ${revisionType} · ${applied.length}개 조문 변경${saved}`;
}

function showResult(tab){
  const comparison=tab==="comparison";
  $("#comparison").hidden=!comparison;
  $("#amendment").hidden=comparison;
  $$(".tabs button").forEach(b=>b.classList.toggle("active",b.dataset.tab===tab));
  if($("#resultTitle"))$("#resultTitle").textContent=comparison?"신ㆍ구조문대비표":"개정문";
}

function showPage(page,resultTab=""){
  $$("[data-page]").forEach(element=>element.hidden=element.dataset.page!==page);
  if(page==="result")showResult(resultTab||"amendment");
  $$(".nav-inner button").forEach(button=>{
    const active=page==="result"?button.dataset.go===(resultTab||"amendment"):button.dataset.go===page;
    button.classList.toggle("active",active);
  });
  window.scrollTo({top:0,behavior:"smooth"});
}

function formattedDate(value){
  if(!value)return"20__년 __월 __일";
  const [y,m,d]=value.split("-");return`${y}년 ${Number(m)}월 ${Number(d)}일`;
}

async function rhwpApi(){
  for(let attempt=0;attempt<100&&!window.rhwpExportTemplate;attempt++)await new Promise(resolve=>setTimeout(resolve,50));
  if(!window.rhwpExportTemplate)throw Error("원본 HWP 편집 엔진을 초기화하지 못했습니다.");
  await window.rhwpReady;
  return window.rhwpExportTemplate;
}

function saveBytes(name,bytes){
  const blob=new Blob([bytes],{type:"application/x-hwp"}),a=document.createElement("a");
  a.href=URL.createObjectURL(blob);a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

async function saveTemplateHwp(kind,name,data){
  $("#status").textContent="첨부한 별지 원본 HWP에 내용을 반영하고 있습니다.";
  await new Promise(resolve=>requestAnimationFrame(()=>resolve()));
  const exporter=await rhwpApi(),bytes=await exporter(kind,data);
  saveBytes(name,bytes);
  $("#status").textContent=`${name}을 첨부 별지 원본 기반 HWP로 저장했습니다.`;
}

function hideSuggestion(){
  suggestionValue="";
  $("#suggestionBar").hidden=true;
}

async function requestSuggestion(){
  const editor=$("#revised"),before=editor.value.slice(0,editor.selectionStart);
  const matches=[...before.matchAll(/(제\s*\d+\s*조(?:의\s*\d+)?)\s*(\([^)\n]*\)|【[^】\n]*】)?/g)];
  if(!matches.length){hideSuggestion();return}
  const currentArticle=matches[matches.length-1];
  try{
    const corpus=await loadSuggestionCorpus();
    const title=(currentArticle[2]||"").replace(/^[\(【]|[\)】]$/g,"").trim();
    const written=before.slice(currentArticle.index+currentArticle[0].length).trim().replace(/\s+/g," ");
    let best=null,bestScore=-1;
    for(const item of corpus){
      const candidate=String(item.text||"").trim().replace(/\s+/g," ");
      const itemTitle=String(item.title||"").trim();
      if(!candidate)continue;
      let score=0,remainder=candidate;
      if(title&&itemTitle===title)score+=120;
      else if(title&&(itemTitle.includes(title)||title.includes(itemTitle)))score+=75;
      if(written){
        if(candidate.startsWith(written)){remainder=candidate.slice(written.length).trim();score+=180+Math.min(written.length,80)}
        else{
          const tail=written.slice(-24),position=candidate.indexOf(tail);
          if(position<0)continue;
          remainder=candidate.slice(position+tail.length).trim();score+=90+tail.length;
        }
      }
      if(remainder.length>=4&&score>bestScore){bestScore=score;best={remainder,item}}
    }
    const result=best&&bestScore>=35?{
      suggestion:best.remainder.slice(0,280),
      source:`${best.item.document||""} ${best.item.number||""}【${best.item.title||""}】`
    }:{suggestion:"",source:""};
    suggestionValue=result.suggestion||"";
    if(!suggestionValue){hideSuggestion();return}
    $("#suggestionText").textContent=suggestionValue;
    $("#suggestionArticle").textContent=`${currentArticle[1].replace(/\s/g,"")}${currentArticle[2]||""} 추천`;
    $("#suggestionSource").textContent=result.source?`출처: ${result.source}`:"";
    $("#suggestionBar").hidden=false;
  }catch(_){hideSuggestion()}
}

function scheduleSuggestion(){
  clearTimeout(suggestionTimer);
  suggestionTimer=setTimeout(requestSuggestion,280);
}

function acceptSuggestion(){
  if(!suggestionValue)return;
  const editor=$("#revised"),start=editor.selectionStart,end=editor.selectionEnd;
  editor.setRangeText(suggestionValue,start,end,"end");
  draftBuffer=editor.value;hideSuggestion();renderCounts();editor.focus();scheduleSuggestion();
}

async function hwpxBytes(bytes){
  const zip=await JSZip.loadAsync(bytes),names=Object.keys(zip.files).filter(n=>/^Contents\/section\d+\.xml$/i.test(n)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  if(!names.length)throw Error("HWPX 본문을 찾지 못했습니다.");
  const out=[];
  for(const n of names){
    const doc=new DOMParser().parseFromString(await zip.file(n).async("text"),"application/xml");
    for(const p of doc.getElementsByTagNameNS("*","p")){
      const t=[...p.getElementsByTagNameNS("*","t")].map(x=>x.textContent||"").join("");
      if(t.trim())out.push(t.trim());
    }
  }
  return clean(out.join("\n"));
}

async function hwpx(file){
  return hwpxBytes(await file.arrayBuffer());
}

async function hwp(file){
  for(let attempt=0;attempt<100&&!window.rhwpExtractHwp;attempt++)await new Promise(resolve=>setTimeout(resolve,50));
  if(!window.rhwpExtractHwp)throw Error("HWP 직접 해석 엔진을 초기화하지 못했습니다.");
  await window.rhwpReady;
  const text=clean(await window.rhwpExtractHwp(await file.arrayBuffer()));
  if(!/제\s*\d+\s*조/.test(text))throw Error("HWP에서 조문을 찾지 못했습니다.");
  return text;
}

async function restoreLatestDraft(lawName,currentText){
  let result=null;
  try{result=JSON.parse(localStorage.getItem(`kupaeditor:draft:${lawName}`)||"null")}catch(_){}
  if(!result?.content||!articles(result.content).length||clean(result.content)===clean(currentText))return null;
  $("#revised").value=clean(result.content);
  draftBuffer=$("#revised").value;
  renderCounts();
  return new Date(result.savedAt||Date.now()).toLocaleString("ko-KR");
}

function comparableLawName(value){
  return String(value||"")
    .replace(/\.(hwp|hwpx|txt)$/ig,"")
    .replace(/\[[^\]]*\]/g,"")
    .replace(/\(\s*\d+\s*\)/g,"")
    .replace(/\d{4}[.\-년]\s*\d{1,2}[.\-월]\s*\d{1,2}일?/g,"")
    .replace(/[^\p{L}\p{N}]/gu,"")
    .toLowerCase();
}

async function lookupKupaHistory(lawName){
  try{
    if(!kupaData)kupaData=await fetchKupaDocuments();
    const target=comparableLawName(lawName);
    if(!target)return[];
    const match=(kupaData.documents||[]).find(document=>{
      const names=[document.name,document.short_name].filter(Boolean).map(comparableLawName);
      return names.some(name=>name===target||(name.length>=6&&(name.includes(target)||target.includes(name))));
    });
    return Array.isArray(match?.revisionHistory)?match.revisionHistory.map(item=>({...item})):[];
  }catch(_){
    return[];
  }
}

async function loadCurrentText(text,lawName,sourceDescription,metadata={}){
  text=joinHeadingAndFirstParagraph(clean(text));
  const parsed=articles(text);
  if(!parsed.length)throw Error("‘제○조’ 형식의 조문을 찾지 못했습니다.");
  let revisionHistory=Array.isArray(metadata.revisionHistory)?metadata.revisionHistory.map(item=>({...item})):[];
  let historyAutomaticallyMatched=false;
  if(!revisionHistory.length){
    revisionHistory=await lookupKupaHistory(lawName);
    historyAutomaticallyMatched=revisionHistory.length>0;
  }
  $("#current").value=$("#revised").value=text;
  draftBuffer=text;
  $("#lawName").value=lawName;
  currentRevisionHistory=revisionHistory;
  $("#lawName").disabled=false;
  $("#revised").disabled=false;
  $("#reset").disabled=false;
  $("#applyChanges").disabled=false;
  $("#draftFileInput").disabled=false;
  $("#runInspection").disabled=false;
  $("#downloadProposal").disabled=$("#downloadComparison").disabled=$("#downloadRule").disabled=false;
  $$('.nav-inner button,.tabs button').forEach(b=>b.disabled=false);
  const law=splitLaw(text),restored=await restoreLatestDraft(lawName,text);
  const extras=[law.hasAddenda?"부칙":"",parsed.some(x=>x.section==="preamble")?"전문":""].filter(Boolean);
  $("#status").textContent=restored
    ?`${sourceDescription}에서 현행 ${parsed.filter(x=>x.key!=="전문").length}개 조문과 개정연혁 ${currentRevisionHistory.length}건을 불러오고, 최신 개정안 ${restored}을 자동 복원했습니다.`
    :`${sourceDescription}에서 ${parsed.filter(x=>x.key!=="전문").length}개 조문을 불러왔습니다.${currentRevisionHistory.length?` 개정연혁 ${currentRevisionHistory.length}건도 ${historyAutomaticallyMatched?"규정명으로 KUPA에서 자동 연결":"연결"}했습니다.`:""}${extras.length?` ${extras.join("과 ")}도 인식했습니다.`:""}`;
  applied=[];appliedDraft="";
  $("#revisionType").textContent="판정 대기";$("#revisionType").classList.remove("full");
  renderCounts();
  $("#tabCount").textContent="0개 변경";
  $("#amendment").textContent="개정 규정안을 수정한 뒤 ‘개정내용 반영’을 누르십시오.";
  $("#compareBody").innerHTML="<tr><td colspan='2'>아직 반영된 개정내용이 없습니다.</td></tr>";
  inspectionResults=[];$("#downloadInspection").disabled=true;
  $("#inspectionSummary").textContent="검사를 실행하지 않았습니다.";
  $("#inspectionBody").innerHTML="<tr><td colspan='4'>검사항목과 대상을 선택한 뒤 ‘검사’를 누르십시오.</td></tr>";
  showPage("edit");
}

$("#current").value="";
$("#revised").value="";
renderCounts();
$("#amendment").textContent="현행 규정을 불러오면 개정문을 만들 수 있습니다.";
$("#compareBody").innerHTML="<tr><td colspan='3'>현행 규정을 먼저 불러오십시오.</td></tr>";
$$('.nav-inner button').filter(b=>b.dataset.go!=="load").forEach(b=>b.disabled=true);
$$('.tabs button').forEach(b=>b.disabled=true);
$("#downloadProposal").disabled=$("#downloadComparison").disabled=$("#downloadRule").disabled=true;
["input","change","compositionend","keyup"].forEach(type=>$("#revised").addEventListener(type,()=>{
  draftBuffer=$("#revised").value;
  renderCounts();
  scheduleSuggestion();
}));
$("#revised").addEventListener("click",scheduleSuggestion);
$("#revised").addEventListener("keydown",event=>{
  if(event.key==="Tab"&&!$("#suggestionBar").hidden){
    event.preventDefault();acceptSuggestion();
  }
});
$("#acceptSuggestion").onclick=acceptSuggestion;
$("#runInspection").onclick=runInspection;
$("#downloadInspection").onclick=downloadInspection;
$("#reset").onclick=()=>{$("#revised").value=$("#current").value;renderCounts()};
$("#applyChanges").addEventListener("click",async()=>{
  try{
    await applyChanges();
    showPage("result","amendment");
  }catch(_){}
});
$("#fileInput").onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  try{
    const ext=f.name.split(".").pop().toLowerCase(),text=ext==="hwpx"?await hwpx(f):ext==="hwp"?await hwp(f):clean(await f.text());
    await loadCurrentText(text,f.name.replace(/\.(hwp|hwpx|txt)$/i,""),f.name);
  }catch(err){$("#status").textContent=err.message}
  e.target.value="";
};

let kupaData=null;
let suggestionCorpusPromise=null;
function loadSuggestionCorpus(){
  if(!suggestionCorpusPromise)suggestionCorpusPromise=fetch("kupa-corpus.json",{cache:"no-store"})
    .then(response=>{if(!response.ok)throw Error(`HTTP ${response.status}`);return response.json()})
    .then(data=>data.items||[])
    .catch(()=>[]);
  return suggestionCorpusPromise;
}
function renderKupaArticle(article){
  const number=String(article?.["조번호"]||"").trim(),title=String(article?.["조제목"]||"").trim();
  const lines=[number+(title?`【${title}】`:"")],content=String(article?.["조내용"]||"").trim();
  if(content)lines[0]+=` ${content}`;
  (article?.["항"]||[]).forEach((paragraph,index)=>{
    const marker=String(paragraph?.["항번호"]||"").trim(),body=String(paragraph?.["항내용"]||"").trim();
    const line=[marker,body].filter(Boolean).join(" ");
    if(index===0&&marker==="①")lines[0]+=` ${line}`;else if(line)lines.push(line);
    (paragraph?.["호"]||[]).forEach(item=>{
      lines.push([item?.["호번호"],item?.["호내용"]].filter(Boolean).join(" "));
      (item?.["목"]||[]).forEach(sub=>lines.push([sub?.["목번호"],sub?.["목내용"]].filter(Boolean).join(" ")));
    });
  });
  return lines;
}
function renderKupaNode(node,kind){
  const lines=[[node?.[`${kind}번호`],node?.[`${kind}제목`]].filter(Boolean).join(" ")];
  const hierarchy=["편","장","절","관"],start=hierarchy.indexOf(kind)+1;
  hierarchy.slice(start).forEach(childKind=>(node?.[childKind]||[]).forEach(child=>lines.push("",...renderKupaNode(child,childKind))));
  (node?.["조"]||[]).forEach(article=>lines.push("",...renderKupaArticle(article)));
  return lines;
}
function kupaDocumentText(data,fallbackName=""){
  const basic=data?.["규정체계도"]?.["기본정보"]||{},body=data?.["규정본문"]||{};
  const lines=[String(basic["규정명"]||fallbackName).trim()];
  if(body["전문"])lines.push("","전문","",String(body["전문"]).trim());
  ["편","장","절","관"].forEach(kind=>(body[kind]||[]).forEach(node=>lines.push("",...renderKupaNode(node,kind))));
  (body["조"]||[]).forEach(article=>lines.push("",...renderKupaArticle(article)));
  (body["부칙"]||[]).forEach(addendum=>{
    const date=String(addendum?.["시행일자"]||addendum?.["의결일자"]||"");
    const formatted=/^\d{8}$/.test(date)?` (${date.slice(0,4)}. ${Number(date.slice(4,6))}. ${Number(date.slice(6,8))}.)`:"";
    lines.push("",`${String(addendum?.["부칙제목"]||"부칙").trim()}${formatted}`);
    if(addendum?.["내용"])lines.push("",String(addendum["내용"]).trim());
    (addendum?.["조"]||[]).forEach(article=>lines.push("",...renderKupaArticle(article)));
  });
  return clean(lines.join("\n"));
}
async function fetchKupaDocuments(){
  const root="https://raw.githubusercontent.com/univstudentgovernance/KUPA/main/";
  const catalogResponse=await fetch(root+"data/catalog.json",{cache:"no-store"});
  if(!catalogResponse.ok)throw Error(`목록 HTTP ${catalogResponse.status}`);
  const catalog=await catalogResponse.json(),entries=(catalog.institutions||[]).flatMap(institution=>institution.documents||[])
    .filter(document=>document.status==="현행"&&document.source);
  const documents=await Promise.all(entries.map(async entry=>{
    const response=await fetch(root+entry.source,{cache:"no-store"});
    if(!response.ok)throw Error(`${entry.display_title||entry.title} HTTP ${response.status}`);
    const data=await response.json(),basic=data?.["규정체계도"]?.["기본정보"]||{};
    return{
      id:basic["규정일련번호"]||entry.regulation_serial_number||entry.id,
      name:basic["규정명"]||entry.display_title||entry.title,
      short_name:basic["약칭"]||(entry.aliases||[])[0]||"",
      effective_date:data?.["규정체계도"]?.["시행일자"]||String(entry.effective_at||"").replaceAll("-",""),
      source_path:entry.source,
      text:kupaDocumentText(data,entry.display_title||entry.title),
      revisionHistory:data?.["제개정정보"]?.["개정연혁"]||data?.["제개정정보"]?.["연혁규정"]||[]
    };
  }));
  return{documents,source_mode:"GitHub Raw 직접 조회",commit:"main"};
}
function kupaDate(value){
  const v=String(value||"");
  return /^\d{8}$/.test(v)?`${v.slice(0,4)}.${v.slice(4,6)}.${v.slice(6,8)} 시행`:"시행일 미상";
}
function renderKupaList(){
  const query=$("#kupaSearch").value.trim().toLowerCase();
  const docs=(kupaData?.documents||[]).filter(doc=>[doc.name,doc.short_name,doc.id].some(v=>String(v||"").toLowerCase().includes(query)));
  $("#kupaList").innerHTML=docs.length?docs.map((doc,index)=>`<button class="kupa-item" type="button" data-kupa-index="${index}" role="listitem"><b>${esc(doc.name)}</b><span>${esc(doc.id)} · ${kupaDate(doc.effective_date)} · ${articles(doc.text).filter(x=>x.key!=="전문").length}개 조문</span></button>`).join(""):`<p class="kupa-empty">검색 결과가 없습니다.</p>`;
  $$("#kupaList [data-kupa-index]").forEach((button,index)=>button.onclick=async()=>{
    const doc=docs[index];
    try{
      await loadCurrentText(doc.text,doc.name,`자치법제센터 ${doc.id} (${kupaDate(doc.effective_date)})`,{revisionHistory:doc.revisionHistory});
      $("#kupaDialog").close();
    }catch(error){$("#kupaSource").textContent=`불러오기 실패: ${error.message}`}
  });
}
$("#openKupa").onclick=async()=>{
  $("#kupaDialog").showModal();
  $("#kupaSearch").value="";
  $("#kupaSource").textContent="자치법제센터의 최신 현행 규정을 조회하고 있습니다.";
  $("#kupaList").innerHTML="<p class='kupa-empty'>자치법제센터 규정 목록을 읽는 중입니다.</p>";
  try{
    kupaData=await fetchKupaDocuments();
    $("#kupaSource").textContent=`자치법제센터 · 최신 현행 규정 ${kupaData.documents.length}건 · GitHub 직접 연동 · ${kupaData.source_mode||"직접 조회"} · ${String(kupaData.commit).slice(0,7)}`;
  }catch(error){
    $("#kupaSource").textContent=`자치법제센터 목록을 읽지 못했습니다: ${error.message}`;
    $("#kupaList").innerHTML="<p class='kupa-empty'>인터넷 연결과 GitHub 접속 상태를 확인하십시오.</p>";
    return;
  }
  renderKupaList();
  $("#kupaSearch").focus();
};
$("#kupaSearch").oninput=renderKupaList;
$("#closeKupa").onclick=()=>$("#kupaDialog").close();

$("#draftFileInput").onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  try{
    const ext=f.name.split(".").pop().toLowerCase(),text=ext==="hwpx"?await hwpx(f):ext==="hwp"?await hwp(f):clean(await f.text());
    if(!articles(text).length)throw Error("개정안 파일에서 ‘제○조’ 형식의 조문을 찾지 못했습니다.");
    $("#revised").value=joinHeadingAndFirstParagraph(text);draftBuffer=$("#revised").value;applied=[];appliedDraft="";
    $("#revisionType").textContent="판정 대기";$("#revisionType").classList.remove("full");
    $("#tabCount").textContent="0개 변경";renderCounts();scheduleSuggestion();
    $("#amendment").textContent="불러온 개정안을 확인한 뒤 ‘개정내용 반영’을 누르십시오.";
    $("#compareBody").innerHTML="<tr><td colspan='2'>아직 반영된 개정내용이 없습니다.</td></tr>";
    $("#status").textContent=`${f.name}을 개정안으로 불러왔습니다. 현행과 비교하려면 ‘개정내용 반영’을 누르십시오.`;
  }catch(err){$("#status").textContent=err.message}
  e.target.value="";
};

$$(".tabs button").forEach(b=>b.onclick=()=>showResult(b.dataset.tab));
$$(".nav-inner button").forEach(b=>b.onclick=()=>{
  if(["amendment","comparison"].includes(b.dataset.go))showPage("result",b.dataset.go);
  else showPage(b.dataset.go);
});
$("#downloadProposal").onclick=async()=>{try{
  const name=$("#lawName").value||"자치규칙";
  await saveTemplateHwp("proposal",`${name}_${revisionType}안.hwp`,{
    name,revisionType,date:formattedDate($("#proposalDate").value),
    proposer:$("#proposer").value,reason:$("#proposalReason").value,
    summary:$("#proposalSummary").value
  });
}catch(e){$("#status").textContent=`저장 실패: ${e.message}`}};
$("#downloadComparison").onclick=async()=>{try{
  const name=$("#lawName").value||"자치규칙";
  const style='font-family:바탕;font-size:11pt;line-height:200%;text-align:justify';
  const rows=applied.map(change=>{const cells=comparisonCells(change);return{oldHtml:`<p style="${style}">${cells.old}</p>`,newHtml:`<p style="${style}">${cells.next}</p>`}});
  await saveTemplateHwp("comparison",`${name}_신구조문대비표.hwp`,{rows});
}catch(e){$("#status").textContent=`저장 실패: ${e.message}`}};
$("#downloadRule").onclick=async()=>{try{
  const name=$("#lawName").value||"자치규칙";
  const dateSuffix=$("#proposalDate").value?`_${$("#proposalDate").value.replaceAll("-","")}`:"";
  await saveTemplateHwp("rule",`${name}_개정규정${dateSuffix}.hwp`,{
    name,
    source:appliedDraft||$("#revised").value,
    revisionHistory:currentRevisionHistory,
    proposalDate:$("#proposalDate").value,
    revisionType
  });
}catch(e){$("#status").textContent=`저장 실패: ${e.message}`}};
$("#help").onclick=()=>$("#guide").showModal();
$("#closeGuide").onclick=()=>$("#guide").close();
