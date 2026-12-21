// TáoLab. No electrical reading is an assay. Chemistry is transcribed only.
(function (root) {
  'use strict';
  const roles={explore:'Khảo sát',check:'Kiểm tra độc lập',control:'Đối chứng'};
  const matrices={whole:'Toàn quả',peel:'Vỏ',flesh:'Thịt quả',juice:'Nước táo'};
  const states={quant:'Định lượng',nd:'Không phát hiện (ND)',lod:'Dưới LOD',loq:'Dưới LOQ'};
  const compounds={1:'Acetamiprid',2:'Formaldehyde',3:'Imidacloprid',4:'Malathion',5:'Buprofezin'};
  const unitScale={'mg/kg':1,'µg/kg':0.001,'ng/g':0.001,'mg/L':1,'µg/L':0.001};
  const roleOf=r=>Object.hasOwn(roles,r.studyRole)?r.studyRole:'explore';
  const clean=x=>String(x??'').trim().normalize('NFC');
  const canon=x=>clean(x).replace(/\s+/g,' ').toLocaleLowerCase('vi');
  const key=(...a)=>JSON.stringify(a.map(canon));
  function quantile(list,p=.5){
    if(!list.length)return null;
    const a=[...list].sort((x,y)=>x-y),f=(a.length-1)*p,i=Math.floor(f);
    return a[i]+(a[Math.ceil(f)]-a[i])*(f-i);
  }
  function requireThat(condition,message){if(!condition)throw new Error(message)}
  function decimal(raw,name,required=false,zero=false){
    const t=clean(raw);
    if(!required&&!t)return null;
    requireThat(/^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(t),name+' cần là số thập phân, không kèm đơn vị hoặc dấu phân cách hàng nghìn.');
    const x=Number(t.replace(',','.'));
    requireThat(Number.isFinite(x)&&(zero?x>=0:x>0),name+(zero?' không được âm.':' phải lớn hơn 0. Nếu phiếu ghi ND, chọn Không phát hiện.'));
    return x;
  }
  function day(ms){return new Date(ms+7*3600000).toISOString().slice(0,10)}
  function matrixUnit(m){return m==='juice'?'mg/L':'mg/kg'}
  function result(fields){
    const {state,unit,matrix}=fields;
    requireThat(Object.hasOwn(states,state),'Chọn cách ghi kết quả đúng theo phiếu.');
    requireThat(Object.hasOwn(matrices,matrix),'Chọn phần mẫu phòng thử nghiệm đã phân tích.');
    requireThat(Object.hasOwn(unitScale,unit)&&(matrix==='juice')===unit.endsWith('/L'),'Kiểm tra đơn vị khối lượng hoặc thể tích theo loại mẫu.');
    const lod=decimal(fields.lod,'LOD'),loq=decimal(fields.loq,'LOQ');
    requireThat(lod===null||loq===null||loq>=lod,'LOQ không được nhỏ hơn LOD.');
    const value=state==='quant'?decimal(fields.value,'Kết quả',true):null;
    const uncertainty=state==='quant'?decimal(fields.uncertainty,'Độ không đảm bảo',false,true):null;
    requireThat(state!=='quant'||value>=(loq??lod??0),'Kết quả thấp hơn giới hạn trên phiếu. Kiểm tra lại cách ghi và đơn vị.');
    const norm=v=>v===null?null:Number((v*unitScale[unit]).toPrecision(14));
    return {matrix,state,unit,lod,loq,value,uncertainty,standard:matrixUnit(matrix),standardValue:norm(value),standardLod:norm(lod),standardLoq:norm(loq),standardUncertainty:norm(uncertainty)};
  }
  function context(r){return key(r.fruit,r.code,r.batch,r.site,r.lot,r.cultivar,r.probe,r.gap,r.depth,!!r.cal,roleOf(r))}
  const usable=r=>r.status===0&&Number.isFinite(r.ohm)&&r.ohm>0&&Number.isFinite(r.phase);
  // Never coalesce rows just because the code or target is the same.
  function sessions(rows,active='',bench=false){
    const groups=new Map();let prior=null,legacyId='';
    for(const r of rows){
      if(!r||(r.fruit!==0&&!(bench&&r.fruit===5))||!clean(r.code)||clean(r.code)==='—'||!Number.isFinite(r.time)){prior=null;continue}
      const timed=!!r.runId,continuous=!timed&&r.mode==='Liên tục';
      let id=timed?'r:'+r.runId:continuous?'c:'+r.captureId:'s:'+r.time+':'+r.seq;
      if(continuous&&!r.captureId){
        if(!prior||context(prior)!==context(r)||prior.target!==r.target||r.time-prior.time>2200||r.time<prior.time)legacyId='old:'+r.time+':'+r.seq;
        id=legacyId;
      }
      prior=continuous&&!r.captureId?r:null;
      if(id===active)continue;
      if(!groups.has(id))groups.set(id,[]);
      groups.get(id).push(r);
    }
    const out=[];
    for(const [id,g] of groups){
      const a=g[0],end=g[g.length-1],ok=g.filter(usable),z=ok.map(r=>r.ohm),t=end.time-a.time;
      const timed=!!a.runId;
      if(!ok.length||g.some(r=>context(r)!==context(a)||r.target!==a.target))continue;
      if(timed&&(!end.completed||ok.length<30||ok.length<g.length*.8||t<13000))continue;
      out.push({id,fruit:a.fruit,nominal:a.nominal,time:a.time,end:end.time,code:clean(a.code),batch:clean(a.batch),probe:a.probe||'other',gap:clean(a.gap),depth:clean(a.depth),cal:!!a.cal,
        site:clean(a.site),lot:clean(a.lot),cultivar:clean(a.cultivar),note:clean(a.note),target:a.target,role:roleOf(a),source:a.source,mode:timed?'15 giây':a.mode,valid:ok.length,total:g.length,
        z:quantile(z),q1:quantile(z,.25),q3:quantile(z,.75),phase:quantile(ok.map(r=>r.phase)),vin:quantile(ok.map(r=>r.vin)),vout:quantile(ok.map(r=>r.vout))});
    }
    return out.sort((a,b)=>b.time-a.time);
  }
  const sampleKey=r=>key(r.batch,r.code);
  const configKey=r=>key(r.probe,Number(r.gap)||'',Number(r.depth)||'',r.cal);
  function compatible(a,b){return sampleKey(a)===sampleKey(b)&&configKey(a)===configKey(b)&&a.role===b.role&&day(a.time)===day(b.time)&&a.mode===b.mode}
  function build(fields,selected,existing=[],old=null){
    const label={lab:'Tên phòng thử nghiệm',number:'Số phiếu',labSample:'Mã mẫu trên phiếu',method:'Phương pháp',date:'Ngày phát hành',series:'Nhóm nghiên cứu'};
    const data={};
    for(const [k,v] of Object.entries(label)){
      data[k]=clean(fields[k]);requireThat(data[k]&&data[k].length<=120,'Kiểm tra mục '+v.toLowerCase()+'.');
    }
    const stamp=Date.parse(data.date+'T00:00:00Z');
    requireThat(/^\d{4}-\d{2}-\d{2}$/.test(data.date)&&Number.isFinite(stamp)&&new Date(stamp).toISOString().startsWith(data.date)&&data.date<=day(Date.now()),'Ngày phát hành phiếu chưa hợp lệ.');
    requireThat(Object.hasOwn(compounds,fields.analyte),'Chọn chất đã kiểm nghiệm.');
    requireThat(selected.length&&selected.every(s=>(s.fruit===undefined||s.fruit===0)&&compatible(selected[0],s)),'Chỉ ghép các lần đo cùng quả, nhóm, ngày, cách đo và bộ que.');
    requireThat(new Set(selected.map(s=>s.id)).size===selected.length,'Lần đo bị trùng.');
    const a=selected[0];
    requireThat(canon(fields.confirmCode)===canon(a.code),'Mã quả xác nhận chưa trùng với mã trên bàn đo.');
    requireThat(fields.same===true,'Xác nhận cùng quả và đúng phần mẫu. Không gán phiếu mẫu gộp cho một quả.');
    const chem=result(fields);
    const item={...data,...chem,analyte:Number(fields.analyte),notes:clean(fields.notes).slice(0,600),
      id:old?.id||crypto.randomUUID(),created:old?.created||Date.now(),updated:Date.now(),
      sessions:selected.map(s=>({...s})),code:a.code,batch:a.batch,lot:a.lot,cultivar:a.cultivar,role:a.role,
      z:quantile(selected.map(s=>s.z)),phase:quantile(selected.map(s=>s.phase))};
    for(const other of existing){
      if(other.id===item.id)continue;
      const sameSample=sampleKey(item)===sampleKey(other);
      const sameReport=key(item.lab,item.number,item.labSample)===key(other.lab,other.number,other.labSample);
      requireThat(!sameReport||sameSample,'Mã mẫu trên phiếu này đã được ghép với quả khác. Hãy kiểm tra lại.');
      if(sameSample)requireThat(item.role===other.role,'Một quả không thể thuộc hai nhóm khảo sát và kiểm tra.');
      if(item.analyte!==other.analyte||item.matrix!==other.matrix)continue;
      requireThat(!sameReport,'Chỉ tiêu trên phiếu này đã được nhập. Hãy sửa bản ghi cũ.');
      requireThat(!sameSample,'Quả này đã có kết quả cho cùng chất và phần mẫu. Chọn Sửa để bổ sung vị trí đo.');
    }
    return item;
  }
  // A series fixes the declared design and the laboratory measurement system.
  // Distinct acquisition lots are also required for the independent check.
  function seriesKey(r){return key(r.series,r.cultivar,r.analyte,r.matrix,r.standard,r.lab,r.method,configKey(r.sessions[0]))}
  function analyse(records,metric='z'){
    const points=[],omitted={limit:0,mode:0,config:0,control:0,overlap:0};
    const panelKey=records.length?seriesKey(records[0]):'';
    requireThat(records.every(r=>seriesKey(r)===panelKey),'Không gộp dữ liệu khác điều kiện.');
    const lots=new Set(records.filter(r=>r.role==='explore').map(r=>canon(r.lot||r.batch)));
    const ids=new Set(records.filter(r=>r.role==='explore').map(sampleKey));
    for(const r of records){
      const a=r.sessions[0];
      if(r.state!=='quant'||!Number.isFinite(r.standardValue)){omitted.limit++;continue}
      if(r.role==='control'){omitted.control++;continue}
      if(!r.sessions.every(s=>s.mode==='15 giây')){omitted.mode++;continue}
      if(!a.cal||!a.batch||!(Number(a.gap)>0)||!(Number(a.depth)>0)||a.probe==='other'){omitted.config++;continue}
      if(r.role==='check'&&(lots.has(canon(r.lot||r.batch))||ids.has(sampleKey(r)))){omitted.overlap++;continue}
      points.push({x:r.standardValue,y:metric==='phase'?r.phase:r.z/1000,role:r.role,code:r.code,id:r.id});
    }
    const fit=points.filter(p=>p.role==='explore'),check=points.filter(p=>p.role==='check');
    const basic={points,omitted,train:fit.length,test:check.length,model:null};
    if(fit.length<4||new Set(fit.map(p=>p.x)).size<3)return basic;
    const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
    const mx=mean(fit.map(p=>p.x)),my=mean(fit.map(p=>p.y));
    const ss=fit.reduce((v,p)=>v+(p.x-mx)**2,0),yy=fit.reduce((v,p)=>v+(p.y-my)**2,0);
    if(!(ss>0&&yy>0))return basic;
    const slope=fit.reduce((v,p)=>v+(p.x-mx)*(p.y-my),0)/ss, intercept=my-slope*mx;
    const sq=p=>(p.y-intercept-slope*p.x)**2;
    const r2=1-fit.reduce((v,p)=>v+sq(p),0)/yy;
    const min=Math.min(...fit.map(p=>p.x)),max=Math.max(...fit.map(p=>p.x));
    const held=check.filter(p=>p.x>=min&&p.x<=max);
    const rmse=held.length?Math.sqrt(mean(held.map(sq))):null;
    if(![slope,intercept,r2,min,max,rmse??0].every(Number.isFinite))return basic;
    return {...basic,model:{slope,intercept,r2,min,max,rmse,n:held.length}};
  }
  const api={quantile,configKey,roles,matrices,states,compounds,unitScale,canon,day,matrixUnit,result,sessions,build,compatible,seriesKey,analyse};
  if(typeof module!=='undefined')module.exports=api;else root.TaoLabResearch=api;
})(globalThis);
