// MAIN world. Keep only on-screen layout in memory, never send page text to the network.
(() => {
  let book='', chapters=[], initial=0, version=0, last='';
  const layout=new WeakMap();
  const observer=new MutationObserver(entries=>{
    for(const change of entries) for(const node of change.addedNodes){
      if(node.nodeName!=='SCRIPT') continue;
      const src=node.textContent;
      if(!src.startsWith('window.__INITIAL_STATE__=')) continue;
      try{
        const s=JSON.parse(src.slice(src.indexOf('=')+1).split(';(function(){')[0].replace(/;$/,''));
        const reader=Object.values(s).find(x=>x?.currentChapter && x.bookId && x.chapterInfos);
        if(!reader) continue;
        book=String(reader.bookId);
        chapters=reader.chapterInfos.map(c=>({uid:+c.chapterUid,title:c.title}));
        initial=+reader.currentChapter.chapterUid;
        observer.disconnect();
      }catch{}
    }
  });
  observer.observe(document,{subtree:true,childList:true});
  addEventListener('load',()=>observer.disconnect(),{once:true});
  const proto=CanvasRenderingContext2D.prototype;
  const fill=proto.fillText, clear=proto.clearRect;
  proto.clearRect=function(...args){
    const r=clear.apply(this,args);
    if(layout.has(this.canvas)&&args[0]<=0&&args[1]<=0){
      layout.delete(this.canvas);version++;
    }
    return r;
  };
  proto.fillText=function(text,x,y,...args){
    const result=fill.call(this,text,x,y,...args);
    try{
      const canvas=this.canvas;
      if(!canvas.closest('.wr_canvasContainer') || typeof text!=='string') return result;
      const t=this.getTransform(), m=this.measureText(text);
      let map=layout.get(canvas);
      if(!map)layout.set(canvas,map=new Map());
      if(map.size>=15000) return result;
      const left=x*t.a+t.e, top=y*t.d+t.f;
      map.set(left+','+top,{text,x:left,y:top+(m.actualBoundingBoxDescent+2)*t.d,w:m.width*t.a,row:top});
      version++;
    }catch{}
    return result;
  };
  const norm=t=>String(t||'').replace(/[\s\u200b-\u200f\ufeff]/gu,'');
  const startPath=location.pathname;
  function context(){
    const urls=performance.getEntriesByType('resource').filter(e=>e.name.startsWith('https://weread.qq.com/web/book/underlines?'));
    const first=urls.length ? new URL(urls[0].name).searchParams : null;
    const title=document.querySelector('.renderTargetPageInfo_header_chapterTitle,.readerTopBar_title_chapter')?.textContent.trim()||'';
    const found=title ? chapters.filter(c=>norm(c.title)===norm(title)) : [];
    const uid=found.length===1 ? found[0].uid : location.pathname===startPath ? initial||Number(first?.get('chapterUid'))||0 : 0;
    return {bookId:book||first?.get('bookId')||'',title,uid,chapters,version,path:location.pathname};
  }
  function report(force){
    const ctx=context(), id=JSON.stringify([ctx.bookId,ctx.path,ctx.title,ctx.uid,ctx.version,ctx.chapters.length]);
    if(force||last!==id){
      last=id;
      document.dispatchEvent(new CustomEvent('yebian:context',{detail:JSON.stringify(ctx)}));
    }
  }
  setInterval(()=>{if(!document.hidden)report(false)},700);
  document.addEventListener('yebian:hello',()=>report(true));
  // Only matched rectangles cross into the content script.
  document.addEventListener('yebian:locate',e=>{
    try{
      const texts=JSON.parse(e.detail);
      if(!Array.isArray(texts)||texts.length>20) return;
      let page='',positions=[];
      for(const c of document.querySelectorAll('.wr_canvasContainer canvas')){
        const map=layout.get(c),r=c.getBoundingClientRect();
        if(!map||!r.width||!r.height||r.bottom<0||r.top>innerHeight) continue;
        const sx=r.width/c.width,sy=r.height/c.height;
        for(const p of [...map.values()].sort((a,b)=>a.row-b.row||a.x-b.x)){
          const str=norm(p.text);
          page+=str;
          const box={x:r.left+p.x*sx,y:r.top+p.y*sy,w:p.w*sx,row:p.row,canvas:c};
          for(let j=0;j<str.length;j++)positions.push(box);
        }
      }
      const result=texts.map(t=>{
        const q=norm(t),start=page.indexOf(q);
        if(q.length<2||start<0||start!==page.lastIndexOf(q))return [];
        const lines=[];
        let prev;
        for(const p of positions.slice(start,start+q.length)){
          if(p===prev)continue;
          const end=lines.at(-1);
          if(prev && prev.canvas===p.canvas && Math.abs(prev.row-p.row)<3 && Math.abs(end.x+end.w-p.x)<12){
            end.w=Math.max(end.w,p.x+p.w-end.x);
            end.y=Math.max(end.y,p.y);
          }else lines.push({x:p.x,y:p.y,w:p.w});
          prev=p;
        }
        return lines;
      });
      document.dispatchEvent(new CustomEvent('yebian:rects',{detail:JSON.stringify(result)}));
    }catch{}
  });
})();
