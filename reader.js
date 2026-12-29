(() => {
  const host=document.createElement('div');
  host.id='yebian-root';
  document.documentElement.append(host);
  const root=host.attachShadow({mode:'open'});
  root.innerHTML='<style>'+
  ':host{all:initial;font:14px/1.65 "Microsoft YaHei",sans-serif;color:#223c38;--paper:#fafbf8;--muted:#657976;--green:#176c5f;--edge:#dce6df;--tint:#e6f2ec}'+
  ':host(.dark){color:#dee8e2;--paper:#202928;--muted:#a1b9b1;--green:#84d4bb;--edge:#3d504a;--tint:#293e38}'+
  '*{box-sizing:border-box}button,select{cursor:pointer;color:inherit;background:none;border:0;font:inherit;border-radius:9px;padding:6px 10px}button:hover{background:var(--tint)}'+
  '#open,aside{position:fixed;right:18px;z-index:2147483645;box-shadow:0 6px 30px #122a2626}#open{bottom:24px;background:#165e54;color:white;padding:10px 18px;border-radius:28px;font-weight:bold}'+
  'aside{top:64px;bottom:18px;width:min(355px,94vw);background:var(--paper);border:1px solid var(--edge);border-radius:18px;overflow:auto;overscroll-behavior:contain;padding:0 18px 18px}'+
  'header{position:sticky;top:0;background:var(--paper);padding:16px 0 10px;z-index:1}nav{display:flex;align-items:center;gap:4px}b{font-size:18px;flex:1}#close{font-size:22px;line-height:1}'+
  'select{background:var(--tint);width:100%;margin:12px 0 4px}option{background:var(--paper)}small,#status{font-size:12px;color:var(--muted)}#status{padding:8px 0}'+
  '.item,article{border-top:1px solid var(--edge);padding:14px 4px;display:block;width:100%;text-align:left;border-radius:0;overflow-wrap:anywhere;white-space:pre-wrap}strong{font-size:13px;color:var(--green);display:block;margin:0 0 5px}blockquote{margin:10px 0;padding:14px;background:var(--tint);border-radius:10px}'+
  '.mark,.tag{position:fixed;z-index:2147483642;padding:0;border-radius:2px}.mark{height:6px;border-bottom:2px dotted var(--green)}.mark:hover{background:#48bb9744}.tag{background:var(--tint);color:var(--green);font:11px/17px sans-serif;padding:0 4px;border-radius:6px}'+
  '</style><div id="lines"></div><button id="open">页边 · 划线</button><aside hidden><header><nav><b>页边</b><button id="show">隐藏标记</button><button id="reload">刷新</button><button id="close" aria-label="收起">×</button></nav><select aria-label="选择章节"></select><div id="status" role="status"></div></header><main></main></aside>';
  const $=q=>root.querySelector(q), panel=$('aside'), list=$('main'), lines=$('#lines'), select=$('select');
  const make=(type,text,cls='')=>{const e=document.createElement(type);e.textContent=text;e.className=cls;return e};
  const say=t=>$('#status').textContent=t;
  let ctx={},items=[],visible=true,seq=0,view=0,pending=0,manual=null,revision='',state='';
  function open(value){
    panel.hidden=!value;$('#open').hidden=value;
  }
  $('#open').onclick=()=>open(true);
  $('#close').onclick=()=>open(false);
  $('#reload').onclick=()=>load();
  $('#show').onclick=()=>{
    visible=!visible;$('#show').textContent=visible?'隐藏标记':'显示标记';paint();
  };
  select.onchange=()=>{manual=select.value==='auto'?null:+select.value;load()};
  root.addEventListener('keydown',e=>{if(panel.hidden)return;if(e.key==='Escape')open(false);e.stopPropagation()});
  panel.addEventListener('wheel',e=>e.stopPropagation());
  async function request(msg){
    const r=await chrome.runtime.sendMessage(msg);
    if(r.error)throw Error(r.error);
    return r.data;
  }
  function showList(){
    view++;list.replaceChildren();panel.scrollTop=0;say(state);
    for(const mark of items){
      const btn=make('button','','item');
      btn.append(make('strong',mark.count.toLocaleString()+' 人划线'+(mark.chapter?' · '+mark.chapter:'')),document.createTextNode(mark.text));
      btn.onclick=()=>comments(mark);
      list.append(btn);
    }
  }
  async function comments(mark){
    const id=++view;
    open(true);list.replaceChildren();panel.scrollTop=0;
    const back=make('button','‹ 返回划线');back.onclick=showList;
    list.append(back,make('blockquote',mark.text));
    say(mark.count.toLocaleString()+' 人划线 · 正在读取公开想法…');
    try{
      const d=await request({op:'comments',bookId:ctx.bookId,chapterUid:mark.uid,range:mark.range});
      if(id!==view)return;
      say(mark.count.toLocaleString()+' 人划线 · '+(d.total??d.list.length)+' 条想法');
      if(!d.list.length)list.append(make('article','这条划线暂时没有可展示的想法。'));
      for(const v of d.list){
        const a=make('article','');
        a.append(make('strong',v.author+(v.likes?' · '+v.likes+' 赞':'')),document.createTextNode(v.text));list.append(a);
      }
      if(d.total>d.list.length)list.append(make('small','当前只展示接口返回的前 '+d.list.length+' 条。'));
    }catch(e){if(id===view)say('公开想法不可用 · '+e.message)}
  }
  async function load(){
    const id=++seq, uid=manual??ctx.uid;
    items=[];lines.replaceChildren();state='正在读取热门划线…';showList();
    $('#open').textContent='页边 · 划线';
    if(!ctx.bookId){say('尚未识别书籍。请等待正文加载，或刷新页面。');return}
    try{
      const d=await request({op:'marks',bookId:ctx.bookId,chapterUid:uid});
      if(id!==seq)return;
      items=d.items;
      state=(uid?'本章':'全书')+' · '+items.length+' 条热门划线'+(items.length?(d.reviews==='no'?'':'，点击查看想法'):'，可切换至其他章节')+
        (d.reviews==='no'?'。当前接口目录未列出划线评论。':'');
      $('#open').textContent='页边 · '+items.length+' 条';
      showList();paint();
    }catch(e){if(id===seq){state=e.message;say(state);$('#open').textContent='页边 · 连接'}}
  }
  function paint(){
    lines.replaceChildren();
    if(!visible||!items.length)return;
    const marks=items.map(i=>i.uid===ctx.uid||(!ctx.uid&&!manual)?i.text:'');
    document.dispatchEvent(new CustomEvent('yebian:locate',{detail:JSON.stringify(marks)}));
  }
  document.addEventListener('yebian:rects',e=>{
    if(!visible)return;
    const groups=JSON.parse(e.detail);
    lines.replaceChildren();
    groups.forEach((rects,i)=>{
      const m=items[i];if(!m||!rects.length)return;
      const title=m.count.toLocaleString()+' 人划线 · 查看想法';
      for(const r of rects){
        const b=make('button','','mark');b.title=title;b.setAttribute('aria-label',title);
        b.style.left=r.x+'px';b.style.top=r.y-4+'px';b.style.width=r.w+'px';
        b.onclick=()=>comments(m);lines.append(b);
      }
      const r=rects.at(-1),tag=make('button',m.count.toLocaleString()+'人','tag');
      tag.title=title;tag.style.left=Math.min(innerWidth-65,Math.max(2,r.x+r.w-35))+'px';
      tag.style.top=r.y+2+'px';tag.onclick=()=>comments(m);lines.append(tag);
    });
  });
  function schedule(){cancelAnimationFrame(pending);pending=requestAnimationFrame(paint)}
  addEventListener('resize',schedule);
  document.addEventListener('scroll',schedule,true);
  document.addEventListener('yebian:context',e=>{
    const c=JSON.parse(e.detail);
    const key=JSON.stringify([c.bookId,c.uid,c.uid?'':c.path,c.title,c.chapters.length]);
    ctx=c;
    const color=getComputedStyle(document.body).backgroundColor.match(/\d+/g);
    host.classList.toggle('dark',!!color && color[3]!=='0' && +color[0]<100);
    if(key===revision){schedule();return}
    revision=key;manual=null;
    select.replaceChildren(new Option(c.uid?'跟随阅读 · '+(c.title||'当前章'):'跟随阅读 · 全书热门','auto'),new Option('全书热门','0'));
    for(const ch of c.chapters)select.add(new Option(ch.title,ch.uid));
    load();
  });
  say('等待读取章节…');
  document.dispatchEvent(new CustomEvent('yebian:hello'));
})();
