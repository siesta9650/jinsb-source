// Only reorder the request. A Vision observation's index and normalized
// rectangle stay paired for its entire lifetime, even for identical strings.
function translationPlan(rows,rect,deepL,maxChars=4000) {
  const [, ,width,height]=rect;
  const lines=rows.map((row,id)=>{
    const [x,y,w,h]=row.box;
    return {id,x:x*width,y:(1-y-h)*height,w:w*width,h:h*height,
      text:row.text.replace(/[\r\n\u2028\u2029]+/g,' ').trim()};
  });
  const reading=lines.filter(l=>l.w>1 && l.h>1 && l.x<width && l.y<height &&
    l.x+l.w>0 && l.y+l.h>0 && /\p{L}/u.test(l.text)).sort((a,b)=>a.y-b.y || a.x-b.x);
  const blocks=[];
  for (const line of reading) {
    let closest=null,score=Infinity;
    for (const block of blocks) {
      const first=block[0],last=block[block.length-1];
      const h=Math.min(last.h,line.h),gap=line.y-last.y-last.h;
      if (gap<-.32*h || gap>1.3*h || Math.max(last.h,line.h)>h*1.6) continue;
      const overlap=Math.min(last.x+last.w,line.x+line.w)-Math.max(last.x,line.x);
      if (overlap<.58*Math.min(last.w,line.w)) continue;
      const dx=first.x-line.x,dw=first.w-line.w;
      const indent=Math.min(Math.abs(dx),Math.abs(dx+dw/2),Math.abs(dx+dw));
      if (indent<=1.25*h && gap+indent<score) { closest=block;score=gap+indent; }
    }
    if (closest) closest.push(line); else blocks.push([line]);
  }

  // Keep whole paragraphs together whenever possible. A split paragraph
  // carries neighboring lines in the DeepL context, never as extra outputs.
  const limit=deepL?50:96, batches=[];
  let batch=null;
  for (const block of blocks) {
    for (let from=0;from<block.length;) {
      let end=from,chars=0;
      while (end<block.length && end-from<limit && chars+block[end].text.length<=maxChars)
        chars+=block[end++].text.length+1;
      if (end===from) return null;
      if (!batch || batch.length+chars>maxChars+1 || batch.count+end-from>limit) {
        batch={parts:[],contexts:[],length:0,count:0};batches.push(batch);
      }
      batch.parts.push(block.slice(from,end).map(line=>line.id));
      batch.count+=end-from;batch.length+=chars;
      if (deepL) {
        const context=block.slice(Math.max(0,from-2),end+2).map(line=>line.text).reduce((left,right)=>{
          const tight=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}、。）」』]$/u.test(left) &&
            /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}（「『、。]/u.test(right);
          return left+(tight?'':' ')+right;
        });
        batch.contexts.push(context);
      }
      from=end;
    }
  }
  return {lines,batches};
}
