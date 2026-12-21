"use strict";
const probeNames={dmm:"Que đồng hồ",tht:"Jumper THT 0,64 mm",roy:"Inox 0,28 mm",other:"Que khác"};
function probeSetup(){
 const type=$("probeType").value,isTht=type==="tht";
 $("pitchTools").hidden=!isTht;
 $("gap").value=type==="roy"?"3":"";
 $("depth").value=isTht?"5":type==="roy"?"15":"";
 $("gap").min=isTht?"0.65":type==="roy"?"0.29":"0.1";
 $("depth").max=isTht?"8":"100";
 set("probeHint",isTht?"Gợi ý sâu 5 mm. Đo phần kim trần thực tế trước khi cắm. Mỗi bước cữ là 2,54 mm.":"Nhập khoảng cách và độ sâu thực đo. Giữ hai que song song, không chạm nhau.");
 if(type==="dmm")set("probeHint","Chỉ thử riêng. Rút cả hai dây khỏi đồng hồ. Ghi chiều sâu thật và kiểu đầu nhọn. Chỉ ghép dữ liệu của cùng cặp que.");
 if(isTht){
  try{const cfg=JSON.parse(localStorage.getItem("TaoLab-THT-v1")||"null");if(cfg){$("gap").value=cfg.gap;$("depth").value=cfg.depth;if(!$("batch").readOnly&&!$("batch").value)$("batch").value=cfg.batch||"";}}catch{}
 }
 clearReport();clearSample();
}
function lookupBaseline(skip){
 const type=$("probeType").value,gap=+$("gap").value,depth=+$("depth").value;
 for(const b of document.querySelectorAll("[data-gap]"))b.setAttribute("aria-pressed",String(+b.dataset.gap===gap));
 if(type==="roy"&&gap===3&&depth===15){
  set("baseLabel","Roy 2020 · mô hình Cole tại 15 vị trí");set("baseValue","8,49–10,96 kΩ");
  set("baseText","Kim inox Ø 0,28 mm, khoảng cách 3 mm, sâu 15 mm. Bài báo dùng 1 Vpp. Mạch dùng khoảng 0,39 Vpp. Chỉ đối chiếu tham khảo.");return {min:8.492495,max:10.956372,what:"khoảng mô hình Roy"};
 }
 set("baseLabel",probeNames[type]+" · dữ liệu cá nhân");
 if(!gap||!depth||type==="other"){
  set("baseValue","Chưa có mốc phù hợp");
  set("baseText",type==="other"?"Que chưa xác định, chỉ hiển thị thống kê từng phiên.":"Nhập khoảng cách và độ sâu thực để nhóm các quả đã đo cùng cấu hình. Bộ kim này khác nghiên cứu Roy.");
  return null;
 }
 const grouped=new Map(),batch=$("batch").value.trim().toLocaleLowerCase("vi");
 if(!batch){set("baseValue","Chưa chọn nhóm");set("baseText","Vẫn ghi được số đo riêng. Đặt tên nhóm nếu muốn so với những quả đã đo cùng điều kiện.");return null}
 for(const r of allRuns()){
   const a=r.first;
   if(!r.ready||(a.batch||"").trim().toLocaleLowerCase("vi")!==batch||a.cal!==frame?.cal||a.probe!==type||+a.gap!==gap||+a.depth!==depth||a.code?.trim().toUpperCase()===skip.trim().toUpperCase()||!a.code||a.code==="—")continue;
   const code=a.code.trim().toUpperCase();if(!grouped.has(code))grouped.set(code,[]);
   grouped.get(code).push(r.mid);
 }
 const vals=[...grouped.values()].map(a=>quantile(a,.5));
 if(vals.length<3){
   set("baseValue",vals.length+" / 3 quả đối chiếu");
   set("baseText","Cần ít nhất 3 mã quả khác cùng loại que, khoảng cách và độ sâu. Đo 15 giây mỗi vị trí. Không áp dải của kim Roy cho que này.");return null;
 }
 const low=quantile(vals,.25),mid=quantile(vals,.5),high=quantile(vals,.75);
 set("baseValue",num(mid,3)+" kΩ");
 set("baseText","Trung vị của "+vals.length+" mã quả khác cùng cấu hình. Q1–Q3 là "+num(low,3)+"–"+num(high,3)+" kΩ. Mỗi mã quả trong nhóm tính một lần. Không có xét nghiệm đối chứng.");
 return {min:low,max:high,what:"khoảng Q1–Q3 cá nhân"};
}
function clearReport(){
 window.studio?.resetResult();
 lookupBaseline($("code").value.trim());
 reportSession=null;
 set("runName","Phiên đo 15 giây");
 set("runValue","Chưa ghi");
 set("runText","Giữ hai kim cố định. Khi tín hiệu ổn định, ghi 15 giây để xem trung vị và độ dao động.");
}
function quantile(a,p){
 if(!a.length)return null;
 const ordered=a.slice().sort((x,y)=>x-y),i=(ordered.length-1)*p,f=i-Math.floor(i);
 return ordered[Math.floor(i)]*(1-f)+ordered[Math.ceil(i)]*f;
}
function stats(group){
 const first=group[0],lastRow=group[group.length-1],valid=group.filter(r=>r.ohm!==null&&r.status===0);
 const vals=valid.map(r=>r.ohm/1000);
 const ready=lastRow.completed===true&&valid.length>=30&&valid.length>=group.length*.8&&lastRow.time-first.time>=13000;
 return {first,valid:vals.length,all:group.length,ready,lo:quantile(vals,.25),mid:quantile(vals,.5),hi:quantile(vals,.75),phase:quantile(valid.map(r=>r.phase),.5)};
}
function finishRun(complete){
 if(!run)return;
 const id=run.id;run=null;
 recording=false;
 set("timed","Ghi 15 giây");$("timed").classList.remove("recording");
 set("record","Ghi liên tục");$("record").classList.remove("recording");
 const group=records.filter(r=>r.runId===id);
 if(group.length){
   group[group.length-1].completed=complete;
   if(!persist())group[group.length-1].completed=false;
   reportSession=stats(group);
   const r=reportSession;
   set("runName",r.first.code+" · "+r.valid+"/"+r.all+" lần đọc hợp lệ");
   if(r.ready){
     set("runValue",num(r.mid,3)+" kΩ");
     const base=lookupBaseline(r.first.code);
     let sentence="Chưa có mốc so sánh cho bộ que này.";
     if(!base){
       const here=allRuns().filter(v=>v.ready&&v.first.runId!==r.first.runId&&v.first.code.trim().toUpperCase()===r.first.code.trim().toUpperCase()&&v.first.batch===r.first.batch&&v.first.probe===r.first.probe&&v.first.cal===r.first.cal&&+v.first.gap===+r.first.gap&&+v.first.depth===+r.first.depth);
       if(here.length&&r.first.probe==="tht"){
        const delta=100*(r.mid/here[0].mid-1);
        sentence="So với lần trước của cùng quả, trung vị thay đổi "+(delta>0?"+":"")+num(delta,1)+"%.";
       }else if(r.first.probe==="tht")sentence="Đã ghi vị trí đầu. Đổi ghi chú vị trí, giữ mã quả rồi đo tiếp.";
     }
     if(base)sentence="Trung vị "+(r.mid<base.min?"thấp hơn":r.mid>base.max?"cao hơn":"nằm trong")+" "+base.what+".";
     set("runText",sentence+" Q1–Q3 là "+num(r.lo,3)+"–"+num(r.hi,3)+" kΩ. Pha trung vị "+num(r.phase,1)+"°.");
     toast("Đã ghi 15 giây. Xem đối chiếu hoặc nhật ký.");
   }else{
     set("runValue",complete?"Thiếu số đo hợp lệ":"Phiên chưa hoàn tất");
     set("runText","Đã giữ các dòng đo trong nhật ký. Kiểm tra tiếp xúc, chờ tín hiệu ổn định rồi ghi lại đủ 15 giây.");
     toast("Chưa đủ dữ liệu để đối chiếu.");
   }
 }
 if(!$("nhat-ky").hidden)historyTable();
 window.TaoLabUI?.changed();window.studio?.finished(id,complete);
 refresh();
}
$("timed").onclick=()=>{
 if(!isFresh()||frame.status||recording||fruit!==0)return;
 for(const id of ["gap","depth"])if(!$(id).reportValidity())return;
 if(records.length>capacity-65){error("Nhật ký sắp đầy. Hãy xuất CSV trước khi dọn bộ nhớ.");return}
 if(!$("code").value.trim()||$("code").value.trim()==="—"){
   $("code").focus();toast("Nhập mã quả, ví dụ TAO-01. Giữ mã khi đổi vị trí trên cùng quả.");return;
 }
 if($("probeType").value==="tht"&&(!$("gap").value||!$("depth").value)){
   toast("Chọn số bước hoặc nhập khoảng cách tâm và độ sâu thực tế.");$("gap").focus();return;
 }
 if(!window.studio?.canStart())return;
 window.studio.resetResult();
 if($("probeType").value==="tht"){
  try{localStorage.setItem("TaoLab-THT-v1",JSON.stringify({gap:$("gap").value,depth:$("depth").value,batch:$("batch").readOnly?"":$("batch").value.trim()}))}catch{}
 }
 run={id:String(Date.now()),end:Date.now()+15000};recording=true;
 set("timed","Đang ghi · 15 giây");$("timed").classList.add("recording");
 set("runName",$("code").value);set("runValue","Đang ghi…");set("runText","Giữ nguyên hai que và mở trang đến khi hết 15 giây.");
 $("record").classList.add("recording");set("record","Dừng sớm");refresh();
};
setInterval(()=>{
 if(!run)return;
 const n=Math.ceil((run.end-Date.now())/1000);
 if(n<=0){finishRun(!!isFresh());return}
 set("timed","Đang ghi · "+n+" giây");
},200);
function allRuns(){
 const groups=new Map();
 for(const row of records)if(row.runId){if(!groups.has(row.runId))groups.set(row.runId,[]);groups.get(row.runId).push(row)}
 return [...groups.values()].reverse().map(stats);
}
function renderRuns(){
 const runs=allRuns();$("runs").replaceChildren();$("summaryCsv").disabled=!runs.length;
 for(const r of runs.slice(0,25)){
   const a=r.first,tr=$("runs").insertRow();
   for(const val of [date(a.time),a.code,(a.site?"Vị trí "+a.site+" · ":"")+(a.note||"—"),probeNames[a.probe]||"—",(a.gap||"?")+" / "+(a.depth||"?"),r.valid+" / "+r.all,r.ready?num(r.mid,3):run?.id===a.runId?"Đang ghi":"Chưa đủ",r.ready?num(r.lo,3)+"–"+num(r.hi,3):"—",r.ready?num(r.phase,1):"—"])tr.insertCell().textContent=val;
 }
 if(!runs.length){const c=$("runs").insertRow().insertCell();c.colSpan=9;c.textContent="Chưa có phiên 15 giây."}
}
$("summaryCsv").onclick=()=>{
 const lines=[["phien","gio_VN","ma","ghi_chu","nhom","da_hieu_chinh","que","cach_mm","sau_mm","nhan_nghien_cuu","hop_le","tong","du_du_lieu","Q1_kohm","trung_vi_kohm","Q3_kohm","pha_trung_vi_do","hoa_hoc","vai_tro","vi_tri"]];
 for(const r of allRuns()){
   const a=r.first;lines.push([a.runId,date(a.time),a.code,a.note,a.batch,Number(a.cal),probeNames[a.probe],a.gap,a.depth,targets[a.target],r.valid,r.all,Number(r.ready),...([r.lo,r.mid,r.hi,r.phase].map(v=>r.ready?Number(v.toFixed(5)):"")),"Không định lượng",a.studyRole,a.site]);
 }
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff",lines.map(r=>r.map(field).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));a.download="TaoLab-15s-"+Date.now()+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};

$("probeType").onchange=probeSetup;
for(const b of document.querySelectorAll("[data-gap]"))b.onclick=()=>{$("gap").value=b.dataset.gap;clearReport();clearSample()};
$("gap").oninput=$("depth").oninput=$("batch").oninput=()=>clearReport();
