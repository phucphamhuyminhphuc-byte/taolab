"use strict";
const $=id=>document.getElementById(id), set=(id,s)=>$(id).textContent=s;
const {fruits,targets,statuses}=TL, enc=new TextEncoder(),fmt=new Intl.DateTimeFormat("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
function date(t){const d=Object.fromEntries(fmt.formatToParts(new Date(t)).map(p=>[p.type,p.value]));return d.day+"/"+d.month+"/"+d.year+"  "+d.hour+":"+d.minute+":"+d.second}
const num=(v,n=2)=>v.toFixed(n).replace(".",",");
const icons={bt:"M6 6L18 18L12 23V1L18 6L6 18",clock:"M12 2a10 10 0 1 0 .01 0M12 6v6l4 2",tune:"M3 6h6m4 0h8M9 4v4h4V4zM3 17h11m4 0h3M14 15v4h4v-4z",chev:"M6 9l6 6 6-6",info:"M12 2a10 10 0 1 0 .01 0M12 11v6M12 7v.2",wave:"M2 12h5l3-9 4 18 3-9h5",dot:"M12 6a6 6 0 1 0 .01 0",down:"M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"};
document.querySelectorAll("[data-i]").forEach(i=>i.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[i.dataset.i]+'"/></svg>');
// Keep the live chart next to the full-height selector on wide screens.
document.querySelector(".grid").append(document.querySelector(".chart"));
let fruit=0,target=0,link=null,frame=null,points=[],last=0,recording=false,noticeTimer=0,pending=false,selectedAt=0,busy=false,serialMsg="";
let run=null, reportSession=null, captureId="", scanning=false;
let records=[],page=0,storageOK=true;
const key="TaoLab-log-1",perPage=30,capacity=15000;
try{const r=JSON.parse(localStorage.getItem(key)||"[]");if(!Array.isArray(r))throw Error();records=r;}catch{storageOK=false;}
function toast(msg){clearTimeout(noticeTimer);set("toast",msg);$("toast").hidden=false;noticeTimer=setTimeout(()=>$("toast").hidden=true,3600)}
function error(msg=""){set("error",msg);$("error").hidden=!msg}
function dialog(html){$("content").innerHTML=html;$("modal").showModal()}
function route(){
 const name=["do","nhat-ky","kiem-nghiem","du-lieu","lo-mau","pho"].includes(location.hash.slice(1))?location.hash.slice(1):"do";
 for(const s of document.querySelectorAll("main>section"))s.hidden=s.id!==name;
 for(const a of document.querySelectorAll("nav a"))a.classList.toggle("active",a.hash==="#"+name);
 if(name==="pho")window.scanUI?.render();
 if(name==="nhat-ky")historyTable();
 if(name==="kiem-nghiem")window.TaoLabUI?.open();
 if(name==="lo-mau")window.studio?.open();
 if(!document.getElementById("modal").open)window.scrollTo(0,0);
 document.querySelectorAll('nav a').forEach(a=>{if(a.classList.contains('active'))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
 requestAnimationFrame(redraw);
}
window.addEventListener("hashchange",route);
function choice(){
 $("goLab").hidden=fruit!==0;document.body.dataset.fruit=fruit;
 $("appleTools").hidden=$("compare").hidden=fruit!==0;
 document.querySelector(".study-field").hidden=fruit!==0;$("fruit").value=fruit;$("analytes").hidden=fruit===5;$("bench").hidden=fruit!==5;
 set("sample",fruits[fruit]+(fruit===5?"":"  /  "+targets[target]));
 for(const b of $("options").children)b.setAttribute("aria-pressed",String(+b.value===target));
 $("limit").closest(".notice").classList.toggle("neutral",target===0);
 set("limit",target===0?(fruit===5?"Dùng điện trở đã đo bằng đồng hồ để kiểm tra mạch. Hiệu chỉnh một điểm chỉ áp dụng cho phần đo điện.":"Đo cả mô quả và tiếp xúc điện cực. Giữ nguyên độ sâu, khoảng cách và nhiệt độ. Số kΩ không cho biết dư lượng thuốc."):"Hai que đo trở kháng. Không thể xác định riêng "+targets[target]+" hoặc đánh giá an toàn thực phẩm từ số kΩ.");
}
function clearSample(){if(link)link.parts=null;scopeData=null;frame=null;points=[];last=0;refresh();redraw()}
function select(f,t){
 if(recording||scanning)return;
 if(f!==fruit){window.studio?.unlink();$("code").value="";$("site").value="";$("note").value="";$("batch").value="";$("studyRole").value="explore"}
 fruit=f;target=f===5?0:t;choice();clearReport();pending=!!link;selectedAt=Date.now();clearSample();
 if(link)send("S"+fruit+","+target);
}
fruits.forEach((s,i)=>$("fruit").add(new Option(s,i)));
$("fruit").onchange=()=>select(+$("fruit").value,target);
for(const i of [0,1,2,3,4]){
 const b=document.createElement("button");b.value=i;b.className="choice";b.textContent=targets[i];
 const small=document.createElement("small");small.textContent=i===0?"Đo trực tiếp":i===2?"HCHO":"Thuốc trừ sâu";b.append(small);
 b.onclick=()=>select(fruit,i);$("options").append(b);
}
for(const id of ["code","gap","depth","note","batch"])$(id).onchange=()=>{clearReport();clearSample()};
$("nominal").oninput=()=>{window.studio?.resetResult();refresh()};
$("guide").onclick=()=>dialog('<h2>Đặt que và kiểm tra</h2><ol><li>Kiểm tra nguồn và dây khi tắt điện. Không nối 9 V hay chân 6 của 741 trực tiếp vào ESP32.</li><li>Chọn Điện trở chuẩn và thử 1 kΩ, 10 kΩ ở đầu que. Nếu số đo lệch nhiều, kiểm tra nguồn 741 và mức áp GPIO34.</li><li>Que THT lộ 6–8 mm có thể đánh dấu sâu 5 mm. 1 bước tâm là 2,54 mm chỉ khi hai que gắn ở hai lỗ liền kề. Nếu thử que đồng hồ, tháo cả hai dây khỏi đồng hồ, nối riêng vào E1 và E2. Mỗi lần đổi que, kiểm tra lại tải 1 kΩ và 10 kΩ. Không gộp hai bộ dữ liệu. Cố định hai kim song song, không để chạm nhau. Không ăn quả đã dùng thí nghiệm.</li><li>Chọn Táo, nhập mã, chọn nhóm so sánh và ghi 15 giây tại mỗi vị trí. Giữ cùng mã cho các vị trí trên một quả, ghi vị trí trong phần ghi chú. Đổi mã cho quả mới. Tải CSV từ Nhật ký.</li></ol><a href="nghien-cuu.html" target="_blank" rel="noopener">Đọc nguyên lý đo và giới hạn ↗</a>');
function isFresh(){return !scanning&&link&&frame&&Date.now()-last<2200&&!pending}
function refresh(){
 const locked=recording||scanning;
 $("timed").disabled=!isFresh()||!!frame?.status||recording||!storageOK||fruit!==0;
 for(const id of ["gap","depth","note","probeType","batch","studyRole","site","unlink","nextSite"])$(id).disabled=locked;
 for(const b of document.querySelectorAll("[data-gap]"))b.disabled=locked;
 const f=isFresh()?frame:null,valid=f&&f.status===0;
 const tip=recording?"Giữ yên hai que trong khi ghi.":!link?"Kết nối thiết bị để bắt đầu.":!valid?"Chờ tín hiệu hợp lệ từ mạch.":!$("code").value.trim()?"Nhập mã hoặc chọn quả ở Lô táo.":!$("gap").value||!$("depth").value?"Kiểm tra khoảng cách và độ sâu.":"Chờ số ổn định rồi bấm ghi.";
 if($("timedHint").textContent!==tip)set("timedHint",tip);
 set("z",valid?num(f.ohm/1000, f.ohm<2000?3:2):"—");
 set("vin",f?num(f.vin/1000,3)+" V":"—");
 set("vout",f?num(f.vout/1000,3)+" V":"—");
 set("phase",valid?num(f.phase,1)+"°":"—");
 set("quality",!link?"Kết nối ESP32 để nhận số đo":pending?(Date.now()-selectedAt>4200?"Mạch chưa xác nhận. Hãy kết nối lại.":"Đang đồng bộ với mạch…"):f?statuses[f.status]:"Chưa nhận dữ liệu mới");
 set("state",link?(f?link.type+" · Trực tiếp":link.type+" · Đang chờ"):busy?"Đang kết nối":"Chưa kết nối");
 $("state").classList.toggle("on",!!f);
 $("connect").disabled=busy;
 $("connect").querySelector("span").textContent=link?"Ngắt kết nối":"Kết nối thiết bị";
 const ds=f?(f.oled?"OLED":"Không thấy OLED")+" · "+(f.epoch?date(f.epoch*1000):"Chưa có giờ")+" · "+(f.cal?"Đã hiệu chỉnh":"Chưa hiệu chỉnh"):"OLED chưa đồng bộ";
 set("board",ds);
 const ref=+$("nominal").value;
 set("deviation",valid&&ref>=100&&ref<=120000?"Sai lệch so với tải nhập "+num((f.ohm/ref-1)*100)+"%":"Kẹp tải đã biết vào hai que.");
 $("save").disabled=!valid||recording||!storageOK;
 $("record").disabled=(!valid&&!recording)||!storageOK;
 $("calibrate").disabled=!(valid&&link.type==="USB"&&fruit===5&&Number.isInteger(ref)&&ref>=900&&ref<=1100&&!recording);
 $("resetCal").disabled=!(link?.type==="USB"&&f?.cal&&!recording);
 $("fruit").disabled=$("code").disabled=$("nominal").disabled=locked;window.studio?.sync();
 for(const b of $("options").children)b.disabled=locked;
 if(scanning){set("quality","Đang quét đa tần…");set("state","Quét phổ");set("board","Chờ quét xong để đo 1 kHz");}
 window.scanUI?.sync();
}
function receive(f,owner){
 if(!f||owner!==link||scanning)return;
 if(!owner.ready){
   owner.ready=true;
   send("T"+Math.floor(Date.now()/1000));send("S"+fruit+","+target);
   return;
 }
 if(f.fruit!==fruit||f.target!==target){
   if(!pending){stop("Mạch đổi danh mục, đã dừng ghi.");pending=true;selectedAt=Date.now();clearSample();send("S"+fruit+","+target)}
   return;
 }
 if(frame&&f.seq===frame.seq&&Date.now()-last<1200)return;
 const now=Date.now();
 if(last&&now-last>2200)stop("Mất luồng dữ liệu, đã dừng ghi.");
 const changed=frame?.cal!==f.cal;pending=false;frame=f;last=now;if(changed&&fruit===0)lookupBaseline($("code").value.trim());
 if(!f.epoch&&now-owner.syncAt>3000){owner.syncAt=now;send("T"+Math.floor(now/1000))}
 points.push({t:now,z:f.ohm});while(points.length&&now-points[0].t>180000)points.shift();
 if(run&&now>=run.end)finishRun(true);if(recording)saveSample(true);refresh();drawLive();
}
function send(cmd){
 const current=link;
 if(!current)return;
 current.queue=current.queue.then(async()=>{if(link===current)await current.write(cmd)}).catch(e=>lost(current,"Gửi lệnh thất bại. "+e.message));
 return current.queue;
}
function lost(owner,reason){
 if(link!==owner)return;
 link=null;window.scanUI?.lost();pending=false;stop();clearSample();error(reason);if(reason&&owner.close)owner.close().catch(()=>{});
}
async function disconnect(){
 const owner=link;if(!owner)return;
 busy=true;lost(owner,"");
 try{await owner.queue;await owner.close()}catch{}finally{busy=false;refresh()}
}
async function bluetooth(){
 const dev=await navigator.bluetooth.requestDevice({filters:[{services:[TL.service]},{namePrefix:"TaoLab-"}],optionalServices:[TL.service]});
 const owner={type:"BLE",queue:Promise.resolve(),syncAt:Date.now()};
 const onDrop=()=>lost(owner,"Đã ngắt Bluetooth. Chọn Kết nối thiết bị để nối lại.");
 dev.addEventListener("gattserverdisconnected",onDrop,{once:true});
 try{
   const g=await dev.gatt.connect(),s=await g.getPrimaryService(TL.service);
   const rx=await s.getCharacteristic(TL.data),tx=await s.getCharacteristic(TL.control);
   owner.write=async cmd=>tx.writeValueWithResponse(enc.encode(cmd));
   const onValue=e=>{const d=e.target.value;if(d?.byteLength===20&&d.getUint8(0)===163)window.scanUI?.point(TaoSpectrum.decode(d),owner);else receive(TL.decode(d),owner)};
   owner.close=async()=>{rx.removeEventListener("characteristicvaluechanged",onValue);dev.removeEventListener("gattserverdisconnected",onDrop);dev.gatt.disconnect()};
   link=owner;pending=true;selectedAt=Date.now();rx.addEventListener("characteristicvaluechanged",onValue);
   await rx.startNotifications();
   try{
    const sc=await s.getCharacteristic(TL.service.replace("0001","0004"));
    sc.addEventListener("characteristicvaluechanged",e=>scopeReceive(e.target.value,owner));
    await sc.startNotifications();
   }catch{toast("Không nhận được dạng sóng. Kênh đo chính vẫn hoạt động.")}
   receive(TL.decode(await rx.readValue()),owner);
 }catch(e){dev.removeEventListener("gattserverdisconnected",onDrop);if(link===owner)link=null;dev.gatt.disconnect();throw e}
}
async function serial(){
 const port=await navigator.serial.requestPort({filters:[{usbVendorId:0x10c4,usbProductId:0xea60},{usbVendorId:0x1a86},{usbVendorId:0x0403}]});
 await port.open({baudRate:115200});
 const reader=port.readable.getReader(),writer=port.writable.getWriter();
 const owner={type:"USB",queue:Promise.resolve(),syncAt:Date.now(),write:cmd=>writer.write(enc.encode(cmd+"\n"))};
 link=owner;pending=true;selectedAt=Date.now();
 const task=(async()=>{
   let rest="";const decoder=new TextDecoder();
   try{
    while(owner===link){
     const {value,done}=await reader.read();if(done)break;
     const lines=(rest+decoder.decode(value,{stream:true})).split("\n");rest=lines.pop().slice(-400);
     for(const s of lines){
       if(s.startsWith("#CAL")){serialMsg=s;toast(s.includes(" OK ")?"Đã hiệu chỉnh bằng tải chuẩn.":"Hiệu chỉnh bị từ chối. Kiểm tra tải và tín hiệu.")}
       if(/^SCP [0-9A-F]{40}/.test(s))scopeReceive(new DataView(Uint8Array.from(s.slice(4,44).match(/../g),n=>parseInt(n,16)).buffer),owner);
       else if(s.startsWith("SWP "))window.scanUI?.point(TaoSpectrum.parse(s),owner);
       else receive(TL.parseLine(s),owner);
     }
    }
   }catch{}finally{
     reader.releaseLock();writer.releaseLock();
     lost(owner,"Đã ngắt cáp USB.");try{await port.close()}catch{}
   }
 })();
 owner.close=async()=>{await reader.cancel().catch(()=>{});await task};
}
$("connect").onclick=()=>{
 if(link){disconnect();return}
 dialog('<h2>Kết nối thiết bị</h2><p>Bật Bluetooth và cấp nguồn cho mạch. Chỉ kết nối một trình duyệt. Giờ trên máy sẽ được gửi sang OLED.</p><button class="primary" id="bt">Bluetooth · TaoLab-ESP32</button><button class="outline" id="usb">Cáp USB · ESP32</button><p id="help"></p>');
 const bt=!!navigator.bluetooth,usb=!!navigator.serial;
 $("bt").disabled=!bt;$("usb").disabled=!usb;
 set("help",!isSecureContext?"Cần mở trên localhost hoặc HTTPS.":!bt?"Trình duyệt này thiếu Web Bluetooth. Dùng Chrome hoặc Edge trên máy tính, hoặc Chrome Android.":"Chọn TaoLab-ESP32 trong hộp thoại. Khi dùng USB, đóng Serial Monitor trước.");
 for(const [id,fn] of [["bt",bluetooth],["usb",serial]])$(id).onclick=async()=>{
  $("modal").close();error();busy=true;refresh();
  try{await fn()}catch(e){if(e.name!=="NotFoundError")error("Không kết nối được. Kiểm tra Bluetooth, quyền trình duyệt hoặc cổng USB. "+e.message)}
  finally{busy=false;refresh()}
 };
};
$("calibrate").onclick=()=>{
 const ref=+$("nominal").value;
 dialog('<h2>Hiệu chỉnh một điểm</h2><p>Chỉ tiếp tục nếu đã kẹp điện trở chuẩn '+ref+' Ω đo bằng đồng hồ vào hai que, nguồn 741 ổn định. Hệ số cũ sẽ được thay thế. Không dùng táo để hiệu chỉnh.</p><button id="apply" class="primary">Lưu hệ số vào ESP32</button>');
 $("apply").onclick=()=>{$("modal").close();if(link?.type==="USB"&&fruit===5&&isFresh()){serialMsg="";send("CAL,"+ref);clearSample();setTimeout(()=>{if(!serialMsg)toast("Chưa có xác nhận hiệu chỉnh từ mạch.")},2600)}};
};
$("resetCal").onclick=()=>{if(confirm("Xóa hiệu chỉnh điện đã lưu trong ESP32?")){send("CLEARCAL");clearSample()}};
function persist(){
 try{localStorage.setItem(key,JSON.stringify(records));return true}
 catch{stop();error("Không ghi thêm được. Hãy xuất CSV rồi dọn bộ nhớ nhật ký.");return false}
}
function saveSample(automatic){
 if(!isFresh()||(!automatic&&frame.status))return;
 if(fruit===5&&(!$("nominal").value||!$("nominal").checkValidity())){stop();toast("Kiểm tra giá trị điện trở danh định.");return}
 if(records.length>=capacity){stop();error("Đã đủ 15.000 dòng. Hãy xuất CSV và xóa nhật ký trước khi ghi tiếp.");return}
 const sample={...frame,...(fruit===0?window.studio?.metadata():{}),site:fruit===0?$("site").value:"",studyRole:fruit===0?$("studyRole").value:"",captureId:automatic&&!run?captureId:"",source:link.type,time:last,nominal:fruit===5?+$("nominal").value:undefined,code:$("code").value.trim()||(fruit===5?"R-"+$("nominal").value+"Ω":"—"),runId:run?.id||"",batch:fruit===0?$("batch").value.trim():"",probe:fruit===0?$("probeType").value:"",gap:fruit===0?$("gap").value:"",depth:fruit===0?$("depth").value:"",note:fruit===0?$("note").value.trim():"",mode:run?"15 giây":automatic?"Liên tục":"Đơn"};
 records.push(sample);
 if(!persist()){records.pop();return}
 if(!automatic){toast("Đã lưu mẫu vào nhật ký.");window.TaoLabUI?.changed();window.studio?.changed();if(fruit===5)window.studio?.benchSaved(sample)}
 if(!$("nhat-ky").hidden)historyTable();
}
function stop(msg){
 if(run){finishRun(false)}
 if(!recording)return;recording=false;captureId="";window.TaoLabUI?.changed();window.studio?.changed();$("record").classList.remove("recording");set("record","Ghi liên tục");refresh();if(msg)toast(msg);
}
$("record").onclick=()=>{if(recording)return stop("Đã dừng ghi.");if(isFresh()&&!frame.status){captureId=String(Date.now());recording=true;set("record","Dừng ghi");$("record").classList.add("recording");refresh();saveSample(true);toast("Đang ghi vào nhật ký.")}};
$("save").onclick=()=>saveSample(false);
function historyTable(){
 renderRuns();
 const total=Math.max(1,Math.ceil(records.length/perPage));page=Math.max(0,Math.min(page,total-1));
 set("count",records.length.toLocaleString("vi-VN")+" bản ghi"+(recording?" · Đang ghi":""));$("rows").replaceChildren();
 for(const r of records.slice(Math.max(0,records.length-(page+1)*perPage),records.length-page*perPage).reverse()){
  const tr=$("rows").insertRow();
  for(const val of [date(r.time),r.code,fruits[r.fruit],targets[r.target],r.ohm===null?"—":num(r.ohm/1000,3),r.phase===null?"—":num(r.phase),r.vin+" / "+r.vout,statuses[r.status]])tr.insertCell().textContent=val;
 }
 set("page",(page+1)+" / "+total);$("prev").disabled=page===0;$("next").disabled=page>=total-1;
 $("csv").disabled=!records.length;$("clear").disabled=!records.length||recording;
}
$("prev").onclick=()=>{page--;historyTable()};$("next").onclick=()=>{page++;historyTable()};
$("clear").onclick=()=>{if(!recording&&confirm("Xóa các lần đo trên trình duyệt này? Phiếu và số đo máy hiện sóng đã ghép vẫn giữ bản tóm tắt riêng. Hãy xuất CSV nếu cần giữ dữ liệu thô.")){localStorage.removeItem(key);records=[];clearReport();historyTable();window.TaoLabUI?.changed();window.studio?.changed();error()}};
function field(v){let s=String(v??"");if(typeof v==="string"&&/^\s*[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}
$("csv").onclick=()=>{
 const data=[["gio_nhan_VN","utc_iso","unix_esp32_s","ma_mau","thuc_pham","muc_tieu_chua_xac_dinh","ket_luan_hoa_hoc","nguon","kieu_luu","f_dat_Hz","Vin_mVpp","Vout_mVpp","Z_ohm","pha_do","du_RMS_pct","trang_thai","hieu_chinh","seq","phien_15s","cach_kim_mm","do_sau_mm","giong_vi_tri","loai_que","nhom_so_sanh","vai_tro","phien_lien_tuc","vi_tri","dot","giong","dien_tro_danh_dinh_ohm"]];
 for(const r of records)data.push([date(r.time),new Date(r.time).toISOString(),r.epoch||"",r.code,fruits[r.fruit],targets[r.target],"Không định lượng",r.source,r.mode,1000,r.vin,r.vout,r.ohm,r.phase,r.residual,statuses[r.status],Number(r.cal),r.seq,r.runId,r.gap,r.depth,r.note,r.probe,r.batch,r.studyRole,r.captureId,r.site,r.lot,r.cultivar,r.nominal]);
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff",data.map(x=>x.map(field).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
 a.download="TaoLab-"+new Date().toISOString().replace(/[:.]/g,"-")+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
