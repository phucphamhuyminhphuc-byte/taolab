'use strict';
// No network transport. Reports and optional original documents stay in IndexedDB.
(function(){
 const C=window.TaoLabResearch;
 const val=id=>$(id).value.trim(),put=(id,v)=>$(id).value=v??'';
 const quantity=v=>v==null?'—':v.toLocaleString('vi-VN',{maximumSignificantDigits:10,useGrouping:false});
 const opt=(id,options)=>Object.entries(options).forEach(([k,v])=>$(id).add(new Option(v,k)));
 opt('labAnalyte',C.compounds);opt('labMatrix',C.matrices);opt('labState',C.states);
 $('labDate').max=C.day(Date.now());
 let db=null,saved=[],choices=[],editing=null,checked=new Set(),groups=new Map(),saveBusy=false,opened=false,reading=false;
 const controls={lab:'labName',number:'labNumber',labSample:'labSample',date:'labDate',analyte:'labAnalyte',matrix:'labMatrix',method:'labMethod',series:'labSeries',state:'labState',unit:'labUnit',value:'labValue',uncertainty:'labUncertainty',lod:'labLod',loq:'labLoq',notes:'labNotes',confirmCode:'labConfirm'};
 function reportError(message=''){set('labMessage',message);$('labMessage').hidden=!message}
 function element(tag,txt,cls){const el=document.createElement(tag);if(txt!=null)el.textContent=txt;if(cls)el.className=cls;return el}
 function button(text,fn,cls='link'){const b=element('button',text,cls);b.type='button';b.onclick=fn;return b}
 function download(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),15000)}
 function dbReady(){return new Promise((resolve,reject)=>{
   const req=indexedDB.open('taolab-paired-v1',1);
   req.onupgradeneeded=()=>{req.result.createObjectStore('results',{keyPath:'id'});req.result.createObjectStore('files')};
   req.onsuccess=()=>{db=req.result;db.onversionchange=()=>db.close();resolve()};
   req.onblocked=req.onerror=()=>reject(new Error('Trình duyệt không mở được bộ nhớ phiếu. Hãy kiểm tra quyền lưu trữ.'));
 })}
 function read(store,id){return new Promise((resolve,reject)=>{
   const tx=db.transaction(store),o=tx.objectStore(store),q=id?o.get(id):o.getAll();
   q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);
 })}
 // Check for concurrent edits and duplicate samples inside the same transaction as the write.
 function commit(old,fields,selected,attachment,remove=false){return new Promise((resolve,reject)=>{
   const tx=db.transaction(['results','files'],'readwrite'),store=tx.objectStore('results'),files=tx.objectStore('files');
   let item,failure;
   tx.oncomplete=()=>resolve(item);
   tx.onabort=()=>reject(failure||new Error('Chưa lưu được phiếu. Kiểm tra dung lượng còn trống.'));
   const q=store.getAll();q.onsuccess=()=>{
    try{
     const current=old&&q.result.find(x=>x.id===old.id);
     if(old&&(!current||old.updated!==current.updated))throw Error('Phiếu đã bị thay đổi ở cửa sổ khác. Đóng biểu mẫu và mở lại.');
     if(remove){store.delete(old.id);files.delete(old.id);return}
     item=C.build(fields,selected,q.result,old);
     item.file=attachment?{name:attachment.name,size:attachment.size}:fields.removeFile?null:old?.file||null;
     if(attachment)files.put(attachment,item.id);else if(!item.file)files.delete(item.id);
     store.put(item);
    }catch(e){failure=e;tx.abort()}
   };
 })}
 async function validFile(f){
   if(!f)return null;
   if(!f.size||f.size>10*1024*1024)throw Error('Chọn tệp có nội dung, tối đa 10 MB.');
   const bytes=new Uint8Array(await f.slice(0,8).arrayBuffer());
   const signature=[['application/pdf',/\.pdf$/i,[37,80,68,70,45]],['image/jpeg',/\.jpe?g$/i,[255,216,255]],['image/png',/\.png$/i,[137,80,78,71,13,10,26,10]]].find(([mime,re,s])=>re.test(f.name)&&(!f.type||mime===f.type)&&s.every((v,i)=>bytes[i]===v));
   if(!signature)throw Error('Tệp không đúng định dạng PDF, JPG hoặc PNG.');return f;
 }
 const activeKey=()=>run?'r:'+run.id:captureId?'c:'+captureId:'';
 function available(){return C.sessions(records,activeKey())}
 function status(){
  const pool=available(),n=pool.length;
  $('labNew').disabled=!db||!n||saveBusy;$('labExport').disabled=!saved.length;
  set('startTitle',n?n+' lần đo táo có mã · '+saved.length+' kết quả đã ghép':saved.length?'Đã lưu '+saved.length+' kết quả kiểm nghiệm':'Bắt đầu bằng một quả táo có mã');
  set('startText',n?'Chọn một hoặc nhiều vị trí của cùng quả, xác nhận mã mẫu rồi nhập số liệu từ phòng thử nghiệm.':'Trên bàn đo, nhập mã quả và tên lô, chọn vai trò rồi ghi 15 giây. Phiên dừng sớm, số đo lỗi và điện trở chuẩn được loại khỏi danh sách.');
  set('startAction',n?'Về bàn đo →':'Ghi mẫu đầu tiên →');
 }
 async function open(){
  if(reading)return;reading=true;opened=true;
  try{
   if(!db)await dbReady();saved=(await read('results')).sort((a,b)=>b.updated-a.updated);
   reportError();render();
  }catch(e){reportError(e.message||'Lỗi đọc dữ liệu phiếu trên trình duyệt này.');status()}
  finally{reading=false}
 }
 function changed(){if(opened&&!$('kiem-nghiem').hidden)status()}
 window.TaoLabUI={open,changed};
 const sessionLabel=s=>s.code+' · '+(s.batch||'Chưa ghi lô')+' · '+date(s.time)+' · '+s.mode+' · '+num(s.z/1000,3)+' kΩ'+(s.site?' · Vị trí '+s.site:'')+(s.note?' · '+s.note:'');
 function listOptions(prefer){
  const query=C.canon(val('labSearch')),pick=$('labPick');pick.replaceChildren(new Option('Chọn lần đo đã lưu…',''));
  for(const s of choices)if(C.canon(sessionLabel(s)).includes(query))pick.add(new Option(sessionLabel(s),s.id));
  pick.value=prefer&&Array.from(pick.options).some(o=>o.value===prefer)?prefer:'';
  if(!pick.value){checked.clear();$('labChoices').replaceChildren();set('labSelection',pick.options.length>1?'':'Không có mã phù hợp.');$('labSame').checked=false}
 }
 function current(){return choices.find(s=>s.id===val('labPick'))}
 function updateSelected(){
  const s=current();if(!s)return;
  set('labSelection',s.code+' · '+(s.batch||'Chưa có lô')+' · '+C.roles[s.role]+' · '+checked.size+' lần đo · '+(probeNames[s.probe]||'Que khác')+' · '+(s.gap||'—')+' / '+(s.depth||'—')+' mm');
  set('selectionHelp',s.mode==='15 giây'&&s.cal&&s.gap&&s.depth&&s.batch&&s.probe!=='other'?'Chọn đúng các vị trí trên cùng quả. Mỗi quả chỉ đóng góp một điểm cho từng chất và phần mẫu.':'Có thể lưu và xuất CSV. Đồ thị cần phiên 15 giây đã hiệu chỉnh, có tên lô và cấu hình que.');
 }
 function selectSession(initial=false){
  const a=current();$('labChoices').replaceChildren();
  if(!initial){checked.clear();$('labSame').checked=false;put('labConfirm','')}
  if(!a){set('labSelection','');return}
  checked.add(a.id);
  if(!editing&&!initial&&C.compounds[a.target])put('labAnalyte',a.target);
  for(const s of choices.filter(s=>C.compatible(s,a))){
    const label=element('label',null,'lab-check'),box=element('input');box.type='checkbox';box.checked=checked.has(s.id);box.disabled=s.id===a.id;
    box.onchange=()=>{if(box.checked)checked.add(s.id);else checked.delete(s.id);$('labSame').checked=false;updateSelected()};
    label.append(box,element('span',date(s.time)+' · '+num(s.z/1000,3)+' kΩ · '+s.valid+'/'+s.total+' · '+(s.site?'Vị trí '+s.site+' · ':'')+(s.note||s.mode)));$('labChoices').append(label);
  }
  updateSelected();
 }
 function units(){
   const unit=$('labUnit');unit.replaceChildren();const liquid=val('labMatrix')==='juice';
   for(const name of Object.keys(C.unitScale))if(liquid===name.endsWith('/L'))unit.add(new Option(name,name));
 }
 function values(){return {...Object.fromEntries(Object.entries(controls).map(([k,id])=>[k,val(id)])),same:$('labSame').checked,removeFile:$('labRemoveFile').checked}}
 function outcome(r){
  if(r.state==='quant')return quantity(r.value)+(r.uncertainty===null?'':' ± '+quantity(r.uncertainty))+' '+r.unit;
  const limit=r.state==='loq'?r.loq:r.state==='lod'?r.lod:null;
  return C.states[r.state]+(limit===null?'':' (< '+quantity(limit)+' '+r.unit+')');
 }
 function preview(){
   const quant=val('labState')==='quant';$('valueLabel').hidden=$('uncertaintyLabel').hidden=!quant;
   if(!val('labState')||!val('labMatrix')){set('labPreview','Chọn phần mẫu và cách ghi trên phiếu.');return}
   try{const r=C.result(values());set('labPreview',quant?'Giá trị dùng cho đồ thị · '+quantity(r.standardValue)+' '+r.standard:outcome(r)+' · Giữ nguyên ký hiệu, không tính là 0.')}
   catch(e){set('labPreview',e.message)}
 }
 function edit(old=null){
   if(saveBusy)return;
   editing=old;$('labForm').reset();set('labProblem','');reportError();
   choices=available();if(old){
     const snapshots=new Map(old.sessions.map(s=>[s.id,s]));
     choices=[...old.sessions,...choices.filter(s=>!snapshots.has(s.id)&&C.compatible(s,old.sessions[0]))];
   }
   checked=new Set(old?.sessions.map(s=>s.id)||[]);
   set('editTitle',old?'Sửa phiếu · '+old.code:'Ghép phiếu mới');
   set('labSubmit',old?'Cập nhật phiếu':'Lưu kết quả ghép');
   $('labRemoveLabel').hidden=!old?.file;
   set('fileNote',old?.file?'Tệp đã lưu · '+old.file.name+'. Chọn tệp khác để thay thế.':'PDF, JPG hoặc PNG tối đa 10 MB. Web không tự đọc nội dung tệp.');
   $('labSearch').disabled=!!old;$('labPick').disabled=!!old;
   listOptions(old?.sessions[0].id);selectSession(true);
   if(old)put('labMatrix',old.matrix);units();
   if(old)for(const [k,id] of Object.entries(controls))put(id,old[k]);
   $('labEditor').hidden=false;preview();$('labEditor').scrollIntoView({block:'start'});
 }
 function close(){editing=null;checked.clear();$('labForm').reset();$('labEditor').hidden=true;set('labProblem','')}
 $('labNew').onclick=()=>{if($('labEditor').hidden)edit();else $('labEditor').scrollIntoView()};
 $('labCancel').onclick=()=>{close();$('labStart').scrollIntoView()};
 $('labSearch').oninput=()=>listOptions(val('labPick'));
 $('labPick').onchange=()=>selectSession();
 $('labMatrix').onchange=()=>{units();preview()};
 for(const id of ['labState','labUnit','labValue','labUncertainty','labLod','labLoq'])$(id).oninput=preview;
 $('labFile').onchange=()=>{if($('labFile').files.length)$('labRemoveFile').checked=false};
 $('labRemoveFile').onchange=()=>{if($('labRemoveFile').checked)$('labFile').value=''};
 $('labForm').onsubmit=async e=>{
  e.preventDefault();if(saveBusy)return;
  set('labProblem','');saveBusy=true;$('labSubmit').disabled=$('labCancel').disabled=true;
  try{
   const fields=values(),selected=choices.filter(s=>checked.has(s.id)),old=editing;
   if(!current()||!selected.length)throw Error('Chọn lần đo đã lưu của quả táo trên phiếu.');
   C.build(fields,selected,saved,old);
   const file=await validFile($('labFile').files[0]);
   const item=await commit(old,fields,selected,file);
   close();saved=[item,...saved.filter(r=>r.id!==item.id)];put('labFilter','');render(C.seriesKey(item));
   $('labSaved').scrollIntoView({block:'start'});toast('Đã lưu phiếu cho '+item.code+'.');
  }catch(err){set('labProblem',err.message||'Không lưu được kết quả.');$('labProblem').scrollIntoView({block:'nearest'})}
  finally{saveBusy=false;$('labSubmit').disabled=$('labCancel').disabled=false;status()}
 };
 async function remove(r){
  if(saveBusy||!confirm('Xóa kết quả '+C.compounds[r.analyte]+' trên phiếu '+r.number+' và tệp đính kèm của kết quả này? Số đo gốc vẫn còn trong nhật ký.'))return;
  try{await commit(r,null,null,null,true);if(editing?.id===r.id)close();await open();toast('Đã xóa kết quả ghép.')}
  catch(err){reportError(err.message)}
 }
 async function fetchOriginal(r){try{const file=await read('files',r.id);if(!file)throw Error('Không thấy tệp đã lưu.');download(file,r.file.name)}catch(err){reportError(err.message)}}
 function showRows(){
  const host=$('labRows'),q=C.canon(val('labFilter'));host.replaceChildren();
  for(const r of saved){
   if(!C.canon([r.code,r.lab,r.labSample,r.number,r.batch,r.series,C.compounds[r.analyte]].join(' ')).includes(q))continue;
   const row=element('article',null,'lab-row'),a=element('div'),b=element('div'),act=element('div',null,'actions');
   a.append(element('b',r.code+' · '+C.compounds[r.analyte]),element('small',C.matrices[r.matrix]+' · '+C.roles[r.role]+' · '+(r.batch||'Chưa ghi lô')),element('small',r.lab+' · '+r.number+' · '+r.date));
   b.append(element('strong',outcome(r)),element('small','Phiếu · '+r.method),element('small','Mạch · '+num(r.z/1000,3)+' kΩ · '+num(r.phase,1)+'° · '+r.sessions.length+' lần đo'));
   if(r.file)act.append(button('Tải tệp',()=>fetchOriginal(r)));
   if([1,5].includes(r.analyte)){
    const alt=r.analyte===1?5:1;
    if(!saved.some(x=>x.analyte===alt&&x.matrix===r.matrix&&C.canon(x.batch)===C.canon(r.batch)&&C.canon(x.code)===C.canon(r.code)))act.append(button('+ '+C.compounds[alt],()=>{
     edit(r);editing=null;$('labRemoveLabel').hidden=true;put('labAnalyte',alt);
     for(const id of ['labState','labValue','labLod','labLoq','labUncertainty','labNotes','labConfirm','labMethod'])put(id,'');
     set('editTitle','Thêm '+C.compounds[alt]+' · '+r.code);set('labSubmit','Lưu kết quả ghép');set('fileNote','Kiểm tra lại thông tin phiếu. Kết quả và tệp được lưu riêng theo từng chất.');preview();
    }));
   }
   act.append(button('Sửa',()=>edit(r)),button('Xóa',()=>remove(r),'link remove'));
   const details=element('details');details.append(element('summary','Thông tin mẫu và các lần đo'));
   details.append(element('p','Mẫu trên phiếu '+r.labSample+' · Nhóm '+r.series+' · LOD '+quantity(r.lod)+' · LOQ '+quantity(r.loq)+' '+r.unit+(r.file?' · '+r.file.name:'')));
   for(const s of r.sessions)details.append(element('p',sessionLabel(s)+' · '+(probeNames[s.probe]||'Que khác')+' · cách '+(s.gap||'?')+' mm · sâu '+(s.depth||'?')+' mm · '+(s.cal?'đã hiệu chỉnh':'chưa hiệu chỉnh')));
   if(r.notes)details.append(element('p',r.notes));row.append(a,b,act,details);host.append(row);
  }
  if(!host.childElementCount)host.append(element('p','Không có kết quả phù hợp.','lab-sub'));
 }
 $('labFilter').oninput=showRows;
 function render(prefer){
  status();$('labSaved').hidden=!saved.length;showRows();groups=new Map();
  for(const r of saved){const k=C.seriesKey(r);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r)}
  const picker=$('labGroup'),wanted=prefer||picker.value;picker.replaceChildren();
  for(const [k,rs] of groups){const r=rs[0],s=r.sessions[0];picker.add(new Option([r.series,r.cultivar||'Giống chưa ghi',C.compounds[r.analyte],C.matrices[r.matrix],r.lab,r.method,probeNames[s.probe],(s.gap||'?')+' / '+(s.depth||'?')+' mm',s.cal?'Đã hiệu chỉnh':'Chưa hiệu chỉnh'].join(' · '),k))}
  picker.disabled=!groups.size;if(!groups.size)picker.add(new Option('Chưa có phiếu',''));else if(groups.has(wanted))picker.value=wanted;
  plot();
 }
 function plot(){
  if($('kiem-nghiem').hidden)return;
  const selected=groups.get($('labGroup').value)||[],metric=val('labMetric'),unit=metric==='z'?'kΩ':'°',chem=selected[0]?.standard||'mg/kg';
  const stats=C.analyse(selected,metric),m=stats.model;
  set('labGroupInfo',selected.length?'Nồng độ trên phiếu ('+chem+') và '+(metric==='z'?'trở kháng (kΩ)':'pha (°)')+' của cùng quả.':'Chọn một nhóm sau khi ghép phiếu.');
  const tiles=$('labStats');tiles.replaceChildren();
  for(const [n,label] of [[selected.length,'Kết quả trong nhóm'],[stats.train,'Quả khảo sát'],[stats.test,'Quả kiểm tra'],[selected.length-stats.points.length,'Loại khỏi đồ thị']]){
   const card=element('div');card.append(element('strong',String(n)),element('small',label));tiles.append(card);
  }
  $('labEmpty').hidden=stats.points.length>0;
  const o=stats.omitted,skip=[];
  for(const [n,label] of [[o.limit,'ND hoặc dưới giới hạn'],[o.mode,'không phải phiên 15 giây'],[o.config,'thiếu điều kiện đo'],[o.control,'đối chứng'],[o.overlap,'mã quả hoặc lô kiểm tra trùng khảo sát']])if(n)skip.push(n+' '+label);
  set('labExclusions',skip.length?'Không vẽ '+skip.join(' · ')+'.':'');
  set('labModel',m?'Khảo sát · y = '+quantity(+m.slope.toPrecision(5))+'x '+(m.intercept<0?'−':'+')+' '+quantity(+Math.abs(m.intercept).toPrecision(5))+' · R² = '+num(m.r2,3)+'. '+(m.n?'RMSE trên '+m.n+' quả kiểm tra trong dải là '+quantity(+m.rmse.toPrecision(4))+' '+unit+'.':'Chưa có quả kiểm tra độc lập trong dải.')+' Đây là sai số tín hiệu điện, chưa xác nhận khả năng phát hiện chất.':'Chưa có đường xu hướng. Cần tối thiểu 4 quả khảo sát định lượng tại 3 mức khác nhau, tín hiệu điện có biến thiên. Không dùng số đo để dự đoán dư lượng.');
  const canvas=$('labCanvas'),w=canvas.clientWidth,h=canvas.clientHeight;if(w<5||h<5)return;
  const ratio=Math.min(3,devicePixelRatio||1);canvas.width=w*ratio;canvas.height=h*ratio;
  const ctx=canvas.getContext('2d');ctx.scale(ratio,ratio);ctx.font='12px Manrope, sans-serif';ctx.fillStyle='#546a65';
  const pts=stats.points;const bound=(list,dim)=>{if(!list.length)return [0,1];const a=Math.min(...list),b=Math.max(...list),pad=(b-a||Math.abs(a)||1)*.14;return [dim==='x'?Math.max(0,a-pad):a-pad,b+pad]};
  const [lo,hi]=bound(pts.map(p=>p.x),'x'),ys=pts.map(p=>p.y);if(m)ys.push(m.slope*m.min+m.intercept,m.slope*m.max+m.intercept);
  const [bot,top]=bound(ys,'y'),lx=60,rx=w-33,ty=27,by=h-44;
  const X=x=>lx+(x-lo)*(rx-lx)/(hi-lo),Y=y=>by-(y-bot)*(by-ty)/(top-bot);
  function line(x,y,x1,y1){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x1,y1);ctx.stroke()}
  ctx.fillText(unit,10,15);ctx.strokeStyle='#dce7e4';ctx.textAlign='right';ctx.textBaseline='middle';
  for(let i=0;i<=4;i++){const y=bot+(top-bot)*i/4;line(lx,Y(y),rx,Y(y));if(pts.length)ctx.fillText(quantity(+y.toPrecision(4)),lx-8,Y(y),48)}
  ctx.textAlign='center';const count=w<470?3:6;
  for(let i=0;i<=count;i++){const x=lo+(hi-lo)*i/count;line(X(x),ty,X(x),by);if(pts.length)ctx.fillText(quantity(+x.toPrecision(4)),X(x),by+14,(rx-lx)/count-5)}
  ctx.fillText('Phòng thử nghiệm ('+chem+')',w/2,h-7);
  if(m){ctx.strokeStyle='#237b66';ctx.setLineDash([5,5]);ctx.lineWidth=1.8;line(X(m.min),Y(m.slope*m.min+m.intercept),X(m.max),Y(m.slope*m.max+m.intercept));ctx.setLineDash([])}
  for(const p of pts){ctx.save();ctx.translate(X(p.x),Y(p.y));ctx.beginPath();if(p.role==='check'){ctx.fillStyle='#b76117';ctx.rotate(Math.PI/4);ctx.rect(-5,-5,10,10)}else{ctx.fillStyle='#127457';ctx.arc(0,0,5.5,0,Math.PI*2)}ctx.fill();ctx.strokeStyle='white';ctx.lineWidth=1;ctx.stroke();ctx.restore()}
  canvas.onpointermove=e=>{const p=pts.find(p=>Math.hypot(X(p.x)-e.offsetX,Y(p.y)-e.offsetY)<11);canvas.title=p?p.code+' · '+quantity(p.x)+' '+chem+' · '+quantity(p.y)+' '+unit:''};
 }
 $('labGroup').onchange=$('labMetric').onchange=plot;window.addEventListener('resize',plot);
 $('labExport').onclick=()=>{
  const csv=[['id_ghep','ma_qua','lo','vai_tro','nhom_nghien_cuu','chat','phan_mau','phong_thu','so_phieu','ma_mau_tren_phieu','ngay_phat_hanh','phuong_phap','ky_hieu','ket_qua_goc','don_vi_goc','LOD','LOQ','do_khong_dam_bao','gia_tri_chuan_hoa','don_vi_chuan_hoa','trung_vi_qua_ohm','pha_qua_do','so_lan_do','phien','gio_do_VN','kieu_do','vi_tri','ghi_chu_vi_tri','que','cach_mm','sau_mm','hieu_chinh','f_dat_Hz','Vin_mVpp','Vout_mVpp','Z_ohm','Q1_ohm','Q3_ohm','pha_do','hop_le','tong','ghi_chu','tep_goc','nguon_hoa_hoc','dot','giong']];
  for(const r of saved)for(const s of r.sessions)csv.push([r.id,r.code,r.batch,r.role,r.series,C.compounds[r.analyte],C.matrices[r.matrix],r.lab,r.number,r.labSample,r.date,r.method,r.state,r.value,r.unit,r.lod,r.loq,r.uncertainty,r.standardValue,r.standard,r.z,r.phase,r.sessions.length,s.id,date(s.time),s.mode,s.site,s.note,probeNames[s.probe],s.gap,s.depth,Number(s.cal),1000,s.vin,s.vout,s.z,s.q1,s.q3,s.phase,s.valid,s.total,r.notes,r.file?.name,'Nhập từ phiếu',r.lot,r.cultivar]);
  download(new Blob(['\ufeff',csv.map(r=>r.map(field).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),'TaoLab-ghep-phieu-'+C.day(Date.now())+'.csv');
 };
})();
