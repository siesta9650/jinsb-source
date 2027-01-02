// A line break from OCR is a position, not necessarily a sentence break.
function joinOCR(left,right){
  const adjacent=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}、。！？）」』]$/u.test(left) &&
    /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}「『（]/u.test(right);
  return left+(adjacent || /^[,.;:!?、。！？，；：）」』]/u.test(right) ? '' : ' ')+right;
}
function translationBlocks(boxes){
  const blocks=[];
  const rows=boxes.filter(b=>b.w>1&&b.h>1&&/\p{L}/u.test(b.text)).sort((a,b)=>a.y-b.y||a.x-b.x);
  for(const row of rows){
    let best=null,score=Infinity;
    // Find the preceding line of the same column. Use the first line as an
    // anchor too, so neighboring columns cannot drift into one another.
    for(const block of blocks){
      const first=block.rows[0],last=block.rows.at(-1);
      const h=Math.min(row.h,last.h),gap=row.y-last.y-last.h;
      if(gap<-.28*h || gap>1.15*h || Math.max(row.h,last.h)>h*1.5 ||
         block.text.length+row.text.length+1>4000)continue;
      const overlap=Math.min(last.x+last.w,row.x+row.w)-Math.max(last.x,row.x);
      if(overlap<Math.min(last.w,row.w)*.6)continue;
      const dx=row.x-first.x,dw=row.w-first.w;
      const align=Math.min(Math.abs(dx),Math.abs(dx+dw/2),Math.abs(dx+dw));
      if(align>1.12*h || /^(?:[•●▪■◆▶]|[-–—]\s|\d{1,3}[.)、]\s)/u.test(row.text))continue;
      const distance=gap+align;
      if(distance<score){score=distance;best=block}
    }
    if(best){
      best.rows.push(row);best.text=joinOCR(best.text,row.text);
    }else blocks.push({rows:[row],text:row.text});
  }
  return blocks;
}

const googleFont=px=>'500 '+px+'px -apple-system,BlinkMacSystemFont,"PingFang TC",sans-serif';
const googleGraphemes=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'grapheme'}):null;
function layoutTranslation(ctx,rows,value){
  // Fit the paragraph into the original line strips. Filling only these
  // strips leaves the gutters, other columns, masks and artwork untouched.
  const rtl=/^[\s\d\p{P}]*[\u0590-\u08ff]/u.test(value);
  const slots=rows.map(row=>{
    const room=row.w+(rtl?0:row.extra);
    const inset=Math.min(Math.floor(row.w*.05),Math.max(1,Math.floor(row.h*.08)));
    return {...row,room,inset,width:Math.max(1,room-2*inset)};
  });
  const height=Math.min(...slots.map(s=>s.h));
  ctx.font=googleFont(40);
  const glyphs=googleGraphemes?Array.from(googleGraphemes.segment(value),g=>g.segment):Array.from(value);
  const widths=new Map();
  const advances=glyphs.map(c=>{
    if(!widths.has(c))widths.set(c,c==='\n'?0:ctx.measureText(c).width/40);
    return widths.get(c);
  });
  // Prefer breaks between words, after punctuation or between CJK
  // characters. Only split inside a word if it cannot fit on a full line.
  const punctuation=/[,.;:!?、。！？，；：）」』]/u;
  const breaks=glyphs.map((c,i)=>(punctuation.test(c)||/[\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(c)) &&
    !/^[,.;:!?、。！？，；：）」』]/u.test(glyphs[i+1]||''));
  function wrap(px,perRow,hard){
    let i=0;
    const lines=[];
    for(const slot of slots){
      const parts=[];
      for(let n=0;n<perRow&&i<glyphs.length;n++){
        while(i<glyphs.length && /^\s+$/u.test(glyphs[i]))i++;
        if(i===glyphs.length)break;
        const start=i;
        let used=0,cut=start;
        while(i<glyphs.length){
          if(hard && glyphs[i]==='\n')break;
          const advance=glyphs[i]==='\n' ? .28 : advances[i];
          if((used+advance)*px>slot.width)break;
          used+=advance;
          if(breaks[i])cut=i+1;
          i++;
        }
        if(i===start)break;
        if(i<glyphs.length && !/\s/u.test(glyphs[i]) && cut>start)i=cut;
        parts.push({start,end:i,width:slot.width});
      }
      lines.push(parts);
    }
    return i===glyphs.length?lines:null;
  }
  // Measure once when the result arrives, not during drawing or export.
  // Keep Google's line breaks when they fit, otherwise reflow freely.
  let size=0,lines;
  for(const perRow of [1,2]){
    let hi=.78*height/perRow,lo=size;
    if(hi<=lo)break;
    for(let n=0;n<9;n++){
      const px=n?(lo+hi)/2:hi;
      const fitted=wrap(px,perRow,false);
      if(fitted){
        size=lo=px;lines=fitted;
        if(n===0)break;
      }else hi=px;
    }
    if(value.includes('\n') && lo>0){
      const kept=wrap(size,perRow,true);
      if(kept)lines=kept;
    }
  }
  if(!lines)throw Error('draw');
  // Balance a wrapped sentence at a word or punctuation boundary rather
  // than leaving a few trailing characters alone on the following line.
  const parts=lines.flat();
  const prefix=[0];
  advances.forEach((width,i)=>prefix.push(prefix[i]+size*width));
  for(let i=1;i<parts.length;i++){
    const a=parts[i-1],b=parts[i];
    if(glyphs.slice(a.start,b.end).includes('\n'))continue;
    let best=Infinity;
    for(let cut=a.start+1;cut<b.end;cut++){
      if(!breaks[cut-1])continue;
      const left=(prefix[cut]-prefix[a.start])/a.width;
      const right=(prefix[b.end]-prefix[cut])/b.width;
      if(left>1||right>1)continue;
      const cost=Math.abs(left-right)-(punctuation.test(glyphs[cut-1]) ? .2 : 0);
      if(cost<best){best=cost;a.end=b.start=cut}
    }
  }
  return slots.map((slot,i)=>({...slot,type:'translation',rtl,size:Math.max(1,size),
    lines:lines[i].map(p=>glyphs.slice(p.start,p.end).join('').replace(/\s+/g,' ').trim())}));
}
function paintTranslation(ctx,o){
  const {x,y,w,h,background:[r,g,b],lines,size,rtl,room,width,inset}=o;
  ctx.save();
  ctx.beginPath();ctx.rect(x,y,room,h);ctx.clip();
  ctx.fillStyle='rgb('+[r,g,b].join(',')+')';
  ctx.fillRect(x,y,w,h);
  const lum=[r,g,b].map(n=>n<11?n/3294.6:((n/255+.055)/1.055)**2.4);
  ctx.fillStyle=lum[0]*.2126+lum[1]*.7152+lum[2]*.0722>.179?'#000':'#fff';
  ctx.textBaseline='middle';ctx.direction=rtl?'rtl':'ltr';ctx.textAlign=rtl?'right':'left';
  ctx.font=googleFont(size);
  lines.forEach((line,i)=>ctx.fillText(line,rtl?x+w-inset:x+inset,y+(i+.5)*h/lines.length,width));
  ctx.restore();
}
