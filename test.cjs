// Run with node --test test.cjs. No keys or network required.
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const fixture=(responses={})=>{
  const store={},calls=[];
  let listener;
  const runtime={id:'ext',getURL:s=>'chrome-extension://ext/'+s,onMessage:{addListener:fn=>listener=fn}};
  const session={get:async()=>({...store}),set:async o=>Object.assign(store,o),clear:async()=>{for(const k in store)delete store[k]}};
  const fetch=async(url,opt)=>{
    assert.equal(url,'https://i.weread.qq.com/api/agent/gateway');
    assert.equal(opt.credentials,'omit');
    const body=JSON.parse(opt.body);calls.push(body);
    const data=responses[body.api_name]??{
      '/_list':['/book/bestbookmarks','/book/readreviews'],
      '/book/bestbookmarks':{items:[{chapterUid:8,totalCount:14,range:'1-3',markText:'纸船'},{chapterUid:9,markText:'远山'}]},
      '/book/readreviews':{reviews:[{range:'1-3',totalCount:1,pageReviews:[{review:{content:'随风远行'}}]}]}
    }[body.api_name];
    return data instanceof Response ? data : new Response(JSON.stringify(data));
  };
  vm.runInNewContext(fs.readFileSync(__dirname+'/worker.js','utf8'),{chrome:{runtime,storage:{session}},fetch,AbortSignal});
  const send=(m,settings=false)=>new Promise(r=>listener(m,{id:'ext',frameId:0,url:settings?runtime.getURL('settings.html'):'https://weread.qq.com/web/reader/test'},r));
  return {send,calls};
};
const marks={op:'marks',bookId:'123',chapterUid:8};
test('阅读页不可设置密钥，未连接时不发请求',async()=>{
  const {send,calls}=fixture();
  assert.ok((await send({op:'connect',key:'invalid'})).error);
  assert.ok((await send(marks)).error);assert.equal(calls.length,0);
});
test('按章节筛选，按范围读取，断开时清空凭据',async()=>{
  const {send,calls}=fixture();
  const result=await send({op:'connect',key:'wrk-local-fixture'},true);
  assert.ok(result.data.connected);assert.ok(!('key' in result.data));
  const {data}=await send(marks);
  assert.equal(data.items.length,1);assert.equal(data.items[0].count,14);
  const c=await send({...marks,op:'comments',range:'1-3'});
  assert.equal(c.data.list[0].text,'随风远行');
  assert.equal(calls[2].reviews[0].range,'1-3');
  await send({op:'forget'},true);
  assert.ok((await send(marks)).error);
  assert.equal(calls.length,3);
});
const connect=send=>send({op:'connect',key:'wrk-local-fixture'},true);
test('授权被拒绝后不保存密钥',async()=>{
  const {send,calls}=fixture({'/_list':new Response('{}',{status:401})});
  assert.match((await connect(send)).error,/授权失效/);
  assert.equal((await send({op:'status'})).data.connected,false);
  assert.ok((await send(marks)).error);
  assert.equal(calls.length,1);
});
test('仅支持热门划线时明确提示，不发送段评请求',async()=>{
  const {send,calls}=fixture({'/_list':['/book/bestbookmarks']});
  assert.equal((await connect(send)).data.reviews,'no');
  assert.equal((await send(marks)).data.items.length,1);
  assert.match((await send({...marks,op:'comments',range:'1-3'})).error,/未开放/);
  assert.equal(calls.length,2);
});
test('空章节与接口错误分开处理',async()=>{
  for(const [payload,ok] of [[{totalCount:0},true],[{errcode:-2010},false],[{},false]]){
    const {send}=fixture({'/book/bestbookmarks':payload});
    await connect(send);
    const result=await send(marks);
    if(ok)assert.equal(result.data.items.length,0);
    else assert.ok(result.error);
  }
});
test('错误章节、非法范围和未知操作都不发请求',async()=>{
  const {send,calls}=fixture();
  await connect(send);
  for(const r of [{bookId:undefined},{chapterUid:-1},{op:'comments',range:'x'},{op:'other'}]){
    assert.ok((await send({...marks,...r})).error);
  }
  assert.equal(calls.length,1);
});
test('排除其他范围的评论并解析嵌套内容',async()=>{
  const {send}=fixture({'/book/readreviews':{reviews:[
    {range:'2-6',pageReviews:[{review:{content:'另一处'}}]},
    {range:'1-3',pageReviews:[{review:{review:{content:'测试内容',author:{name:'小舟'}}}}]}
  ]}});
  await connect(send);
  const result=await send({...marks,op:'comments',range:'1-3'});
  assert.equal(result.data.list.length,1);
  assert.equal(result.data.list[0].author,'小舟');
});
