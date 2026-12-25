'use strict';
// TáoLab v5 • Web Serial, 115200 8N1. No network transport or automatic output.
const frequencies = [5,10,20,50,100,125,250,500,750,1000,1250,1500,1750,2000,3000,4000,5000,6000,7000,8000,9000,10000];
const scopeDivisions = ['100 ms','40 ms','20 ms','10 ms','4 ms','2 ms','1 ms','1 ms','400 µs','200 µs','200 µs','200 µs','200 µs','200 µs','100 µs','100 µs','100 µs','100 µs','40 µs','40 µs','40 µs','40 µs'];
const labels = {DA:'Táo đá', MAT:'Táo mật', KHAC:'Táo khác'};
const messages = {
  OK:'Đạt kiểm tra tín hiệu', SYNC:'≈ SYNC · Còn nhiễu', DRIFT:'Tín hiệu thay đổi giữa hai nửa',
  NOISE:'Nhiễu cao', WEAK:'Tín hiệu yếu', CLIP:'Vượt thang ADC', BIAS:'Kiểm tra nguồn và mức DC',
  VIN:'Kiểm tra Vin tại I4', SETTLE:'Đang ổn định tín hiệu…', RANGE:'Ngoài khoảng đo',
  TIMING:'Thiếu mẫu ADC', OFF:'Đã tắt phát sóng', DAC_ERROR:'Lỗi DAC'
};
function frequency(mode) {
  if(mode==='OFF') return 0;
  const match=/^(DA|MAT|KHAC)([1-9][0-9]{0,4})$/.exec(mode);
  if(!match || Number(match[2])<5 || Number(match[2])>10000) return null;
  return Number(match[2]);
}
function parseLine(line) {
  if(!line.startsWith('TL2 v=5 ') || line.length>510) return null;
  const row=Object.create(null);
  for(const part of line.trim().split(/\s+/).slice(1)){
    const pair=part.split('=');
    if(pair.length!==2 || Object.hasOwn(row,pair[0])) return null;
    row[pair[0]]=pair[1];
  }
  if(row.v!=='5'||!Object.hasOwn(messages,row.status)) return null;
  for(const field of ['seq','hz','fs','run','oled','up','ni','no','vin','vout','dc1','dc2','z','ph','errIn','errOut','foldIn','foldOut','spread','dp']){
    const val=row[field];
    if(!val || !/^-?\d+(?:\.\d+)?$/.test(val) || !Number.isFinite(Number(val))) return null;
    row[field]=Number(val);
  }
  for(const field of ['seq','hz','fs','run','oled','up','ni','no']){
    if(!Number.isSafeInteger(row[field]) || row[field]<0 || row[field]>4294967295) return null;
  }
  if(frequency(row.mode)!==row.hz||row.run!==Number(row.hz!==0)||row.oled>1
    ||!!row.fs!==!!row.run||['OFF','DAC_ERROR'].includes(row.status)===!!row.run) return null;
  if(row.status==='OK'||row.status==='SYNC'){
    if(row.z<=0||row.z>120000||Math.abs(row.ph)>180) return null;
  } else {row.z=null;row.ph=null}
  row.clock=new Date().toTimeString().slice(0,8);
  return row;
}
const el=id=>document.getElementById(id);
const kind=el('kind'), hz=el('hz'), usb=el('usb'), apply=el('apply'), stopButton=el('stop');
const fmt=(v,n=2)=>v==null?'—':v.toLocaleString('vi-VN',{minimumFractionDigits:n,maximumFractionDigits:n});
const fruitKey=mode=>mode.replace(/[0-9]+$/,'');
const fruit=mode=>labels[fruitKey(mode)]||'Chưa chọn mẫu';
const rows=[];
let active=null, opening=false, current=null, dirty=false, pending=null;
const available=window.isSecureContext && !!navigator.serial;
function notice(message=''){el('notice').textContent=message}
function help(message='',warn=false){
  el('help').textContent=message;
  el('help').hidden=!message;
  el('help').classList.toggle('problem',warn);
}
const cmpLabels={WAIT:'Đang lấy mẫu',INVALID:'Tín hiệu chưa đạt',UNSTABLE:'Chưa ổn định',NOREF:'Chưa có mốc',SAVED:'Đã lưu mốc',MEMORY:'Lỗi bộ nhớ',NEAR:'Gần mốc',ALERT:'Lệch lớn',BORDER:'Đo lại',IDLE:'Đã tắt'};
const compared=s=>['NEAR','ALERT','BORDER'].includes(s?.cmp);
const stable=s=>!!s?.run&&['OK','SYNC'].includes(s.status)&&s.z>0&&s.z<=120000&&+s.cnt===5&&+s.med>=1&&+s.med<=120000&&+s.span>=0&&+s.span<=5;
function validPanel(s){
 if(!s||s.screenV!=='2'||s.self!=='1'||!Object.hasOwn(cmpLabels,s.cmp)||s.residue!==(s.run?'INCONCLUSIVE':'IDLE'))return false;
 for(const k of ['ref','med','pct','cnt','span','approx']){
   if(!/^-?\d+(?:\.\d+)?$/.test(s[k])||!Number.isFinite(Number(s[k])))return false;
 }
 if(!/^[0-5]$/.test(s.cnt)||!/^[01]$/.test(s.approx)||+s.ref<0||+s.ref>120000||+s.med<0||+s.med>120000||+s.span<0)return false;
 if(!s.run)return s.cmp==='IDLE'&&+s.ref===0&&+s.cnt===0;
 if(s.demo!=='0'||s.cmp==='IDLE')return false;
 if(compared(s)){
   if(!stable(s)||+s.ref<1)return false;
   const delta=Math.abs(+s.pct);
   if(Math.abs((+s.med-s.ref)*100-s.pct*s.ref)>.51+.000051*s.ref)return false;
   return s.cmp==='NEAR'?delta<=5:s.cmp==='ALERT'?delta>=10:delta>=5&&delta<=10;
 }
 if(s.cmp==='NOREF')return stable(s)&&+s.ref===0;
 if(s.cmp==='SAVED')return stable(s)&&+s.ref>=1;
 return true;
}
const signedPct=s=>(+s.pct>0?'+':'')+fmt(+s.pct,2)+'%';
function showLiveZ(s){
 const on=!!s?.run, reading=on&&['OK','SYNC'].includes(s.status)&&s.z>0;
 const timing=on&&s.status==='SETTLE';
 const hint={VIN:'Kiểm tra Vin tại I4.',WEAK:'Vout dưới 10 mVpp. Kiểm tra hai kim.',DRIFT:'Hai nửa phép đo lệch nhau. Giữ yên kim.',NOISE:'Nhiễu cao. Đợi lượt mới, giữ yên kim.',CLIP:'ADC chạm biên.',RANGE:'Kết quả ngoài dải đo.',TIMING:'Chưa đủ mẫu ADC.',BIAS:'Kiểm tra điện áp DC và nguồn 9 V.'};
 let info='';
 if(timing){
   const period=s.hz<=250?2*Math.max(6,Math.ceil(.3*s.hz))/s.hz:.17;
   info='Đang lấy mẫu · Số đầu sau khoảng '+Math.ceil(period+(s.hz<50?.9:.6)+.1)+' giây từ khi phát.';
 }else if(reading){
   info=(s.status==='SYNC'?'≈ Ước lượng đồng bộ · ':'')+'Lượt '+s.seq+(s.hz<=20?' · Giữ yên hai kim':'');
 }else if(on)info=(hint[s.status]||'Chưa đạt điều kiện.')+' Chưa có |Z| hợp lệ.';
 if(s?.lf==='1'&&s.longAvg==='1'&&on&&Number(s.winMs)>=3000&&Number(s.winMs)<=6500){
   const time=fmt(Number(s.winMs)/1000,1)+' giây';
   info=reading?info+' · Mỗi lượt '+time:info+' Bo đang đo lại trong '+time+'. Giữ yên kim.';
 }
 el('quickZ').textContent=reading?(s.status==='SYNC'?'≈ ':'')+fmt(s.z/1000,3)+' kΩ':timing?'Đang đo…':'—';
 el('zDetail').textContent=info;
}
function showComparison(s){
 showLiveZ(s);
 const ok=validPanel(s),test=!s?.run&&s?.screenV==='2'&&/^[123]$/.test(s?.demo);
 const activeMode=s?.run?fruit(s.mode)+' · '+fmt(s.hz,0)+' Hz':'';
 let level='idle',title='Chưa có kết quả',why='Kết nối USB để đọc mốc từ bo.',readout='';
 let hint='Mỗi giống và mỗi tần số có mốc riêng trên ESP32.';
 if(s&&!s.run){
   title=test?'DEMO trên OLED · Minh họa':s.status==='DAC_ERROR'?'Lỗi DAC':'Chưa có kết quả';
   why=test?'DAC tắt. Minh họa tự thoát sau 12 giây và không ghi vào nhật ký.':s.status==='DAC_ERROR'?'Kiểm tra mạch trước khi phát lại.':'DAC tắt. Chọn giống, tần số và bấm Phát sóng để đọc mốc.';
   if(s.screenV!=='2')hint='Bo dùng phiên bản cũ. Cần TáoLab 5.2 để so sánh tự động.';
   else if(!ok)hint='Chưa xác nhận được bộ so sánh trên bo. Kiểm tra phiên bản và khởi động lại.';
 }else if(s?.run){
   level='yellow';readout=activeMode;
   if(!ok){
     title='🟡 Chưa có dữ liệu so sánh hợp lệ';
     why=s.screenV!=='2'?'Bo cũ vẫn đo |Z|. Cần nạp TáoLab 5.2 để so sánh.':'Kiểm tra cấu hình bo và kết nối USB.';
   }else{
     const approx=+s.approx?'≈ ':'';
     if(+s.ref)readout+='   ·   Mốc '+fmt(+s.ref/1000,3)+' kΩ';
     if(stable(s))readout+='   ·   Trung vị '+approx+fmt(+s.med/1000,3)+' kΩ';
     if(compared(s)){
       level=s.cmp==='ALERT'?'red':s.cmp==='NEAR'?'green':'yellow';
       title=(level==='red'?'🔴 |Z| lệch lớn':level==='green'?'🟢 |Z| gần mốc':'🟡 |Z| ở vùng cần đo lại')+'  ·  '+approx+signedPct(s);
       why=(level==='red'?'Đo lại cùng vị trí để kiểm tra độ lệch.':level==='green'?'Độ lệch nằm trong khoảng ±5%.':'Độ lệch nằm giữa hai ngưỡng 5% và 10%.')+(+s.approx?' Có lượt SYNC, chỉ tham khảo.':'');
     }else{
       title=(s.cmp==='SAVED'?'✓ ':'🟡 ')+cmpLabels[s.cmp]+(s.cmp==='WAIT'?' · '+s.cnt+'/5':'');
       if(s.cmp==='SAVED')level='idle';
       why={WAIT:'Giữ nguyên kim và chờ đủ 5 lượt ổn định.',NOREF:'Nếu đang đo quả đối chiếu chưa ngâm, bấm Lưu mẫu đối chiếu.',SAVED:'Tắt phát sóng, chờ DAC OFF rồi đổi quả. Phát lại đúng giống và tần số này.',INVALID:(messages[s.status]||'Kiểm tra tín hiệu')+'. Chờ 5 lượt mới đạt điều kiện.',UNSTABLE:'Giữ yên hai kim. Kiểm tra tiếp xúc nếu số đo tiếp tục dao động.',MEMORY:'Chưa đọc được bộ nhớ mốc. Tắt DAC và kiểm tra bo.'}[s.cmp]||'Chờ bo xác nhận.';
       if(s.lf==='1'&&s.longAvg==='1'&&s.cmp==='WAIT'&&+s.winMs>=3000&&+s.winMs<=6500)why+=' Còn khoảng '+Math.ceil((5-Number(s.cnt))*(Number(s.winMs)/1000+.15))+' giây nếu các lượt tiếp theo đều đạt.';
     }
     hint=+s.ref?'Mốc được lưu trên bo. Chỉ xóa nếu cần thay mẫu đối chiếu.':'Dùng quả đối chiếu chưa ngâm cùng giống. Không lưu quả đang cần kiểm tra làm mốc.';
   }
 }
 el('resActual').setAttribute('data-level',level);el('resTitle').textContent=title;
 el('resWhy').textContent=why;el('readout').textContent=readout;el('refHint').textContent=hint;
}
function allowedReference(s,clear){
 return !!s?.run&&validPanel(s)&&s.mode===kind.value+hz.valueAsNumber&&(clear?+s.ref>0:s.cmp==='NOREF');
}
function confirmReference(s,clear){
 const name=fruit(s.mode)+' · '+fmt(s.hz,0)+' Hz';
 return window.confirm(clear?'Xóa riêng mốc '+fmt(+s.ref/1000,3)+' kΩ của '+name+' trên bo?':
   'Lưu trung vị 5 lượt ổn định mới nhất của '+name+' trên ESP32? Chỉ xác nhận khi đang đo mẫu đối chiếu chưa ngâm. Giữ nguyên hai kim.'+(+s.approx?' Có lượt SYNC, mốc chỉ dùng tham khảo.':''));
}
const logLabel=s=>validPanel(s)?cmpLabels[s.cmp]+(compared(s)?' '+signedPct(s):''):'—';
function comparisonCSV(s){
 const v=validPanel(s);
 return [v?s.cmp:'',v&&+s.ref?+s.ref:'',v&&stable(s)?+s.med:'',v&&compared(s)?+s.pct:'',v?+s.cnt:'',v?+s.approx:'','CHUA_DU_DIEU_KIEN'].join(',');
}
function demoAllowed(){
 return !!current && current.status==='OFF' && current.run===0 && current.oled===1 && current.screenV==='2' && current.residue==='IDLE' && /^[0-3]$/.test(current.demo||'') && !!active?.verified && performance.now()-active.at<2800;
}
function draft(){
  const f=hz.valueAsNumber, valid=Number.isInteger(f)&&f>=5&&f<=10000&&Object.hasOwn(labels,kind.value);
  const busy=!!pending||!!active?.closing;
  el('saveRef').disabled=busy||!allowedReference(current,false);
  el('clearRef').disabled=busy||!allowedReference(current,true);
  const ready=demoAllowed(),preview=ready&&current.demo!=='0';
  for(let i=1;i<=3;i++)el('demo'+i).disabled=!ready||busy;
  el('cancelDemo').hidden=!preview;el('cancelDemo').disabled=busy;
  el('demoInfo').textContent=preview?'OLED đang minh họa màu '+['','xanh','đỏ','vàng'][Number(current.demo)]+'. Tự thoát sau 12 giây.':ready?'OLED đơn sắc hiển thị tên màu, biểu tượng và nhãn DEMO. Ví dụ không phát tín hiệu.':!current?'Kết nối USB để thử OLED.':current.run?'Bấm Tắt phát sóng và chờ DAC OFF để thử OLED.':!current.oled?'Bo chưa nhận OLED.':'Cần firmware TáoLab 5.2 và DAC OFF để thử OLED.';
  const different=current?.run && current.mode!==kind.value+f;
  apply.disabled=preview||!current||!valid||busy||current.status==='DAC_ERROR';
  apply.textContent='Phát sóng'+(valid?' · '+labels[kind.value]+' · '+fmt(f,0)+' Hz':'');
  for(const b of el('ticks').children){
    b.setAttribute('aria-pressed',String(f===Number(b.value))); b.disabled=busy;
  }
  kind.disabled=hz.disabled=busy;
  el('pending').hidden=busy||(!different&&valid);
  el('pending').textContent=!valid?'Nhập số nguyên từ 5 đến 10.000 Hz.':different?
    'Chưa áp dụng. Bo vẫn phát '+fmt(current.hz,0)+' Hz · '+fruit(current.mode)+'.':'';
  el('link').href='./ket-qua/index.html'+(kind.value!=='KHAC'&&frequencies.includes(f)?'#'+kind.value+'-'+f:'');
  stopButton.disabled=!active?.verified||!!active?.closing||pending?.mode==='OFF'||(!pending&&current?.run===0);
  usb.disabled=!available||opening||busy;
  usb.textContent=opening?'Đang kết nối…':active?active.closing?'Đang ngắt…':'Ngắt USB':'Kết nối USB';
  usb.classList.toggle('connected',!!active);
}
function render(){
  const s=current,on=!!s?.run,signal=on&&s.status!=='SETTLE',sync=s?.status==='SYNC';
  el('conn').textContent=s?'Đã kết nối ESP32':active?active.verified?'Mất phản hồi USB':'Đợi bo v5…':opening?'Đang chọn cổng':'Chưa kết nối';
  el('conn').className=s?'on':'';
  el('run').textContent=on?'Đang phát':s?'DAC tắt':active?'Đợi xác nhận':'Chưa kết nối';
  el('apple').textContent=s?fruit(s.mode):'Chưa có dữ liệu';
  el('freqno').textContent=s?fmt(s.hz,0):'—';
  el('oled').textContent=s?(s.oled?'OLED đã nhận':'Chưa nhận OLED')+(on?'  ·  '+fmt(s.fs,0)+' mẫu/giây':'  ·  GPIO25 HI-Z'):'USB · ESP32 TáoLab v5';
  const div=on?scopeDivisions[frequencies.indexOf(s.hz)]:null;
  el('scope').textContent=on?'Gợi ý hiện sóng · CH2 · '+(div||fmt(250/s.hz,3)+' ms')+'/ô':'';
  el('state').textContent=s?messages[s.status]:'Chưa xác nhận trạng thái phát';
  el('state').className=sync?'amber':'';
  el('tip').textContent=!s?'Xem trạng thái thực trên OLED.':!on?'Chọn giống và tần số để bắt đầu.':sync?
    'Ước lượng đồng bộ, chỉ tham khảo.':s.status==='OK'?'Đo điện, chưa hiệu chuẩn theo tải.':s.status==='SETTLE'?
    'Giữ nguyên hai kim.':'Tắt DAC và ngắt nguồn trước khi kiểm tra dây, kim hoặc nguồn 9 V.';
  el('z').textContent=s?.z==null?'—':(sync?'≈ ':'')+fmt(s.z/1000,3);
  el('phase').textContent=s?.ph==null?'—':(sync?'≈ ':'')+fmt(s.ph);
  el('vi').textContent=signal?fmt(s.vin,1):'—';el('vo').textContent=signal?fmt(s.vout,1):'—';
  el('quality').textContent=signal?'Phần dư Vin '+fmt(s.errIn,1)+'% · Vout '+fmt(s.errOut,1)+'% · Sau khi gom theo pha '+fmt(s.foldIn,1)+'% và '+fmt(s.foldOut,1)+'% · CH2 tại I4, CH1 tại I14.':'Tổng trở và pha chỉ hiện khi tín hiệu đạt điều kiện.';
  el('time').textContent=s?'Phản hồi lúc '+s.clock:'Chưa có phản hồi';
  showComparison(s);draft();
}
function historyTable(){
  el('download').disabled=!rows.length;
  el('historyText').textContent='Đang giữ '+rows.length+'/600 lượt gần nhất trong tab này. Lưu CSV trước khi tải lại hoặc đóng tab.';
  el('log').replaceChildren();
  for(const x of rows.slice(-10).reverse()){
    const tr=document.createElement('tr');
    for(const value of [x.clock,fruit(x.mode),fmt(x.hz,0),fmt(x.vin,1),fmt(x.vout,1),x.z==null?'—':fmt(x.z/1000,3),fmt(x.ph),messages[x.status],logLabel(x)]){
      const td=document.createElement('td');td.textContent=value;tr.append(td);
    }
    el('log').append(tr);
  }
}
function accept(session,row){
  if(session!==active||session.closing)return;
  const prev=session.last;
  session.last=row;session.verified=true;session.at=performance.now();
  current=row;help();
  if(pending?.reference){
    if(row.mode!==pending.source)finish(pending,false,'Bo đã đổi chế độ. Kiểm tra mốc trước khi tiếp tục.');
    else if(row.ack==='REJECT'||row.ack==='FAILED')finish(pending,false,row.ack==='FAILED'?'Lỗi bộ nhớ. Hãy kiểm tra mốc trên bo.':'Chưa đổi mốc. Kiểm tra lại mẫu và độ ổn định.');
    else if(validPanel(row)&&row.ack===pending.ack&&(pending.ack==='SAVED'?row.cmp==='SAVED'&&+row.ref>0:+row.ref===0)){
      finish(pending,true,pending.ack==='SAVED'?'Đã lưu mốc '+fmt(+row.ref/1000,3)+' kΩ cho '+fruit(row.mode)+' · '+fmt(row.hz,0)+' Hz.':'Đã xóa mốc '+fruit(row.mode)+' · '+fmt(row.hz,0)+' Hz.');
    }
  }else if(pending && pending.preview && row.mode==='OFF' && row.status==='OFF' && row.screenV==='2' && row.demo===pending.mode.slice(-1)){
    finish(pending,true);
  }else if(pending && !pending.preview && pending.mode===row.mode && (row.mode!=='OFF'||(!row.run&&(!row.demo||row.demo==='0')))){
    dirty=false;finish(pending,true);
  }else if(pending && row.status==='DAC_ERROR')finish(pending,false,'Bo báo lỗi DAC. Kiểm tra OLED.');
  if(prev?.mode!==row.mode&&!pending)notice();
  if(row.run&&!dirty&&!pending){kind.value=fruitKey(row.mode);hz.value=String(row.hz)}
  if(row.run&&row.status!=='SETTLE'&&(!prev||prev.mode!==row.mode||prev.seq!==row.seq||prev.up>row.up)){
    rows.push(row);if(rows.length>600)rows.shift();historyTable();
  }
  render();
}
function finish(req,ok,reason=''){
  if(!req||req!==pending)return;
  clearTimeout(req.timer);pending=null;notice(reason);req.resolve(ok);draft();
}
function send(mode){
  const session=active;
  const preview=/^DEMO[0-3]$/.test(mode);
  const reference=/^(REF|DEL):/.test(mode),clear=mode.startsWith('DEL:');
  if((reference?(!allowedReference(current,clear)||mode.slice(4)!==current.mode):preview?!demoAllowed():frequency(mode)===null)||!session?.verified||session.closing||!session.writer||
     (mode!=='OFF'&&(!current||pending||performance.now()-session.at>2800)))return Promise.resolve(false);
  if(pending){
    if(pending.mode==='OFF')return pending.promise;
    finish(pending,false);
  }
  const req={mode,preview,reference,source:current?.mode,ack:clear?'DELETED':'SAVED'};req.promise=new Promise(resolve=>{req.resolve=resolve});pending=req;
  req.timer=setTimeout(()=>finish(req,false,'Chưa xác nhận lệnh. Xem OLED. Giữ BOOT 1,2 giây nếu cần tắt DAC.'),3000);
  notice('Đang chờ ESP32 xác nhận…');draft();
  session.writer.write(new TextEncoder().encode(mode+'\n')).catch(()=>finish(req,false,'Không gửi được lệnh. Kiểm tra USB và OLED.'));
  return req.promise;
}
async function closePort(session,reason=''){
  if(session!==active||session.closing)return;
  session.closing=true;
  if(pending)finish(pending,false);
  current=null;render();
  try{await session.reader?.cancel()}catch{}
  try{session.reader?.releaseLock()}catch{}
  try{session.writer?.releaseLock()}catch{}
  try{await session.port.close()}catch{}
  if(active===session){
    active=null;current=null;notice();render();
    help(reason||'Đã ngắt USB. Bấm Kết nối USB để dùng lại. Nhật ký vẫn còn trong tab này.',!!reason);
  }
}
const lost='Mất kết nối USB. Kiểm tra OLED, giữ BOOT 1,2 giây nếu cần tắt phát sóng.';
async function listen(session){
  const decoder=new TextDecoder();let buffer='';
  try{
    while(active===session&&!session.closing){
      const {value,done}=await session.reader.read();if(done)break;
      buffer+=decoder.decode(value,{stream:true});
      const lines=buffer.split('\n');buffer=lines.pop();
      if(buffer.length>1024)buffer='';
      for(const line of lines){
        const row=parseLine(line.trim());if(row)accept(session,row);
      }
    }
  }catch{}finally{if(active===session&&!session.closing)await closePort(session,lost)}
}
async function connect(){
  if(!available||active||opening)return;
  opening=true;notice();render();
  let port;
  try{
    port=await navigator.serial.requestPort({filters:[{usbVendorId:0x10c4,usbProductId:0xea60}]});
    await port.open({baudRate:115200,flowControl:'none',dataBits:8,stopBits:1,parity:'none',bufferSize:8192});
    const session={port,at:performance.now(),verified:false,closing:false};
    active=session;
    try{await port.setSignals({dataTerminalReady:false,requestToSend:false})}catch{}
    if(active!==session||session.closing)return;
    session.reader=port.readable.getReader();session.writer=port.writable.getWriter();
    help('Chờ bản tin TáoLab v5 từ bo. Chưa gửi lệnh phát.');listen(session);
  }catch(err){
    if(active)await closePort(active,lost);
    if(err.name==='NotFoundError')help('Chưa chọn cổng. Cắm cáp USB truyền dữ liệu rồi chọn CP210x.');
    else if(err.name==='SecurityError')help('Trình duyệt chặn USB. Mở trực tiếp trang này bằng Chrome hoặc Edge trên máy tính.',true);
    else help('Chưa mở được cổng USB. Thoát Serial Monitor, máy chủ TáoLab cũ hoặc tab khác đang giữ cổng rồi thử lại.',true);
  }finally{opening=false;render()}
}
usb.onclick=async()=>{
  if(!active){await connect();return}
  const session=active;
  if(session.verified&&(!current||current.run||(demoAllowed()&&current.demo!=='0'))){
    const stopped=await send('OFF');
    if(!stopped||active!==session||current?.run!==0){
      if(active===session&&window.confirm('Chưa xác nhận DAC OFF. Kiểm tra OLED và giữ BOOT 1,2 giây để tắt. Vẫn ngắt USB?'))
        await closePort(session,'Đã ngắt USB khi chưa xác nhận DAC OFF. Kiểm tra OLED.');
      return;
    }
  }
  await closePort(session);
};
setInterval(()=>{
  if(!active||active.closing||opening)return;
  const age=performance.now()-active.at;
  if(!active.verified&&age>6500)closePort(active,'Không nhận được dữ liệu TáoLab v5. Kiểm tra đúng bo, cáp và phiên bản đã nạp.');
  else if(active.verified&&age>2800&&current){current=null;render();help('Bo không phản hồi. Xem OLED trước khi tiếp tục. Giữ BOOT 1,2 giây để tắt nếu cần.',true)}
},500);
if(available)navigator.serial.addEventListener('disconnect',event=>{
  if(active&&event.target===active.port)closePort(active,lost);
});
else help('Bạn vẫn xem được 44 đồ thị. Để điều khiển ESP32, mở trang này trực tiếp bằng Chrome hoặc Edge trên máy tính có USB.',true);
for(const f of frequencies){
  const b=document.createElement('button');b.type='button';b.value=String(f);b.textContent=fmt(f,0);
  b.onclick=()=>{hz.value=String(f);dirty=true;draft()};el('ticks').append(b);
}
kind.onchange=hz.oninput=()=>{dirty=true;draft()};
el('settings').onsubmit=e=>{e.preventDefault();if(!apply.disabled)send(kind.value+hz.valueAsNumber)};
for(let i=1;i<=3;i++)el('demo'+i).onclick=()=>send('DEMO'+i);
el('cancelDemo').onclick=()=>send('DEMO0');
for(const clear of [false,true])el(clear?'clearRef':'saveRef').onclick=()=>{
  if(!pending&&allowedReference(current,clear)&&confirmReference(current,clear))send((clear?'DEL:':'REF:')+current.mode);
};
stopButton.onclick=()=>send('OFF');
el('download').onclick=()=>{
  const keys=['clock','mode','hz','status','vin','vout','dc1','dc2','z','ph','errIn','errOut','foldIn','foldOut','spread','dp','seq'];
  const lines=['Giờ,Mã,Tần số Hz,Trạng thái,Vin mVpp,Vout mVpp,CH1 DC mV,CH2 DC mV,Z ohm,Pha độ,Phần dư Vin %,Phần dư Vout %,Theo pha Vin %,Theo pha Vout %,Lệch Z %,Lệch pha độ,STT,So sánh điện học,Mốc ohm,Trung vị ohm,Chênh so với mốc %,Số lượt so sánh,Có SYNC,Dư lượng'];
  for(const r of rows)lines.push(keys.map(k=>r[k]??'').join(',')+','+comparisonCSV(r));
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}));
  a.download='TaoLab_ESP32_'+Date.now()+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
};
historyTable();render();
