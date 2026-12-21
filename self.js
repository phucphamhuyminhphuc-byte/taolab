// Each physical site gets equal weight within a fruit. Repeats at one site are nested.
(function(root){
 'use strict';
 const C=typeof module!=='undefined'?require('./lab-core.js'):root.TaoLabResearch;
 const med=C.quantile;
 function find(session,apple){return C.canon(session.code)===C.canon(apple.code)&&C.canon(session.batch)===C.canon(apple.batch)}
 function summarise(pool,apples){
  const groups=new Map();
  for(const s of pool){
   if(s.mode!=='15 giây'||!['1','2','3'].includes(s.site)||!apples.some(a=>find(s,a)))continue;
   const k=C.configKey(s);if(!groups.has(k))groups.set(k,{cfg:s,rows:[]});groups.get(k).rows.push(s);
  }
  for(const value of groups.values()){
   value.fruit=apples.map(a=>{
    const sessions=value.rows.filter(s=>find(s,a));
    const sites=['1','2','3'].map(n=>{
     const r=sessions.filter(s=>s.site===n);if(!r.length)return null;
     return {z:med(r.map(s=>s.z))/1000,phase:med(r.map(s=>s.phase)),reps:r.length,iqr:med(r.map(s=>s.q3-s.q1))/1000};
    });
    const used=sites.filter(Boolean),z=used.map(v=>v.z),phase=used.map(v=>v.phase),full=used.length===3;
    return {...a,sites,n:used.length,reps:sessions.length,z:full?med(z):null,phase:full?med(phase):null,
     range:full?Math.max(...z)-Math.min(...z):null,phaseRange:full?Math.max(...phase)-Math.min(...phase):null,
     iqr:med(used.map(v=>v.iqr))};
   });
   value.types=[...new Set(apples.map(a=>a.name))].map(name=>{
    const fruit=value.fruit.filter(a=>a.name===name&&a.n===3);
    return {name,fruit,z:med(fruit.map(a=>a.z)),phase:med(fruit.map(a=>a.phase))};
   });
  }
  return groups;
 }
 if(typeof module!=='undefined'){module.exports={summarise};return}
 const el=(tag,value,cls)=>{const e=document.createElement(tag);e.textContent=value;if(cls)e.className=cls;return e};
 function draw(groups,exportRows){
  const cfg=$('studyProbe'),chosen=cfg.value;cfg.replaceChildren();
  for(const [key,{cfg:s}] of groups)cfg.add(new Option([probeNames[s.probe],(s.gap||'?')+' / '+(s.depth||'?')+' mm',s.cal?'Đã chỉnh':'Chưa chỉnh'].join(' · '),key));
  if(groups.has(chosen))cfg.value=chosen;
  function update(){
   const m=$('studyMetric').value,unit=m==='z'?'kΩ':'°',show=v=>v==null?'—':num(v,m==='z'?3:1);
   const plot=$('selfPlot'),table=$('selfTable'),group=groups.get(cfg.value);plot.replaceChildren();table.replaceChildren();
   cfg.hidden=groups.size<1;$('studyMetric').hidden=$('selfCSV').disabled=!group;
   if(!group){set('selfHint','Chọn mã quả ở trên, sau đó ghi 15 giây tại vị trí 1. Số đo đầu tiên sẽ xuất hiện ở đây.');set('selfNote','Không cần phiếu kiểm nghiệm.');return}
   const {fruit,types,cfg:s}=group,full=fruit.filter(a=>a.n===3);
   set('selfHint',full.length+' quả đủ 3 vị trí · '+group.rows.length+' phiên. Mỗi điểm là một quả, vạch đậm là trung vị của những quả đủ 3 vị trí cùng giống.');
   if(full.length){
    const vals=full.map(a=>a[m]),min=Math.min(...vals),max=Math.max(...vals),pad=Math.max((max-min)*.1,m==='z'?.005:.2),lo=m==='z'?Math.max(0,min-pad):min-pad,hi=max+pad;
    const left=v=>100*(v-lo)/(hi-lo)+'%';
    for(const type of types){
     const row=el('div','','dotLine'),track=el('div','','dotTrack');
     row.append(el('b',type.name+' · '+type.fruit.length+'/4'),track,el('strong',type[m]==null?'Chưa đủ':show(type[m])+' '+unit));
     if(type[m]!=null){const tick=el('span','','dotMed');tick.style.left=left(type[m]);track.append(tick)}
     type.fruit.forEach((a,i)=>{const dot=el('span',a.code,'dotFruit');dot.title=a.code+' · '+show(a[m])+' '+unit;dot.style.left=left(a[m]);dot.style.top=(6+i*23)+'px';track.append(dot)});
     if(!type.fruit.length)track.append(el('small','Đang chờ đủ vị trí'));plot.append(row);
    }
    const axis=el('div','','dotLine axis'),scale=el('div','','dotScale');scale.append(el('span',show(lo)),el('span',show((lo+hi)/2)),el('span',show(hi)));axis.append(el('b',unit),scale);plot.append(axis);
   }
   const tab=el('table',''),head=tab.createTHead().insertRow();
   for(const name of ['Quả','Giống','Vị trí 1','Vị trí 2','Vị trí 3','Trung vị ('+unit+')','Max − min ('+unit+')','IQR |Z| (kΩ)','Số phiên'])head.append(el('th',name));
   const body=tab.createTBody();
   for(const a of fruit.filter(v=>v.n)){
    const tr=body.insertRow();for(const v of [a.code,a.name,...a.sites.map(v=>show(v?.[m])),show(a[m]),show(m==='z'?a.range:a.phaseRange),num(a.iqr,3),a.reps])tr.insertCell().textContent=v;
   }
   table.append(tab);
   set('selfNote','Chênh lệch giữa ba vị trí phản ánh cả khác biệt mô quả và cách cắm. IQR là độ dao động trong phiên (Q3 − Q1), lấy trung vị từng vị trí rồi toàn quả. Các lần đo lại cùng vị trí được gộp bằng trung vị. Chỉ so sánh trong cùng cấu hình.'+(groups.size>1?' Có nhiều cấu hình, chọn từng bộ ở trên.':''));
   $('selfCSV').onclick=()=>exportRows('tung-qua',[
    ['lo_va_giong','giong','ma_qua','que','cach_mm','sau_mm','da_hieu_chinh','so_phien','so_vi_tri','Z1_kohm','Z2_kohm','Z3_kohm','Z_qua_kohm','chenh_Z_kohm','IQR_Z_kohm','pha1_do','pha2_do','pha3_do','pha_qua_do','chenh_pha_do'],
    ...fruit.map(a=>[a.batch,a.name,a.code,s.probe,s.gap,s.depth,Number(s.cal),a.reps,a.n,...a.sites.map(v=>v?.z),a.z,a.range,a.iqr,...a.sites.map(v=>v?.phase),a.phase,a.phaseRange])]);
  }
  cfg.onchange=$('studyMetric').onchange=update;update();
 }
 root.TaoSelf={summarise,draw};
})(globalThis);
