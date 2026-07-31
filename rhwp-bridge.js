import init, { HwpDocument } from "./vendor/rhwp/rhwp.js";

let measureContext=null;
globalThis.measureTextWidth=(font,text)=>{
  if(!measureContext)measureContext=document.createElement("canvas").getContext("2d");
  measureContext.font=font||"10pt Batang";
  return measureContext.measureText(text).width;
};

const ready=init({module_or_path:new URL("./vendor/rhwp/rhwp_bg.wasm",import.meta.url)});
const templatePaths={
  proposal:"./templates/form1.hwp",
  comparison:"./templates/form2.hwp",
  rule:"./templates/form3.hwp"
};
async function templateDocument(kind){
  await ready;
  const response=await fetch(templatePaths[kind],{cache:"no-store"});
  if(!response.ok)throw Error(`별지 원본을 불러오지 못했습니다: ${kind}`);
  return new HwpDocument(new Uint8Array(await response.arrayBuffer()));
}

function setParagraph(doc,index,text){
  const length=doc.getParagraphLength(0,index);
  if(length)doc.replaceText(0,index,0,length,String(text??""));
  else if(text)doc.insertText(0,index,0,String(text));
}

function clearCell(doc,parentPara,controlIndex,cellIndex){
  const count=doc.getCellParagraphCount(0,parentPara,controlIndex,cellIndex);
  const last=Math.max(0,count-1);
  const end=doc.getCellParagraphLength(0,parentPara,controlIndex,cellIndex,last);
  doc.deleteRangeInCell(0,parentPara,controlIndex,cellIndex,0,0,last,end);
}

function richTextFromHtml(html){
  const root=document.createElement("div");
  root.innerHTML=html||"";
  let text="";
  const bold=[],underline=[];
  const walk=node=>{
    if(node.nodeType===Node.TEXT_NODE){text+=node.nodeValue||"";return}
    if(node.nodeType!==Node.ELEMENT_NODE)return;
    if(node.tagName==="BR"){text+="\n";return}
    const start=text.length;
    [...node.childNodes].forEach(walk);
    const end=text.length;
    if(node.tagName==="B"||node.tagName==="STRONG")bold.push([start,end]);
    if(node.tagName==="U")underline.push([start,end]);
  };
  [...root.childNodes].forEach(walk);
  // 글자 속성 범위는 위에서 수집한 원문 위치를 그대로 사용한다.
  // 여기서 trim/개행 축약을 하면 HWP에 삽입된 문자열과 범위가 달라져
  // 특히 왼쪽 '현행' 셀의 밑줄이 다른 글자에 적용되거나 사라질 수 있다.
  return{text,bold,underline};
}

function setCellRich(doc,parentPara,controlIndex,cellIndex,html){
  clearCell(doc,parentPara,controlIndex,cellIndex);
  const rich=richTextFromHtml(html);
  if(!rich.text)return;
  doc.insertTextInCell(0,parentPara,controlIndex,cellIndex,0,0,rich.text);
  rich.bold.filter(([start,end])=>end>start).forEach(([start,end])=>{
    doc.applyCharFormatInCell(0,parentPara,controlIndex,cellIndex,0,start,end,JSON.stringify({bold:true}));
  });
  rich.underline.filter(([start,end])=>end>start).forEach(([start,end])=>{
    doc.applyCharFormatInCell(0,parentPara,controlIndex,cellIndex,0,start,end,JSON.stringify({underline:true,underlineType:"Bottom"}));
  });
}

function verifyAndExport(doc){
  let verification=null;
  try{verification=JSON.parse(doc.exportHwpVerify())}catch(_){}
  const bytes=doc.exportHwp();
  if(verification?.recovered&&verification.pageCountAfter>0)return bytes;

  // 일부 큰 표에서는 exportHwpVerify가 false를 반환해도 실제 산출물은
  // 정상적으로 다시 열리는 경우가 있다. 동일 바이트를 직접 재로드하여
  // 문서 유효성을 한 번 더 확인하고, 진짜 손상일 때만 저장을 막는다.
  let reopened=null;
  try{
    reopened=new HwpDocument(bytes);
    if(reopened.pageCount()>0)return bytes;
  }catch(_){}
  finally{reopened?.free()}
  throw Error("원본 HWP 재직렬화 검증에 실패했습니다.");
}

async function exportProposal(data){
  const doc=await templateDocument("proposal");
  try{
    const lines=String(data.summary||"").split(/\r?\n/).filter(line=>line.trim());
    setParagraph(doc,1,`${data.name} ${data.revisionType}안`);
    setParagraph(doc,4,`발의연월일 : ${data.date}`);
    setParagraph(doc,5,`발의자 : ${data.proposer||"________________"}`);
    setParagraph(doc,9,`  ${data.reason||"(내용)"}`);
    setParagraph(doc,14,lines[0]||"가. (소제목)");
    setParagraph(doc,15,lines.slice(1).join("\n")||"  (내용)");
    setParagraph(doc,17,"");
    setParagraph(doc,18,"");
    doc.deleteParagraph(0,21);
    doc.deleteParagraph(0,20);
    return verifyAndExport(doc);
  }finally{doc.free()}
}

