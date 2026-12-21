"use strict";
function axes(id,xTicks,yTicks){
 const c=$(id),w=c.clientWidth,h=c.clientHeight;if(!w||!h)return;
 const ratio=Math.min(3,devicePixelRatio||1);c.width=w*ratio;c.height=h*ratio;
 const ctx=c.getContext("2d");ctx.scale(ratio,ratio);
 const left=54,top=11,bottom=h-26,right=w-20;
 const x=p=>left+p*(right-left),y=p=>bottom-p*(bottom-top);
 ctx.font="11px Manrope, sans-serif";ctx.fillStyle="#547269";ctx.strokeStyle="#e2eae4";
 ctx.textAlign="right";ctx.textBaseline="middle";
 for(const [p,label] of yTicks){ctx.fillText(label,left-9,y(p));ctx.beginPath();ctx.moveTo(left,y(p));ctx.lineTo(right,y(p));ctx.stroke()}
 ctx.textAlign="center";ctx.textBaseline="bottom";
 for(const [p,label] of xTicks){ctx.fillText(label,x(p),h-1);ctx.beginPath();ctx.moveTo(x(p),top);ctx.lineTo(x(p),bottom);ctx.stroke()}
 return {ctx,x,y};
}
function drawLive(){
 if($("do").hidden)return;
 const n=+$("window").value,now=Date.now(),start=now-n*1000;
 const section=points.filter(p=>p.t>=start),valid=section.filter(p=>p.z!==null),v=valid.map(p=>p.z/1000);
 const a=v.length?Math.min(...v):0,b=v.length?Math.max(...v):10;
 const pad=Math.max(.01,b*.012,(b-a)*.15),low=Math.max(0,a-pad),high=v.length?b+pad:10,span=high-low;
 const plot=axes("live",[0,.25,.5,.75,1].map(x=>[x,x===1?"Nay":num((x-1)*n,n===30&&x%0.5?1:0)+" s"]),[0,.25,.5,.75,1].map(t=>[t,num(low+t*span,span<.1?3:span<1?2:1)]));
 $("empty").hidden=!!v.length;if(!plot||!v.length)return;
 const {ctx,x,y}=plot;ctx.strokeStyle="#168368";ctx.lineWidth=2.5;ctx.lineJoin="round";ctx.beginPath();
 let prev=0,xx,yy;
 for(const p of section){
  if(p.z===null){prev=0;continue}
  xx=x((p.t-start)/(n*1000));yy=y((p.z/1000-low)/span);
  if(p.t-prev<1150)ctx.lineTo(xx,yy);else ctx.moveTo(xx,yy);
  prev=p.t;
 }
 ctx.stroke();ctx.fillStyle="#078069";ctx.beginPath();ctx.arc(xx,yy,3.5,0,Math.PI*2);ctx.fill();
}
function drawRefs(){
 if($("du-lieu").hidden)return;
 const roy=$("source").value==="roy",r=window.reference;
 const lo=roy?0:2,low=roy?2.5:3,hi=roy?4.5:6.5;
 const px=l=>(l-lo)/(6-lo),py=z=>(Math.log10(z)-low)/(hi-low);
 const yTicks=(roy?[.5,1,2,5,10,20]:[1,3,10,30,100,300,1000,2000]).map(z=>[py(1000*z),z.toLocaleString("vi-VN")]);
 const plot=axes("bode",["1","10","100","1k","10k","100k","1M"].map((l,i)=>[px(i),l]).slice(lo),yTicks);
 if(!plot)return;
 const {ctx,x,y}=plot;
 ctx.strokeStyle="#637975";ctx.setLineDash([3,4]);ctx.beginPath();ctx.moveTo(x(px(3)),y(0));ctx.lineTo(x(px(3)),y(1));ctx.stroke();ctx.setLineDash([]);
 const curves=roy?r.roy.map(a=>a.map(p=>p[0])):r.days.map((_,i)=>r.kluza.map(row=>row[i]));
 curves.forEach((curve,k)=>{
  ctx.strokeStyle=roy?(k<10?"#087b5cb0":"#d57924bb"):"#265994ac";ctx.lineWidth=1.5;ctx.beginPath();
  curve.forEach((z,i)=>{const xx=x(px(roy?i/20:i+2)),yy=y(py(z));if(i)ctx.lineTo(xx,yy);else ctx.moveTo(xx,yy)});
  ctx.stroke();
  curve.forEach((z,i)=>{if(roy&&i!==60)return;ctx.fillStyle=ctx.strokeStyle;ctx.beginPath();ctx.arc(x(px(roy?i/20:i+2)),y(py(z)),2.7,0,2*Math.PI);ctx.fill()});
 });
 set("summary",roy?"Roy và cộng sự · 15 đường tính từ mô hình Cole, ba quả táo. Tại 1 kHz, |Z| ước tính 8,49–10,96 kΩ. Từng đường biểu diễn một vị trí cắm kim. Đây là mô hình tái dựng, không phải dữ liệu đo thô.":"Kluza và cộng sự · 9 ngày đo, mỗi đường nối 5 điểm của một ngày. Điện cực ECG dán ngoài vỏ cho |Z| 228,58–307,51 kΩ tại 1 kHz. Cách đặt này khác que cắm.");
 set("legend","Trục dọc |Z| (kΩ) · Trục ngang f (Hz) · Hai trục log"+(roy?" · Xanh lá – Granny Smith · Cam – Red Washington":""));
 $("download").href=roy?"roy-cole.csv":"kluza-table1.csv";
}
let scopeData=null;
function scopeReceive(view,owner){
 if(owner!==link||!frame||pending||view.byteLength!==20||view.getUint8(0)!==162||view.getUint8(1)!==frame.seq||view.getUint8(2)>1||view.getUint8(3)!==frame.status)return;
 const vals=Array.from({length:16},(_,i)=>view.getUint8(i+4)*13);
 if(vals.some(n=>!n))return;
 if(!owner.parts||owner.parts.seq!==frame.seq)owner.parts={seq:frame.seq};
 owner.parts[view.getUint8(2)]=vals;
 if(!owner.parts[0]||!owner.parts[1])return;
 scopeData={v:[owner.parts[0],owner.parts[1]],time:last,status:frame.status};
 drawScope();
}
function drawScope(){
 const state=scopeData&&Date.now()-scopeData.time<2100&&isFresh();
 $("scopeCSV").disabled=!state;
 if($("do").hidden)return;
 $("scopeEmpty").hidden=!!state;
 const p=axes("scope",[0,.25,.5,.75,1].map(t=>[t,num(t,2)]),[0,.825,1.65,2.475,3.3].map(z=>[z/3.3,num(z,2)]));
 if(!p||!state)return;
 const {ctx,x,y}=p;
 scopeData.v.forEach((volts,k)=>{
  ctx.strokeStyle=ctx.fillStyle=k?"#c5751d":"#087a61";ctx.lineWidth=2;ctx.beginPath();
  [...volts,volts[0]].forEach((v,i)=>{const a=x(i/16),b=y(v/3300);if(!i)ctx.moveTo(a,b);else ctx.lineTo(a,b)});
  ctx.stroke();
  volts.forEach((v,i)=>{ctx.beginPath();ctx.arc(x(i/16),y(v/3300),2.8,0,2*Math.PI);ctx.fill()});
 });
}
$("scopeCSV").onclick=()=>{
 if(!isFresh()||!scopeData||Date.now()-scopeData.time>=2100)return;
 const csv=["utc,food,target,status,t_us_mod_1000,Vin_mV,Vout_mV"];
 scopeData.v[0].forEach((v,i)=>csv.push([new Date(scopeData.time).toISOString(),fruits[fruit],targets[target],statuses[scopeData.status],i*62.5,v,scopeData.v[1][i]].join(",")));
 const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff",csv.join("\r\n")],{type:"text/csv;charset=utf-8"}));a.download="TaoLab-ADC-"+scopeData.time+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1200);
};
function redraw(){drawLive();drawRefs();drawScope()}
$("source").onchange=drawRefs;$("window").onchange=drawLive;
window.addEventListener("resize",redraw);
document.fonts.ready.then(redraw);
function tick(){
 set("clock",date(Date.now()));
 if(!scanning&&link&&!isFresh()){stop("Mạch mất tín hiệu. Đã dừng ghi.");refresh()}
 if(link?.ready&&Date.now()-link.syncAt>=300000){link.syncAt=Date.now();send("T"+Math.floor(Date.now()/1000))}
 drawLive();drawScope();
}
setInterval(tick,500);
if(!storageOK)error("Không mở được bộ nhớ. Chế độ ghi đã tắt để bảo vệ dữ liệu.");
probeSetup();choice();route();refresh();tick();
