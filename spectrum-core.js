// For this front end only. Magnitudes and phases are electrical observations.
(function(root){
'use strict';
const hz=[1000,125,250,500,750,2000,1000], order=[1,2,3,4,0,5];
function decode(d){
 if(!(d instanceof DataView)||d.byteLength!==20||d.getUint8(0)!==0xa3)return null;
 const u=i=>d.getUint8(i),w=i=>d.getUint16(i,true);
 const i=u(1),id=w(2),flags=u(4),f=w(5),n=u(7),vin=w(8),vout=w(10),z=d.getUint32(12,true),phase=d.getInt16(16,true)/100,status=flags&15;
 if(hz[i]!==f||!id||id>9999||flags&0x90||status>8||n>5||((flags&64)&&f!==1000))return null;
 if(status?n>=4||z||vin||vout||phase:n<4||z<100||z>120000||Math.abs(phase)>90||vin<200||vin>560||vout<32||vout>6500||u(18)>35)return null;
 return {i,id,f,n,status,vin:status?null:vin,vout:status?null:vout,z:status?null:z,phase:status?null:phase,cal:!!(flags&64),oled:!!(flags&32),noise:status?null:u(18),spread:status?null:u(19)/10};
}
function parse(s){const v=/^SWP ([0-9a-fA-F]{40})(?:\s|$)/.exec(s);return v?decode(new DataView(Uint8Array.from(v[1].match(/../g),x=>parseInt(x,16)).buffer)):null}
function metrics(rows){
 const valid=rows.filter(x=>x&&x.status===0),full=hz.every((v,i)=>rows[i]?.f===v&&rows[i]?.i===i&&!rows[i].status);
 const drift=rows[0]?.z&&rows[6]?.z?100*(rows[6].z/rows[0].z-1):null;
 const spread=valid.length?Math.max(...valid.map(r=>r.spread)):null;
 const stable=full&&Math.abs(drift)<=5&&spread<=10;
 return {valid:valid.length,full,stable,drift,spread,ratio:stable?rows[1].z/rows[5].z:null};
}
const api={decode,parse,hz,order,metrics};if(typeof module!=='undefined')module.exports=api;else root.TaoSpectrum=api;
})(globalThis);