async function exportComparison(data){
  const doc=await templateDocument("comparison");
  try{
    const changes=data.rows||[];
    const desiredRows=Math.max(2,changes.length+1);
    let dimensions=JSON.parse(doc.getTableDimensions(0,1,0));
    while(dimensions.rowCount>desiredRows){
      doc.deleteTableRow(0,1,0,dimensions.rowCount-1);
      dimensions=JSON.parse(doc.getTableDimensions(0,1,0));
    }
    while(dimensions.rowCount<desiredRows){
      doc.insertTableRow(0,1,0,dimensions.rowCount-1,true);
      dimensions=JSON.parse(doc.getTableDimensions(0,1,0));
    }
    const rows=changes.length?changes:[{
      oldHtml:'<p style="font-family:바탕;font-size:11pt;line-height:200%">변경된 조문이 없습니다.</p>',
      newHtml:'<p style="font-family:바탕;font-size:11pt;line-height:200%">변경된 조문이 없습니다.</p>'
    }];
    rows.forEach((row,index)=>{
      const left=(index+1)*2,right=left+1;
      setCellRich(doc,1,0,left,row.oldHtml);
      setCellRich(doc,1,0,right,row.newHtml);
    });
    return verifyAndExport(doc);
  }finally{doc.free()}
}

function articleNumber(value){
  const match=/^제\s*(\d+)\s*조(?:의\s*(\d+))?/.exec(String(value||"").trim());
  return match?{major:Number(match[1]),minor:Number(match[2]||0),label:`${Number(match[1])}${match[2]?`의${Number(match[2])}`:""}`}:null;
}

function tocLines(source){
  const rawLines=String(source||"").split(/\r?\n/),nodes=[],articles=[];
  rawLines.forEach((raw,index)=>{
    const line=raw.trim();
    if(/^전\s*문$/.test(line))nodes.push({index,level:0,label:"전문",indent:""});
    const heading=/^(제\s*\d+\s*(편|장|절|관))\s*(.*)$/.exec(line);
    if(heading){
      const level={편:1,장:2,절:3,관:4}[heading[2]];
      nodes.push({index,level,label:`${heading[1].replace(/\s+/g,"")}${heading[3]?` ${heading[3].trim()}`:""}`,indent:"  ".repeat(Math.max(0,level-2))});
    }
    const number=articleNumber(line);
    if(number)articles.push({index,...number});
    if(/^부\s*칙(?:\s|\(|【|〈|<|$)/.test(line))nodes.push({index,level:1,label:line,indent:""});
  });
  const output=nodes.map((node,nodeIndex)=>{
    const marginLevel=Math.max(0,node.level-2);
    if(node.label==="전문"||/^부\s*칙/.test(node.label))return{text:node.label,distribute:false,marginLevel};
    const nextBoundary=nodes.slice(nodeIndex+1).find(candidate=>candidate.level>0&&candidate.level<=node.level);
    const scoped=articles.filter(article=>article.index>node.index&&(!nextBoundary||article.index<nextBoundary.index));
    if(!scoped.length)return{text:node.label,distribute:false,marginLevel};
    const range=scoped.length===1?scoped[0].label:`${scoped[0].label}~${scoped.at(-1).label}`;
    const prefix=node.label+" ";
    const font="bold 10pt Batang";
    // 나눔 정렬이 남는 폭을 균등하게 배분하므로, 셀 전체 폭보다 약간
    // 짧게 계산해 긴 제목에서도 줄바꿈 없이 오른쪽 범위를 맞춘다.
    const targetWidth=marginLevel?470:490;
    const fixedWidth=measureTextWidth(font,`${prefix} ${range}`);
    const hyphenWidth=Math.max(2,measureTextWidth(font,"-"));
    const leaderCount=Math.max(8,Math.min(90,Math.floor((targetWidth-fixedWidth)/hyphenWidth)));
    return{text:`${prefix}${"-".repeat(leaderCount)} ${range}`,distribute:true,marginLevel};
  });
  return output.length?output:[{text:"목차",distribute:false,marginLevel:0}];
}

function ruleLineFormat(line){
  if(/^전\s*문$/.test(line)||/^제\s*\d+\s*장/.test(line))return{fontSize:1600,bold:true};
  if(/^제\s*\d+\s*절/.test(line))return{fontSize:1300,bold:true};
  if(/^부\s*칙$/.test(line))return{fontSize:1000,bold:true};
  return{fontSize:1000,bold:false};
}

function ruleParagraphFormat(line){
  const format={alignment:"justify",lineSpacing:200,lineSpacingType:"Percent"};
  if(/^\d+\.\s*/.test(line))format.marginLeft=529;
  return format;
}

function compactRuleSource(source){
  const input=String(source||"").replace(/\r\n?/g,"\n").split("\n"),output=[];
  const headingOnly=/^(제\s*\d+\s*조(?:의\s*\d+)?\s*(?:\([^)\n]+\)|【[^】\n]+】))\s*$/;
  const structural=/^(?:전\s*문|부\s*칙(?:\s|\(|【|〈|<|$)|제\s*\d+\s*(?:편|장|절|관|조))/;
  for(let index=0;index<input.length;index++){
    const line=input[index].trim(),heading=headingOnly.exec(line);
    if(!heading){output.push(line);continue}
    let next=index+1;
    while(next<input.length&&!input[next].trim())next++;
    const firstBody=input[next]?.trim()||"";
    if(firstBody&&!structural.test(firstBody)){
      output.push(`${heading[1]} ${firstBody}`);
      index=next;
    }else{
      output.push(line);
    }
  }
  return output.join("\n");
}

function articleHeadingLength(line){
  const match=/^(제\s*\d+\s*조(?:의\s*\d+)?)(?:\s*(\([^)\n]+\)|【[^】\n]+】))?/.exec(String(line||""));
  return match?match[0].length:0;
}

