const gateway = 'https://i.weread.qq.com/api/agent/gateway';
async function call(key, api_name, params = {}) {
  let res;
  try {
    res = await fetch(gateway, {
      method:'POST', credentials:'omit', redirect:'error', cache:'no-store',
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify({api_name,skill_version:'1.0.7',...params}),
      signal:AbortSignal.timeout(14000)
    });
  } catch { throw Error('连接微信读书超时或网络不可用，请稍后重试。'); }
  if ([401,403].includes(res.status)) throw Error('授权失效或无权限，请点扩展图标重新连接。');
  if (!res.ok) throw Error('微信读书请求失败（HTTP '+res.status+'）');
  const body = await res.json().catch(()=>null);
  if (!body || typeof body !== 'object') throw Error('微信读书返回格式异常');
  const code = Number(body.errcode ?? body.errCode ?? 0);
  if (!Number.isFinite(code)||code!==0) throw Error('微信读书未接受请求（错误码 '+code+'）');
  return body.data ?? body;
}
async function respond(m,sender) {
  if (sender.id!==chrome.runtime.id) throw Error('来源不正确');
  if (sender.url===chrome.runtime.getURL('settings.html')) {
    if (m.op==='forget') {
      await chrome.storage.session.clear();
    } else if (m.op==='connect') {
      const key=m.key.trim();
      if(!/^wrk-[\x21-\x7e]{6,500}$/.test(key)) throw Error('请粘贴以 wrk- 开头的完整 API Key。');
      const catalog=await call(key,'/_list');
      const catalogText=JSON.stringify(catalog);
      const reviews=catalogText.includes('/book/readreviews') ? 'yes' :
        catalogText.includes('/book/bestbookmarks') ? 'no' : 'unknown';
      await chrome.storage.session.set({key,reviews});
    }
    const {key,reviews}=await chrome.storage.session.get(['key','reviews']);
    return {connected:!!key,reviews};
  }
  if(!sender.url?.startsWith('https://weread.qq.com/web/reader/') || sender.frameId!==0) throw Error('请打开阅读页');
  const {key,reviews}=await chrome.storage.session.get(['key','reviews']);
  if(m.op==='status') return {connected:!!key,reviews};
  if(!key) throw Error('请点 Edge 工具栏的「页边」图标，连接微信读书后刷新本页。');
  const {bookId,chapterUid,range}=m;
  if(typeof bookId!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(bookId)||!Number.isSafeInteger(chapterUid)||chapterUid<0) throw Error('章节信息不完整');
  if(m.op==='marks'){
    const d=await call(key,'/book/bestbookmarks',{bookId,chapterUid});
    if(!Array.isArray(d.items)&&d.totalCount!==0) throw Error('无法识别划线数据，请稍后重试。');
    return {reviews,items:(d.items||[]).filter(i=>i?.markText&&(!chapterUid||+i.chapterUid===chapterUid)).slice(0,20).map(i=>({
      text:String(i.markText),count:Number(i.totalCount)||0,range:i.range,uid:+i.chapterUid,
      chapter:d.chapters?.find(c=>+c.chapterUid===+i.chapterUid)?.title||''
    }))};
  }
  if(m.op==='comments' && chapterUid>0 && /^\d+-\d+$/.test(range)){
    if(reviews==='no') throw Error('当前官方接口列表未开放划线下的想法。');
    const d=await call(key,'/book/readreviews',{bookId,chapterUid,reviews:[{range,count:20,maxIdx:0,synckey:0}]});
    const group=d.reviews?.find(g=>g.range===range);
    if(!group || (!Array.isArray(group.pageReviews)&&group.totalCount!==0)) throw Error('未取得该划线的想法数据。');
    return {total:group.totalCount,list:(group.pageReviews||[]).map(i=>i?.review?.review??i?.review??i).filter(r=>r?.content).map(r=>({
      author:r.author?.name||r.author?.nickName||'读者',text:String(r.content),likes:Number(r.likedCount??r.likeCount)||0
    }))};
  }
  throw Error('这条划线缺少可查询的位置。');
}
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  respond(msg,sender).then(data=>reply({data}),err=>reply({error:err.message}));
  return true;
});
