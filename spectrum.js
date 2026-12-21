'use strict';
(function(){
 const S=TaoSpectrum,dbKey='TaoLab-sweeps-v1';
 let current=null,shown=null,saved=[],watch=0,broken=false;
 try{const a=JSON.parse(localStorage.getItem(dbKey)||'[]');if(!Array.isArray(a)||!a.every(r=>r&&r.key&&Array.isArray(r.points)))throw Error();saved=a}catch{broken=true}
 const v=id=>$(id).value.trim();
 const info=()=>({fruit,code:v('code')||(fruit===5?'R-'+v('nominal')+'Ω':''),batch:fruit===0?v('batch'):'',site:fruit===0?v('site'):'',probe:fruit===0?v('probeType'):'',gap:fruit===0?v('gap'):'',depth:fruit===0?v('depth'):'',note:fruit===0?v('note'):'',nominal:fruit===5?+v('nominal'):null,source:link?.type??''});
 const label=m=>[fruits[m.fruit],m.code,m.batch,m.site?'Vị trí '+m.site:''].filter(Boolean).join(' · ');
 const description=m=>m.fruit===5?'Tải danh định '+m.nominal+' Ω':m.fruit===0?[probeNames[m.probe],(m.gap||'?')+' mm cách tâm',(m.depth||'?')+' mm sâu'].join(' · '):'Giữ nguyên cặp que và vị trí';
 const notice=t=>{set('scanAlert',t);$('scanAlert').hidden=!t};
 const problem=m=>{
  if(!link)return 'Kết nối ESP32 qua Bluetooth hoặc USB để quét.';
  if(recording)return 'Chờ kết thúc phiên đang ghi ở Bàn đo.';
  if(!isFresh())return 'Chờ tín hiệu 1 kHz từ mạch.';
  if(m.fruit===5&&(!m.nominal||!$('nominal').checkValidity()))return 'Nhập trị số điện trở ở Bàn đo.';
  if(m.fruit!==5&&(!m.code||m.code==='—'))return 'Nhập mã mẫu ở Bàn đo hoặc chọn một quả trong Lô táo.';
  if(m.fruit===0&&(!m.gap||!m.depth||!$('gap').checkValidity()||!$('depth').checkValidity()))return 'Nhập khoảng cách và độ sâu thực tế ở Bàn đo.';
  if(frame.status)return statuses[frame.status]+'. Kiểm tra tải và nguồn của 741.';
  return '';
 };
 function sync(){
  if($('pho').hidden)return;
  const m=current||info(),msg=current?'':problem(m);
  set('scanName',label(m));set('scanMeta',description(m));
  $('scanGo').disabled=!!msg;set('scanGo',current?'Dừng quét':'Quét 6 tần số');
  $('scanPick').disabled=scanning||!saved.length;$('sweepCSV').disabled=scanning||!saved.length&&!shown;
  $('scanDelete').disabled=scanning||!shown||!saved.some(r=>r.key===shown.key);
  set('scanMessage',current?'Giữ yên que · Đã nhận '+current.points.filter(Boolean).length+'/7 bước':msg||'Sẵn sàng · Khoảng 8 giây · Mỗi điểm gồm 5 lần đọc');
 }
 function list(){
  const p=$('scanPick');p.replaceChildren();
  if(!saved.length||current||shown&&!saved.includes(shown))p.add(new Option(current?'Đang quét…':shown?'Phiên chưa lưu':'Chưa có phiên quét',''));
  for(const r of saved)p.add(new Option(date(r.time)+' · '+label(r),r.key));
  p.value=shown?.key||'';
 }
 function chart(id,metric){
  const canvas=$(id),w=canvas.clientWidth,h=canvas.clientHeight;if(w<40||h<40)return;
  const ratio=Math.min(3,devicePixelRatio||1);canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
  const ctx=canvas.getContext('2d');ctx.scale(ratio,ratio);
  const rows=shown?.points||[],zs=metric==='z';
  const data=S.order.map(i=>{let a=rows[i];return a&&!a.status?a[metric]/(zs?1000:1):null});
  const xs=S.order.map(i=>S.hz[i]);const y=data.filter(Number.isFinite);
  let lo=y.length?Math.min(...y):0,hi=y.length?Math.max(...y):1;
  const pad=Math.max((hi-lo)*.14,zs?Math.max(.01,hi*.008):1);lo=zs?Math.max(0,lo-pad):lo-pad;hi+=pad;
  const L=53,R=w-19,B=h-30,T=15;
  const X=i=>L+(R-L)*Math.log2(xs[i]/125)/4,Y=z=>B-(B-T)*(z-lo)/(hi-lo);
  const line=(a,b,x,y)=>{ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(x,y);ctx.stroke()};
  ctx.strokeStyle='#d9e6e1';ctx.fillStyle='#537069';ctx.font='11px Manrope, sans-serif';ctx.textAlign='right';ctx.textBaseline='middle';
  for(let i=0;i<=4;i++){const v=lo+(hi-lo)*i/4;line(L,Y(v),R,Y(v));if(y.length)ctx.fillText(num(v,zs&&hi-lo<.15?3:zs?2:1),L-7,Y(v),44)}
  ctx.textAlign='center';xs.forEach((f,i)=>{line(X(i),T,X(i),B);const t=f<1000?String(f):f/1000+'k';ctx.fillText(t,X(i),B+(w<335&&i===3?21:10))});
  if(!y.length){ctx.fillStyle='#fff';ctx.fillRect(L,(T+B)/2-15,R-L,30);ctx.fillStyle='#627774';ctx.fillText('Chờ điểm đo hợp lệ',(L+R)/2,(T+B)/2);return}
  ctx.lineWidth=2.2;ctx.strokeStyle=ctx.fillStyle=zs?'#0c7963':'#bc5c25';
  data.forEach((v,i)=>{if(v==null)return;if(i>0&&data[i-1]!=null){ctx.setLineDash(rows[S.order[i]].cal!==rows[S.order[i-1]].cal?[4,4]:[]);line(X(i-1),Y(data[i-1]),X(i),Y(v))}});
  ctx.setLineDash([]);data.forEach((v,i)=>{if(v==null)return;ctx.beginPath();if(rows[S.order[i]].cal)ctx.rect(X(i)-4,Y(v)-4,8,8);else ctx.arc(X(i),Y(v),4,0,2*Math.PI);ctx.fill();ctx.strokeStyle='white';ctx.lineWidth=1;ctx.stroke()});
 }
 function draw(){if(!$('pho').hidden){chart('scanZ','z');chart('scanPhase','phase')}}
 function render(){
  if(!shown)shown=saved[0]||null;
  sync();list();const t=$('scanRows'),bar=$('scanTrack');t.replaceChildren();bar.replaceChildren();
  const rows=shown?.points||[],report=S.metrics(rows),nom=shown?.nominal;
  set('scanStamp',shown?date(shown.time)+' · '+label(shown)+' · '+description(shown)+' · '+shown.source:'Các phiên quét được lưu riêng với nhật ký đo 1 kHz.');
  set('scanN',shown?report.valid+' / 7':'—');set('scanDrift',report.drift===null?'—':num(report.drift,1)+'%');set('scanRatio',report.ratio===null?'—':num(report.ratio,3));
  set('scanExtra',nom?'Sai lệch tải':'Tín hiệu');
  S.hz.forEach((f,i)=>{
   const x=rows[i],ok=x&&x.status===0;const spot=document.createElement('span');spot.className=x?(ok?'scanned':'rejected'):current&&i===rows.length?'next':'';spot.textContent=(f>=1000?f/1000+'k':String(f))+(i===6?' ↺':'');bar.append(spot);
   const r=t.insertRow();if(x&&!ok)r.className='badPoint';const hint=!x?'—':!ok?statuses[x.status]:nom?num((x.z/nom-1)*100,2)+'%':x.cal?'Đã hiệu chỉnh':'Danh định';
   for(const value of [i===6?'7 · Lặp':i+1,f,x?x.n+'/5':'—',ok?num(x.z/1000,3):'—',ok?num(x.phase,2):'—',ok?x.vin+' / '+x.vout:'—',ok?(x.spread===25.5?'≥':'')+num(x.spread,1)+'%':'—',hint])r.insertCell().textContent=value;
  });
  set('scanVerdict',current?'Đang quét. Giữ nguyên hai điểm tiếp xúc.':!shown?'Chọn mẫu ở Bàn đo rồi bấm Quét 6 tần số.':!report.full?'Thiếu điểm hợp lệ. Kiểm tra nguồn và hai que rồi đo lại.':!report.stable?'Độ trôi hoặc độ trải lớn. Giữ cố định đầu kim và đo lại.':'Đủ 7 lượt và độ dao động trong giới hạn kiểm tra điện. Chỉ điểm 1 kHz có thể dùng hệ số hiệu chỉnh đã lưu trên bo.');draw();
 }
 function finish(reason){
  if(!current)return;clearTimeout(watch);const scan=current;current=null;scanning=false;window.studio?.changed();
  if(reason){shown=saved[0]||null;notice(reason)}else{
   shown=scan;const rows=[scan,...saved];
   try{if(broken)throw Error();localStorage.setItem(dbKey,JSON.stringify(rows));saved=rows;notice('')}
   catch{notice('Chưa lưu được. Xuất CSV ngay để giữ lần quét này.')}
  }
  clearSample();render();
 }
 function cancel(message){if(current){send('X'+current.id);finish(message)}}
 function point(x,owner){
  if(!current||owner!==link||!x||x.id!==current.id||current.points[x.i])return;
  current.points[x.i]=x;
  if(current.points.filter(Boolean).length===7)finish();else render();
 }
 $('scanGo').onclick=()=>{
  if(current){cancel('Đã yêu cầu dừng. Không lưu phần quét dở.');return}
  const m=info(),why=problem(m);if(why){notice(why);return}
  const id=1000+crypto.getRandomValues(new Uint16Array(1))[0]%9000;
  scanning=true;window.studio?.changed();current=shown={...m,id,key:String(Date.now())+'-'+id,time:Date.now(),points:[]};notice('');clearSample();render();
  watch=setTimeout(()=>cancel('Không nhận đủ 7 bước. Kiểm tra kết nối và firmware 1.3. Chưa lưu phiên này.'),15500);
  send('Q'+id);
 };
 $('scanPick').onchange=()=>{if(scanning)return;shown=saved.find(x=>x.key===v('scanPick'))||null;notice('');render()};
 $('scanDelete').onclick=()=>{if(!shown||scanning||!confirm('Xóa lần quét đang xem? Số đo 1 kHz trong nhật ký vẫn còn.'))return;
  const rows=saved.filter(x=>x.key!==shown.key);try{localStorage.setItem(dbKey,JSON.stringify(rows));saved=rows;shown=null;notice('');render()}catch{notice('Không thể cập nhật bộ nhớ.')}
 };
 $('sweepCSV').onclick=()=>{
  if(scanning)return;
  const rows=[['phien','gio_VN','utc','nguon','mau','ma','lo','vi_tri','ghi_chu','que','cach_mm','sau_mm','R_danh_dinh_ohm','buoc','f_dat_Hz','hop_le','trang_thai','da_hieu_chinh','Vin_mVpp','Vout_mVpp','Z_ohm','pha_do','phan_du_pct','do_trai_pct','do_trai_bao_hoa','troi_1k_pct','ty_so_125_2000','du_dieu_kien_dien']];
  for(const r of shown&&!saved.includes(shown)?[shown,...saved]:saved){const a=S.metrics(r.points);for(const x of r.points)rows.push([r.key,date(r.time),new Date(r.time).toISOString(),r.source,fruits[r.fruit],r.code,r.batch,r.site,r.note,r.probe,r.gap,r.depth,r.nominal,x.i+1,x.f,x.n,statuses[x.status],Number(x.cal),x.vin,x.vout,x.z,x.phase,x.noise,x.spread,Number(x.spread===25.5),a.drift,a.ratio,Number(a.stable)])}
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff',rows.map(r=>r.map(field).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));a.download='TaoLab-pho-'+Date.now()+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),15000);
 };
 window.scanUI={render,sync,point,lost:()=>finish('Mất kết nối. Đã bỏ phiên quét dở.')};window.addEventListener('resize',draw);document.fonts.ready.then(draw);render();
})();
