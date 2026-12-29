const statusBox=document.querySelector('#status'), input=document.querySelector('#key');
async function run(op){
  statusBox.textContent='正在检查连接…';
  const key=input.value;
  input.value='';
  const r=await chrome.runtime.sendMessage({op,key});
  statusBox.textContent=r.error || (!r.data.connected ? '未连接。请先填写上方密钥。' :
    '已连接。请刷新阅读页。'+(r.data.reviews==='no'?'当前接口目录未列出划线评论。':'点击划线可尝试读取公开想法。'));
}
document.querySelector('#save').onclick=()=>run('connect');
document.querySelector('#clear').onclick=()=>run('forget');
run('status');
