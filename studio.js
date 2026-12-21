'use strict';
(function(){
 const C=window.TaoLabResearch,planKey='TaoLab-plan-v2',scopeKey='TaoLab-scope-v2';
 const read=(k,otherwise)=>{try{return JSON.parse(localStorage.getItem(k)||'null')||otherwise}catch{return otherwise}};
 const storeJSON=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{toast('Bộ nhớ trình duyệt đầy hoặc bị khóa. Hãy xuất CSV.');return false}};
 const txt=(tag,value,cls)=>{const el=document.createElement(tag);el.textContent=value;if(cls)el.className=cls;return el};
 const exportRows=(name,rows)=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff',rows.map(r=>r.map(field).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));a.download='TaoLab-'+name+'-'+C.day(Date.now())+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),15000)};
 const val=id=>$(id).value.trim();const fill=(id,v)=>$(id).value=v??'';
 const qty=x=>x==null?'':String(+x.toPrecision(8));
 const slots=['A','B','C'];let plan=read(planKey,null),scopes=read(scopeKey,[]),picked=null,scopeId='',lastGood=null,externalPool=[],loading=0;
 const sessions=(bench=false)=>C.sessions(records,run?'r:'+run.id:captureId?'c:'+captureId:'',bench);
 const allApples=()=>plan?plan.names.flatMap((name,i)=>[1,2,3,4].map(n=>({code:slots[i]+'0'+n,batch:plan.label+' · '+name,name}))):[];
 const same=(a,b)=>a&&b&&C.canon(a.code)===C.canon(b.code)&&C.canon(a.batch)===C.canon(b.batch);
 const controls=['externalHz','externalIn','externalOut','externalPhase','externalNote'];
 function open(){
  renderPlan();const prior=val('scopePick');loadScope(scopeId||prior);scopeId='';
 }
 function renderPlan(){
  const apples=allApples(),pool=sessions(),list=$('fruitList'),labels=$('stickerList');list.replaceChildren();labels.replaceChildren();
  let done=0,sites=0;
  set('lotTitle',plan?'Đợt '+plan.label:'');
  const stats=window.TaoSelf.summarise(pool,apples);window.TaoSelf.draw(stats,exportRows);
  for(const [i,name] of (plan?.names||[]).entries()){
   const group=txt('div','','groupRow');group.append(txt('h3',slots[i]+' · '+name));
   for(const a of apples.slice(4*i,4*i+4)){
    const matched=[...stats.values()].map(v=>v.fruit.find(x=>same(a,x))).sort((a,b)=>b.n-a.n)[0];
    const ms=pool.filter(s=>same(a,s)&&s.mode==='15 giây'),numbers=new Set(['1','2','3'].filter((_,j)=>matched?.sites[j])),size=numbers.size;
    if(size===3)done++;sites+=size;
    const b=txt('button','',size===3?'appleSlot complete':'appleSlot');b.type='button';b.disabled=recording||scanning;
    const marks=txt('span','','marks');for(const n of ['1','2','3'])marks.append(txt('span',n,numbers.has(n)?'hit':''));
    b.append(txt('b',a.code),marks,txt('small',size===3?'Đã đo đủ 3 vị trí':size?size+'/3 vị trí':'Chưa đo'));
    b.onclick=()=>useApple(a,ms,numbers);group.append(b);
    labels.append(txt('div',plan.label+' · '+a.code+' · '+name+'     □ 1     □ 2     □ 3'));
   }
   list.append(group);
  }
  set('studyProgress',plan?done+'/'+apples.length+' quả đủ 3 vị trí · '+sites+'/'+apples.length*3+' vị trí':'Chưa lập lô');
  $('planCSV').disabled=$('planPrint').disabled=!plan;
  set('planLabel',plan?plan.label+' · '+done+'/'+apples.length+' quả hoàn tất':'Lập danh sách 8–12 quả');
  set('planSub',plan?'Xem tiến độ và chọn quả tiếp theo':'Mỗi giống 4 quả, mỗi quả 3 vị trí');
 }
 function useApple(a,ms,numbers){
  if(recording||scanning){toast('Kết thúc phiên đang ghi trước khi đổi quả.');return}
  select(0,target);picked=a;fill('code',a.code);fill('batch',a.batch);fill('note','');fill('site',['1','2','3'].find(n=>!numbers.has(n))||'1');fill('studyRole',ms[0]?.role||'explore');
  set('routeTitle',a.code+' · '+a.name);$('routeSample').hidden=false;clearReport();sync();location.hash='do';window.scrollTo({top:0,behavior:'smooth'});
 }
 function metadata(){return picked?{lot:plan.label,cultivar:picked.name}:{}}
 function benchSaved(row){lastGood=sessions(true).find(s=>s.id==='s:'+row.time+':'+row.seq);if(!lastGood)return;
  $('nextSite').hidden=true;$('afterMeasure').hidden=false;set('lastRun','Tải '+row.nominal+' Ω · '+num(row.ohm/1000,3)+' kΩ');
 }
 function resetResult(){lastGood=null;$('nextSite').hidden=false;$('afterMeasure').hidden=true}
 function canStart(){
  if(!picked)return true;
  if(!val('site')){toast('Chọn vị trí 1, 2 hoặc 3 cho quả trong lô.');$('site').focus();return false}
  if(!val('gap')||!val('depth')){toast('Nhập cách tâm và độ sâu thực tế.');return false}
  const old=sessions().filter(s=>same(s,picked)&&s.mode==='15 giây');
  if(old.length&&old[0].role!==val('studyRole')){toast('Giữ cùng vai trò cho cả quả.');return false}
  if(old.some(s=>s.site===val('site')&&s.probe===val('probeType')&&+s.gap===+val('gap')&&+s.depth===+val('depth')&&s.cal===frame.cal))return confirm('Vị trí này đã đo. Ghi thêm một lần lặp tại cùng vị trí?');
  return true;
 }
 function unlink(){resetResult();picked=null;$('routeSample').hidden=true;$('batch').readOnly=$('code').readOnly=false}
 $('unlink').onclick=()=>{unlink();fill('code','');fill('batch','');fill('site','');fill('note','');clearSample();clearReport()};
 function sync(){if(picked){$('code').readOnly=$('batch').readOnly=true} $('planSave').disabled=recording||scanning;if(recording)$('nextSite').disabled=true;}
 function changed(){renderPlan();if(!$('lo-mau').hidden)loadScope(val('scopePick'))}
 function finished(id,complete){lastGood=complete?sessions().find(s=>s.id==='r:'+id):null;$('afterMeasure').hidden=!lastGood;
  if(lastGood){set('lastRun',lastGood.code+' · '+(lastGood.site?'Vị trí '+lastGood.site+' · ':'')+num(lastGood.z/1000,3)+' kΩ');set('nextSite',(!lastGood.site||lastGood.site==='3')?'Về danh sách quả →':'Vị trí tiếp theo →')}
  changed();
 }
 $('addScope').onclick=()=>{if(!lastGood)return;scopeId=lastGood.id;location.hash='lo-mau';setTimeout(()=>$('scopeEntry').scrollIntoView(),100)};
 $('nextSite').onclick=()=>{if(!lastGood||recording)return;if(!lastGood.site||lastGood.site==='3'||!same(lastGood,{code:val('code'),batch:val('batch')})){location.hash='lo-mau';return}fill('site',String(+lastGood.site+1));fill('note','');$('afterMeasure').hidden=true;clearSample();clearReport();$('site').scrollIntoView({block:'center'})};
 $('site').onchange=()=>{clearSample();clearReport()};
 $('types').onchange=()=>$('varCBox').hidden=val('types')!=='3';
 $('planSave').onclick=()=>{
  const names=slots.slice(0,+val('types')).map(k=>val('var'+k)),label=val('seriesName');
  if(names.some(s=>!s)||!label||new Set(names.map(C.canon)).size!==names.length){toast('Nhập tên đợt và tên khác nhau cho từng giống.');return}
  const next={names,label};
  if(plan&&JSON.stringify(plan)!==JSON.stringify(next)&&!confirm('Thay danh sách đang hiển thị? Dữ liệu cũ vẫn giữ trong Nhật ký.'))return;
  if(!storeJSON(planKey,next))return;if(picked)$('unlink').click();plan=next;renderPlan();toast('Đã lưu danh sách quả trên trình duyệt này.');
 };
 $('planPrint').onclick=()=>window.print();
 $('planCSV').onclick=()=>{
  const rows=[['dot','giong','ma_qua','vi_tri','phien','thoi_gian_VN','vai_tro','que','cach_mm','sau_mm','Z_ohm','pha_do','Vin_mVpp','Vout_mVpp','scope_Hz','scope_CH1_Vpp','scope_CH2_Vpp','scope_pha_do','ghi_chu','ghi_chu_scope','hieu_chinh','hop_le','tong','q1_ohm','q3_ohm','f_dat_hz']],pool=sessions();
  for(const a of allApples())for(const i of ['1','2','3']){
   const matches=pool.filter(s=>same(s,a)&&s.site===i&&s.mode==='15 giây');
   if(!matches.length)rows.push([plan.label,a.name,a.code,i,...Array(22).fill('')]);
   for(const s of matches){const x=scopes.find(v=>v.session.id===s.id);rows.push([plan.label,a.name,a.code,i,s.id,date(s.time),s.role,s.probe,s.gap,s.depth,s.z,s.phase,s.vin,s.vout,x?.freq,x?.vin,x?.vout,x?.phase,s.note,x?.note,Number(s.cal),s.valid,s.total,s.q1,s.q3,1000])}
  }
  exportRows('lo-tao',rows);
 };
 function knownScope(){return scopes.find(v=>v.session.id===val('scopePick'))}
 function loadScope(prefer=''){
  const select=$('scopePick');externalPool=sessions(true);
  for(const x of scopes)if(!externalPool.some(s=>s.id===x.session.id))externalPool.push(x.session);
  select.replaceChildren(new Option(externalPool.length?'Chọn đúng mã và thời điểm đo':'Chưa có lần đo táo có mã hoặc tải thử',''));
  for(const s of externalPool)select.add(new Option([s.code,s.fruit===5?'Tải '+(s.nominal||'?')+' Ω':s.batch,s.site?'Vị trí '+s.site:'',date(s.time),s.note,s.mode,num(s.z/1000,3)+' kΩ'].filter(Boolean).join(' · '),s.id));
  select.value=externalPool.some(s=>s.id===prefer)?prefer:'';restoreExternal();renderExternal();
 }
 function restoreExternal(){
  loading++;const x=knownScope();[x?.freq,x?.vin,x?.vout,x?.phase,x?.note].forEach((n,i)=>fill(controls[i],n));
  $('externalFile').value='';$('saveExternal').disabled=!val('scopePick');$('deleteExternal').hidden=!x;
  set('externalStatus',x?'Đã lưu. Khi sửa, các số đo cũ của phiên này sẽ được thay thế.':'');
 }
 $('scopePick').onchange=restoreExternal;
 function renderExternal(){
   $('exportExternal').disabled=!scopes.length;const host=$('externalTable');host.replaceChildren();if(!scopes.length)return;
   const table=document.createElement('table'),h=table.createTHead().insertRow();
   for(const name of ['Mẫu / vị trí','Giờ đo','Hz','CH1 / CH2 (Vpp)','Pha (°)','|Z| ESP32','Chênh Vin / Vout',''])h.append(txt('th',name));
   const body=table.createTBody();for(const x of scopes){const s=x.session,row=body.insertRow();
    for(const v of [s.code+' / '+(s.site||'—'),date(s.time),x.freq,x.vin+' / '+x.vout,x.phase??'—',num(s.z/1000,3)+' kΩ',num((s.vin/1000/x.vin-1)*100,1)+'% / '+num((s.vout/1000/x.vout-1)*100,1)+'%'])row.insertCell().textContent=v;
    const b=txt('button','Xem','link');b.onclick=()=>{fill('scopePick',s.id);restoreExternal();$('scopePick').focus()};row.insertCell().append(b)
   }host.append(table);
 }
 $('saveExternal').onclick=()=>{try{
   const session=externalPool.find(s=>s.id===val('scopePick'));if(!session)throw Error('Chọn một phiên đo trước.');
   const data=window.TaoScope.read(val('externalHz'),val('externalIn'),val('externalOut'),val('externalPhase'));
   const x={session,...data,note:val('externalNote'),updated:Date.now()};
   if(knownScope()&&!confirm('Cập nhật số đo máy hiện sóng cho phiên đã chọn?'))return;
   const next=[x,...scopes.filter(v=>v.session.id!==session.id)];if(!storeJSON(scopeKey,next))return;
   scopes=next;renderExternal();$('deleteExternal').hidden=false;
   set('externalStatus','Đã lưu '+session.code+'. '+(Math.abs(x.freq-1000)>50?'Tần số lệch hơn 5% so với 1 kHz đặt. Kiểm tra máy và thang đo.':'Chênh lệch tính theo (ESP32 / máy hiện sóng − 1) × 100%.'));
  }catch(e){set('externalStatus',e.message)}
 };
 $('deleteExternal').onclick=()=>{const x=knownScope();if(!x||!confirm('Xóa số đo máy hiện sóng ghép với phiên này?'))return;const next=scopes.filter(v=>v.session.id!==x.session.id);if(!storeJSON(scopeKey,next))return;scopes=next;loadScope(x.session.id)};
 $('externalFile').onchange=async()=>{
   const f=$('externalFile').files[0];if(!f)return;const token=++loading;
   try{
    if(!val('scopePick'))throw Error('Chọn đúng phiên trước khi nhập tệp.');
    if(f.size>12*1024*1024)throw Error('Tệp tối đa 12 MB. Có thể nhập số đo bằng tay.');
    const raw=await f.text();if(token!==loading)return;
    const a=window.TaoScope.parse(raw);fill('externalHz',qty(a.freq));fill('externalIn',qty(a.vin));fill('externalOut',qty(a.vout));fill('externalPhase','');fill('externalNote',f.name.slice(0,120));
    set('externalStatus','Đọc '+a.count+' điểm. Kiểm tra đơn vị s và V, xác nhận lại tần số trước khi lưu. Pha nhập theo máy. Giữ riêng tệp gốc.');
   }catch(e){if(token===loading){for(const id of controls)fill(id,'');set('externalStatus',e.message)}}
 };
 $('exportExternal').onclick=()=>exportRows('oscilloscope',[['phien','ma_qua','nhom','vi_tri','gio_VN','f_Hz','CH1_Vpp','CH2_Vpp','pha_CH2_so_CH1_do','Vin_ESP_mVpp','Vout_ESP_mVpp','Z_ohm','pha_Z_do','ghi_chu_scope','loai_mau','R_danh_dinh_ohm'],...scopes.map(x=>{const s=x.session;return [s.id,s.code,s.batch,s.site,date(s.time),x.freq,x.vin,x.vout,x.phase,s.vin,s.vout,s.z,s.phase,x.note,s.fruit===5?'Điện trở':'Táo',s.nominal]})]);
 if(plan){fill('types',plan.names.length);fill('seriesName',plan.label);plan.names.forEach((s,i)=>fill('var'+slots[i],s))}else fill('seriesName',C.day(Date.now()));
 $('types').onchange();window.studio={open,changed,sync,unlink,finished,metadata,canStart,resetResult,benchSaved};renderPlan();if(!$('lo-mau').hidden)open();
})();
