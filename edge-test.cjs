// Offline test. It uses a temporary profile, a synthetic page and a mocked gateway.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const dir=process.argv[2]?require('node:path').resolve(process.argv[2]):__dirname;

async function main(){
  const ctx=await chromium.launchPersistentContext('',{channel:'msedge',headless:true,
    args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--host-resolver-rules=MAP *.qq.com ~NOTFOUND']});
  try{
    const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:15000});
    const p=await ctx.newPage();
    p.setDefaultTimeout(6000);
    const settings='chrome-extension://'+new URL(worker.url()).host+'/settings.html';
    const url='https://weread.qq.com/web/reader/test';
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await ctx.route(/^https?:/,r=>r.request().url()===url?r.fulfill({contentType:'text/html',body:
      '<!doctype html><meta charset="utf-8"><div class="wr_canvasContainer"><canvas width="650" height="300"></canvas></div>'+
      '<script>window.__INITIAL_STATE__={"reader":{"bookId":"123","currentChapter":{"chapterUid":8},"chapterInfos":[{"chapterUid":8,"title":"初春"},{"chapterUid":9,"title":"秋日"}]}};</script>'+
      '<span class="renderTargetPageInfo_header_chapterTitle">初春</span>'+
      '<script>const c=document.querySelector("canvas").getContext("2d"); c.font="22px sans-serif"; c.fillText("纸船",20,50); c.fillText("远航",20,95)</script>'
    }):r.abort());
    await worker.evaluate(()=>{
      self.fetch=async(url,options)=>{
        const body=JSON.parse(options.body);
        if(body.api_name==='/_list')return Response.json({apis:['/book/bestbookmarks','/book/readreviews']});
        if(body.api_name==='/book/bestbookmarks')return Response.json({items:body.chapterUid===8?
          [{markText:'纸船远航',chapterUid:8,range:'1-5',totalCount:123}]:[]});
        if(body.api_name==='/book/readreviews')return Response.json({reviews:[{range:'1-5',totalCount:1,
          pageReviews:[{review:{author:{name:'小舟'},content:'<i>测试文字</i>'}}]}]});
        throw Error('Unexpected request');
      };
    });
    const root=p.locator('#yebian-root');
    await p.goto(url);
    await root.getByText('页边 · 连接').waitFor();
    await p.goto(settings);
    await p.fill('#key','wrk-test-only');
    await p.click('#save');
    await p.getByText('已连接。',{exact:false}).waitFor();
    await p.goto(url);
    await root.locator('.tag').waitFor();
    assert.equal(await root.locator('.mark').count(),2);
    assert.equal(await root.locator('.tag').innerText(),'123人');
    await root.locator('.tag').click();
    await root.getByText('<i>测试文字</i>').waitFor();
    assert.equal(await root.locator('article i').count(),0);
    await root.getByText('‹ 返回划线').click();
    await root.getByText('隐藏标记').click();
    assert.equal(await root.locator('.mark').count(),0);
    await root.getByText('显示标记').click();
    await root.locator('.tag').waitFor();
    await root.locator('#close').click();
    await p.evaluate(()=>{c.clearRect(0,0,650,300); c.fillText('纸船远航 纸船远航',25,80)});
    await root.locator('.tag').waitFor({state:'detached'});
    await p.evaluate(()=>{c.clearRect(0,0,650,300); c.fillText('纸船远航',50,120)});
    await root.locator('.tag').waitFor();
    const before=await root.locator('.mark').boundingBox();
    await p.evaluate(()=>document.querySelector('canvas').style.width='325px');
    await p.setViewportSize({width:1040,height:700});
    await p.waitForFunction(w=>document.querySelector('#yebian-root').shadowRoot.querySelector('.mark')?.getBoundingClientRect().width<w*.55,before.width);
    await p.evaluate(()=>document.querySelector('span').textContent='秋日');
    await root.getByText('页边 · 0 条').waitFor();
    assert.equal(await root.locator('.tag').count(),0);
    assert.deepEqual(errors,[]);
    console.log('Edge OK: first load, connection, line wrap, count, safe text, toggle, duplicate, redraw, resize, chapter change');
  }finally{await ctx.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
