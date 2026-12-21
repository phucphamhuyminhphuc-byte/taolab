(function(scope){
"use strict";
const service="581c0001-e1f6-4222-a246-59aab7105450",data=service.replace("0001","0002"),control=service.replace("0001","0003");
const fruits=["Táo","Lê","Cam","Nho","Xoài","Điện trở chuẩn"];
const targets=["Trở kháng","Acetamiprid","Formaldehyde","Imidacloprid","Malathion"];
const statuses=["Tín hiệu hợp lệ","Hở que hoặc tín hiệu yếu","Quá biên độ ADC","Nhiễu hoặc méo sóng","Kiểm tra mức áp tĩnh","Kiểm tra Vin","Ngoài dải đo","Lỗi lấy mẫu","Lỗi phát sóng DAC"];
function decode(d){
 if(!(d instanceof DataView)||d.byteLength!==20||d.getUint8(0)!==161)return null;
 const u=i=>d.getUint8(i),w=i=>d.getUint16(i,true),l=i=>d.getUint32(i,true);
 const f=u(4),status=f&15,epoch=l(5),fruit=u(2),target=u(3),ohm=l(13),phase=d.getInt16(17,true)/100;
 if(!fruits[fruit]||!targets[target]||fruit===5&&target!==0||!statuses[status]||w(9)>9000||w(11)>9000)return null;
 if((f&16)?epoch<1704067200||epoch>=4102444800:epoch!==0)return null;
 if(status?ohm!==0:ohm<100||ohm>120000||Math.abs(phase)>90||w(9)<200||w(9)>560||w(11)<32)return null;
 return {seq:u(1),fruit,target,status,epoch,vin:w(9),vout:w(11),ohm:status?null:ohm,phase:status?null:phase,residual:u(19),oled:!!(f&32),cal:!!(f&64),ble:!!(f&128)};
}
function parseLine(s){
 const m=/^TL1 ([0-9a-fA-F]{40})(?:\s|$)/.exec(s);if(!m)return null;
 return decode(new DataView(Uint8Array.from(m[1].match(/../g),x=>parseInt(x,16)).buffer));
}
const api={service,data,control,fruits,targets,statuses,decode,parseLine};
if(typeof module!=="undefined")module.exports=api;
else scope.TL=api;
})(globalThis);