async function exportRule(data){
  const doc=await templateDocument("rule");
  try{
    doc.beginBatch();
    try{
      setParagraph(doc,1,data.name);
      setParagraph(doc,2,"");
      const dateText=value=>{
        const digits=String(value||"").replace(/\D/g,"");
        return digits.length===8?`${digits.slice(0,4)}. ${Number(digits.slice(4,6))}. ${Number(digits.slice(6,8))}.`:"20__. __. __.";
      };
      const history=(Array.isArray(data.revisionHistory)?data.revisionHistory:[]).map(item=>({
        date:item?.일자||item?.의결일자||item?.시행일자||"",
        type:item?.구분||"개정"
      }));
      history.push({date:data.proposalDate||"",type:data.revisionType||"일부개정"});
      const historyLines=history.map(item=>`${dateText(item.date)} ${item.type}`);
      clearCell(doc,4,0,0);
      clearCell(doc,4,0,1);
      clearCell(doc,4,0,2);
      const left=historyLines.filter((_,index)=>index%2===0).join("\n");
      const right=historyLines.filter((_,index)=>index%2===1).join("\n");
      if(left)doc.insertTextInCell(0,4,0,0,0,0,left);
      if(right)doc.insertTextInCell(0,4,0,2,0,0,right);
      doc.applyParaFormatInCell(0,4,0,0,0,JSON.stringify({alignment:"right",lineSpacing:160,lineSpacingType:"Percent"}));
      doc.applyParaFormatInCell(0,4,0,2,0,JSON.stringify({alignment:"right",lineSpacing:160,lineSpacingType:"Percent"}));
      clearCell(doc,6,0,0);
      const toc=tocLines(data.source);
      toc.forEach((item,index)=>{
        if(item.text)doc.insertTextInCell(0,6,0,0,index,0,item.text);
        if(index<toc.length-1)doc.splitParagraphInCell(0,6,0,0,index,item.text.length);
      });
      toc.forEach((item,index)=>doc.applyParaFormatInCell(0,6,0,0,index,JSON.stringify({
        alignment:item.distribute?"distribute":"left",
        lineSpacing:180,
        lineSpacingType:"Percent",
        marginLeft:item.marginLevel*1000,
        marginRight:0,
        keepLines:true,
        singleLine:true
      })));
      for(let index=33;index>=9;index--)doc.deleteParagraph(0,index);
      const compactSource=compactRuleSource(data.source);
      const lines=compactSource.split(/\r?\n/).map(line=>line.trim());
      while(lines.length&&(!lines[0]||lines[0]===String(data.name||"").trim()))lines.shift();
      for(const line of [...lines].reverse()){
        doc.insertParagraph(0,8);
        if(line)doc.insertText(0,8,0,line);
        if(line){
          doc.applyCharFormat(0,8,0,line.length,JSON.stringify(ruleLineFormat(line)));
          const headingLength=articleHeadingLength(line);
          if(headingLength)doc.applyCharFormat(0,8,0,headingLength,JSON.stringify({fontSize:1000,bold:true}));
          doc.applyParaFormat(0,8,JSON.stringify(ruleParagraphFormat(line)));
        }
      }
      doc.deleteParagraph(0,8+lines.length);
    }finally{
      doc.endBatch();
    }
    return verifyAndExport(doc);
  }finally{doc.free()}
}

async function extractHwp(bytes){
  await ready;
  const doc=new HwpDocument(new Uint8Array(bytes));
  try{
    const output=[];
    for(let section=0;section<doc.getSectionCount();section++){
      for(let para=0;para<doc.getParagraphCount(section);para++){
        const length=doc.getParagraphLength(section,para);
        const text=length?doc.getTextRange(section,para,0,length).trim():"";
        if(text)output.push(text);
      }
    }
    return output.join("\n");
  }finally{doc.free()}
}

window.rhwpReady=ready;
window.rhwpExtractHwp=extractHwp;
window.rhwpExportTemplate=async(kind,data)=>{
  if(kind==="proposal")return exportProposal(data);
  if(kind==="comparison")return exportComparison(data);
  if(kind==="rule")return exportRule(data);
  throw Error("지원하지 않는 별지 유형입니다.");
};
