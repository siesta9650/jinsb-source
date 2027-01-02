// Both probes are narrow but have one row per physical pixel. Search only
// for upward motion, so a fixed status bar or tab bar cannot be the match.
function scrollMatch(a,b,width,height) {
  const top=Math.ceil(height*.035),bottom=height-top;
  const minShift=Math.max(8,Math.round(height*.018));
  const stride=Math.max(1,Math.floor(height/300));
  const cols=width-6;
  const energy=new Float32Array(height),moved=new Uint8Array(height);
  let changed=0;
  for(let y=top;y<bottom;y++){
    let total=0,sum=0,edge=0;
    const row=y*width;
    for(let i=row+3;i<row+width-3;i++){
      total+=Math.abs(a[i]-b[i]);
      sum+=b[i];
      edge+=Math.abs(b[i]-b[i-width]);
    }
    const mean=sum/cols;
    let variation=0;
    for(let i=row+3;i<row+width-3;i++)variation+=Math.abs(b[i]-mean);
    energy[y]=(variation+edge*.45)/cols;
    if(total>cols*2){moved[y]=1;changed++}
  }
  if(changed<height*.02)return 'same';
  function rate(d,step) {
    let total=0,start=0,hits=0,score=0,first=0,last=0,count=0;
    for(let y=top;y+d<bottom;y+=step){
      if(!moved[y]||!moved[y+d]||energy[y]<2.5)continue;
      const row=y*width,offset=d*width;
      let error=0;
      for(let i=row+3;i<row+width-3;i++)error+=Math.abs(a[i+offset]-b[i]);
      const cost=error/cols/Math.min(13,energy[y]+1);
      if(cost<.48){
        if(!hits)start=y;
        total+=1-cost*1.7;
        hits++;
        if(total>score){score=total;first=start;last=y;count=hits}
      }else{
        // End a run in stationary UI, but tolerate a clock or a small animation.
        total-=1.6;
        if(total<=0){total=0;hits=0}
      }
    }
    return {d,score,first,last,count};
  }
  const candidates=[];
  let best={score:0};
  for(let d=minShift;d<=height*.84;d++){
    const r=rate(d,stride);
    if(r.score>best.score)best=r;
    candidates.push(r);
  }
  if(best.score<Math.max(5,height/stride*.022))return 'overlap';
  if(candidates.some(r=>Math.abs(r.d-best.d)>minShift && r.score>best.score*.8))return 'ambiguous';
  const center=best.d;
  best=rate(center,1);
  for(let i=-2;i<=2;i++) {
    const r=rate(center+i,1);
    if(r.score>best.score)best=r;
  }
  if(best.last-best.first<height*.065 || best.count<height*.022)return 'overlap';
  // Cut in the shared moving content, keeping the first header and last footer.
  return [best.d,Math.round((best.first+best.last)/2)];
}
