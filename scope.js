(function(root){
 'use strict';
 function read(f,a,b,p){
   const num=(s,label)=>{if(!/^\d*([.,]\d+)?$/.test(s)||!s||!Number.isFinite(+s.replace(',','.'))||!(+s.replace(',','.')>0))throw Error('Kiểm tra '+label+'. Nhập số dương, đúng đơn vị.');return +s.replace(',','.')};
   const phase=p===''?null:+p.replace(',','.');if(phase!==null&&(!/^[+-]?\d*([.,]\d+)?$/.test(p)||!Number.isFinite(phase)||Math.abs(phase)>360))throw Error('Pha phải từ −360 đến +360 độ.');
   return {freq:num(f,'tần số'),vin:num(a,'CH1'),vout:num(b,'CH2'),phase};
 }
 function parse(text){
  const lines=text.trim().split(/\r?\n/);let start=-1,sep,header;
  for(let i=0;i<Math.min(50,lines.length);i++){
   const line=lines[i].toLowerCase().replace(/["' ]/g,'');const d=line.includes(';')?';':line.includes('\t')?'\t':',';const h=line.split(d);
   if(h.length>=3&&/^(time|t|x)(\(s\)|\[s\]|_s)?$/.test(h[0])&&/^(ch1|channel1|1)(\(v\)|\[v\]|_v)?$/.test(h[1])&&/^(ch2|channel2|2)(\(v\)|\[v\]|_v)?$/.test(h[2])){start=i+1;sep=d;header=h;break}
  }
  if(start<0)throw Error('Cần 3 cột đầu Time(s), CH1(V), CH2(V). Đổi ms sang s, mV sang V trước khi nhập.');
  const unitLine=(lines[start]||'').toLowerCase().replace(/["' ()\[\]]/g,'').split(sep);
  if(['s','second','seconds'].includes(unitLine[0])&&unitLine[1]==='v'&&unitLine[2]==='v')start++;
  else if(!header[0].endsWith('s)')&&!header[0].endsWith('s]')&&!header[0].endsWith('_s'))throw Error('Cần xác nhận đơn vị bằng dòng s,V,V hoặc tên cột Time(s),CH1(V),CH2(V).');
  else if(!header.slice(1,3).every(h=>/(\(v\)|\[v\]|_v)$/.test(h)))throw Error('Ghi rõ đơn vị CH1(V) và CH2(V).');
  const t=[],v=[];let min=Infinity,max=-Infinity,lo=Infinity,hi=-Infinity,sum=0;
  for(let i=start;i<lines.length;i++){
   if(!lines[i].trim())continue;
   const row=lines[i].replace(/"/g,'').split(sep).slice(0,3).map(s=>s.trim().replace(',','.'));
   if(row.length!==3||row.some(s=>!s||!Number.isFinite(Number(s))))throw Error('Dòng '+(i+1)+' không đọc được.');
   const [x,y,z]=row.map(Number);if(t.length&&x<=t.at(-1))throw Error('Cột thời gian phải tăng dần.');
   min=Math.min(min,y);max=Math.max(max,y);lo=Math.min(lo,z);hi=Math.max(hi,z);sum+=y;t.push(x);v.push(y);
  }
  if(t.length<32||max-min<.01||hi-lo<.001)throw Error('Quá ít điểm hoặc không thấy đủ hai tín hiệu.');
  const mid=sum/v.length,hyst=(max-min)*.12,cross=[];let armed=false;
  for(let i=1;i<t.length;i++){
   if(v[i-1]<mid-hyst)armed=true;
   if(armed&&v[i-1]<=mid&&v[i]>mid){cross.push(t[i-1]+(t[i]-t[i-1])*(mid-v[i-1])/(v[i]-v[i-1]));armed=false}
  }
  if(cross.length<3)throw Error('Cần ít nhất ba lần qua mức giữa theo chiều tăng trên CH1. Hãy lưu nhiều chu kỳ hơn.');
  const periods=cross.slice(1).map((c,i)=>c-cross[i]).sort((a,b)=>a-b),period=periods[Math.floor(periods.length/2)];
  if(periods.some(d=>Math.abs(d/period-1)>.15))throw Error('Các chu kỳ dao động không đều. Hãy kiểm tra tệp trước khi ghi.');
  return {freq:1/period,vin:max-min,vout:hi-lo,count:t.length};
 }
 const api={parse,read};if(typeof module!=='undefined')module.exports=api;else root.TaoScope=api;
})(globalThis);
