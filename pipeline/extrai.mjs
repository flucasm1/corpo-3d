// Extrai as malhas dos músculos e da superfície do corpo, no espaço do mundo, para bruto.json
import{abre}from'./blend.mjs';import fs from'fs';const B=abre('baixado/Z-Anatomy/Startup.blend'),{b,blocos,por,val,lista,nome,St}=B;
const dono=new Map(),pai=new Map();for(const k of blocos)if(k.code==='GR'){for(const o of lista(k.o,'Collection','gobject')){const q=val(o.o,'CollectionObject','ob');(dono.get(q)||dono.set(q,[]).get(q)).push(k)}for(const o of lista(k.o,'Collection','children'))pai.set(val(o.o,'CollectionChild','collection'),k)}
const cam=k=>{const L=[];while(k){L.unshift(nome(k.o));k=pai.get(k.ptr)}return L.join(' / ')};
const idx=new Map(blocos.map((k,i)=>[k.ptr+'@'+k.o,i]));const local=m=>{const L=new Map();for(let i=idx.get(m.ptr+'@'+m.o)+1;i<blocos.length&&blocos[i].code==='DATA';i++)if(!L.has(blocos[i].ptr))L.set(blocos[i].ptr,blocos[i]);return L};
const camada=(o,campo,tipo,por)=>{const q=o+St.Mesh.f[campo].off,F=St.CustomData.f,lp=por.get(b.readBigUInt64LE(q+F.layers.off)),n=b.readInt32LE(q+F.totlayer.off);if(!lp)return null;for(let i=0;i<n;i++){const l=lp.o+i*St.CustomDataLayer.s;if(val(l,'CustomDataLayer','type')===tipo)return por.get(val(l,'CustomDataLayer','data'))}return null};
const out=[];let falha=0,ruim=0;for(const k of blocos)if(k.code==='OB'&&val(k.o,'Object','type')===1){const cs=(dono.get(k.ptr)||[]).map(cam),c=cs.join(' | ');if(!/Muscular system|Regions of human body|Superficial muscles/i.test(c))continue;const m=por.get(val(k.o,'Object','data'));if(!m)continue;const nv=val(m.o,'Mesh','totvert'),np=val(m.o,'Mesh','totpoly');if(np<1||nv<8)continue;
 const L=local(m),mv=camada(m.o,'vdata',0,L),lo=camada(m.o,'ldata',26,L),po=camada(m.o,'pdata',25,L);if(mv&&(mv.nr!==nv||lo?.nr!==val(m.o,'Mesh','totloop')||po?.nr!==np))ruim++;if(!mv||!lo||!po){falha++;continue}
 const M=val(k.o,'Object','obmat'),P=[];for(let i=0;i<nv;i++){const q=mv.o+i*St.MVert.s,x=b.readFloatLE(q),y=b.readFloatLE(q+4),z=b.readFloatLE(q+8);P.push([0,1,2].map(r=>+(M[r]*x+M[4+r]*y+M[8+r]*z+M[12+r]).toFixed(6)))}
 const F=[];for(let i=0;i<np;i++){const q=po.o+i*St.MPoly.s,ls=b.readInt32LE(q),tl=b.readInt32LE(q+4),f=[];for(let j=0;j<tl;j++)f.push(b.readInt32LE(lo.o+(ls+j)*St.MLoop.s));F.push(f)}
 out.push({n:nome(k.o),m:nome(m.o),c,mod:lista(k.o,'Object','modifiers').map(q=>val(q.o,'ModifierData','type')),P,F})}
fs.writeFileSync('bruto.json',JSON.stringify(out));console.log('objetos',out.length,'falhas',falha,'tamanho errado',ruim);
const cx=o=>[0,1,2].map(k=>{let a=1e9,z=-1e9;for(const p of o.P){a=Math.min(a,p[k]);z=Math.max(z,p[k])}return a.toFixed(2)+'..'+z.toFixed(2)}).join(' ');
for(const o of out)console.log([o.n,o.P.length,o.F.length,o.mod.join(','),cx(o),o.c.replace(/Bonus collection \/ /g,'').slice(-60)].join(' ; '));
