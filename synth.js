const LeafCore = require('../src/leafcore.js');
// synthetic: 1600x1200, 40 px/cm, paper, rotated envelope, two leaves of known area, a soft shadow + noise
function make(rotDeg, shadow, ppc=40){
  const w=1600,h=1200,d=new Uint8ClampedArray(w*h*4);
  const th=rotDeg*Math.PI/180, c=Math.cos(th), s=Math.sin(th);
  let leafPx=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    let r=60,g=70,b=50; // dark field
    if(x>100&&x<1500&&y>60&&y<1140){r=225;g=228;b=235;}
    if(shadow && x>300&&x<700&&y>200&&y<900){r-=45;g-=45;b-=40;}
    // envelope centered 1100,600, 5.7x8.9 cm, rotated
    const dx=x-1100,dy=y-600,u=dx*c+dy*s,v=-dx*s+dy*c;
    if(Math.abs(u)<5.7*ppc/2&&Math.abs(v)<8.9*ppc/2){r=230;g=160;b=70;}
    // leaves: 0.8x14 cm and 0.6x10 cm rectangles
    let leaf=false;
    if(Math.abs(x-400)<0.4*ppc&&Math.abs(y-600)<7*ppc) leaf=true;
    if(Math.abs(x-600)<0.3*ppc&&Math.abs(y-550)<5*ppc) leaf=true;
    if(leaf){r=50;g=110;b=40;leafPx++; if(shadow&&x>300&&x<700&&y>200&&y<900){r-=20;g-=30;b-=20;}}
    const n=()=>Math.round((Math.random()-0.5)*16);
    const i=(y*w+x)*4; d[i]=r+n();d[i+1]=g+n();d[i+2]=b+n();d[i+3]=255;
  }
  return {img:{width:w,height:h,data:d}, truth: leafPx/(ppc*ppc)};
}
for (const [rot,sh,mode] of [[0,false,'gray'],[17,false,'gray'],[-35,false,'gray'],[17,true,'gray'],[17,true,'color']]){
  const {img,truth}=make(rot,sh);
  const r=LeafCore.analyze(img,{mode});
  console.log(`rot ${rot} shadow ${sh} mode ${mode}: truth ${truth.toFixed(3)} measured ${r.totalCm2.toFixed(3)} err ${(100*(r.totalCm2/truth-1)).toFixed(2)}% pxPerCm ${r.pxPerCm.toFixed(2)} pieces ${r.nPieces}`, r.flags);
}
