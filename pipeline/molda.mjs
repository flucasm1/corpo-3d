// Encosta a superfície nos músculos reais e define o músculo de cada vértice (só o lado esquerdo sai; o direito é espelho)
import fs from'fs';import{LISTA,idx}from'./musculos.mjs';import{desenha,junta,hash}from'./olha.mjs';const t0=Date.now();
const C=JSON.parse(fs.readFileSync('casca.json'));let{V,F,ns,mus,prof,zv,patela,wB}=C;const nv=V.length;
const viz=V.map(()=>new Set());for(const f of F)for(let k=0;k<3;k++){viz[f[k]].add(f[(k+1)%3]);viz[f[(k+1)%3]].add(f[k])}const N=viz.map(s=>[...s]);
const dif=(A,k,l=.6,m)=>{let a=Float32Array.from(A);for(let r=0;r<k;r++){const b=new Float32Array(a);for(let i=0;i<nv;i++){if(m&&!m[i])continue;const L=N[i];if(!L.length)continue;let s=0;for(const j of L)s+=a[j];b[i]=a[i]+l*(s/L.length-a[i])}a=b}return a};
// ---- zonas de pele que mandam no nome e no peso ----
const X=V.map(p=>Math.abs(p[0]));const mano=/hand|Palm\./i,pe=/foot|Sole|Hallucial|Metatarsal|Heel|malleol|ankle/i;
const cabeca=/Oral|Angle of m|Labial|Philtrum|auricle|Auricular|helix|tragus|Tragus|Crura|Eminentia|Lobule|Scapha|concha|Triangular|Buccal|orbital|Mental|Parotid|Mentolab|Nasolab|Zygom|Frontal|Eyebrow|Mastoid|Occipital|Parietal|Temporal|Nasal|Orbital|Intertragic|Apex|Submental|Submandib/i;
const cj=[0,1,2].map(k=>(patela[k][0]+patela[k][1])/2);const elip=i=>V[i][2]>-.012?Math.hypot((X[i]-cj[0])/.033,(V[i][1]-cj[1]+.004)/.041):9;
let w=new Float32Array(nv).fill(1);for(let i=0;i<nv;i++){const z=zv[i]||'';if(z==='tampa')w[i]=V[i][1]>.6&&V[i][1]<1.45?1:0;else if(cabeca.test(z)||mano.test(z)||(pe.test(z)&&!/ankle|malleol/i.test(z)))w[i]=0;else if(/ankle|malleol/i.test(z))w[i]=.35;else if(/wrist|foveola/i.test(z))w[i]=.4;if(elip(i)<1.15)w[i]=.2}
w=dif(w,14);
// ---- profundidade: mediana, limites, suavização ----
let d=Float32Array.from(prof,x=>x===null?NaN:x);for(let r=0;r<3;r++){const e=new Float32Array(d);for(let i=0;i<nv;i++){const L=[...N[i],i].map(j=>d[j]).filter(x=>!isNaN(x)).sort((a,b)=>a-b);if(L.length)e[i]=L.length>3||!isNaN(d[i])?L[L.length>>1]:NaN}d=e}
const base=d.map(x=>isNaN(x)?0:x),tem=d.map(x=>isNaN(x)?0:1);{const a=dif(base,60),b=dif(tem,60);for(let i=0;i<nv;i++){const m=b[i]>.02?a[i]/b[i]:.006;d[i]=isNaN(d[i])?m:Math.min(Math.max(d[i],m-.009),m+.0055)}}
d=dif(d,3,.5);{let g=new Float32Array(nv);for(let i=0;i<nv;i++)if(/Glut/.test(zv[i]||''))g[i]=1;g=dif(g,40);for(let i=0;i<nv;i++)d[i]*=1-.3*g[i]}for(let i=0;i<nv;i++)d[i]=Math.min(.05,Math.max(-.012,d[i]))*w[i];
// ---- nome por vértice ----
let L=Int16Array.from(mus);const K=k=>idx(k);for(let i=0;i<nv;i++)if(prof[i]!==null&&prof[i]>.056)L[i]=-1;
const poe=(i,k)=>{L[i]=K(k)};
for(let i=0;i<nv;i++){const z=zv[i]||'',y=V[i][1];if(cabeca.test(z)&&y>1.49)poe(i,'cabeca');else if(mano.test(z))poe(i,'mao');else if(/wrist|foveola/i.test(z))poe(i,'punho');else if(/Heel/.test(z))poe(i,V[i][1]<.012&&ns[i][1]<-.6?'planta':'calcanhar');else if(/ankle|malleol/i.test(z)){if(L[i]!==K('tendao_aquiles'))poe(i,'tornozelo')}else if(/Sole|Plantar|longitudinal arch|transverse arch/i.test(z))poe(i,'planta');else if(/foot|Hallucial|Metatarsal/i.test(z))poe(i,ns[i][1]<-.55?'planta':'pe');if(elip(i)<1)poe(i,'joelho');
 if(/Posterior region of elbow/.test(z)&&Math.hypot(V[i][1]-1.105,(V[i][2]+.05))<.028)poe(i,'cotovelo')}
// preenche buracos por vizinhança
for(let r=0;r<200;r++){let n=0;const M=Int16Array.from(L);for(let i=0;i<nv;i++)if(L[i]<0){const c={};for(const j of N[i])if(L[j]>=0)c[L[j]]=(c[L[j]]||0)+1;const e=Object.entries(c).sort((a,b)=>b[1]-a[1])[0];if(e){M[i]=+e[0];n++}}L=M;if(!n)break}
// ilhas pequenas somem; depois maioria
const ilhas=min=>{const v=new Uint8Array(nv);for(let s=0;s<nv;s++){if(v[s])continue;const q=[s],c=[];v[s]=1;while(q.length){const x=q.pop();c.push(x);for(const y of N[x])if(!v[y]&&L[y]===L[s]){v[y]=1;q.push(y)}}if(c.length<min)for(const x of c)L[x]=-1}for(let r=0;r<200;r++){let n=0;const M=Int16Array.from(L);for(let i=0;i<nv;i++)if(L[i]<0){const c={};for(const j of N[i])if(L[j]>=0)c[L[j]]=(c[L[j]]||0)+1;const e=Object.entries(c).sort((a,b)=>b[1]-a[1])[0];if(e){M[i]=+e[0];n++}}L=M;if(!n)break}};
ilhas(90);for(let r=0;r<5;r++){const M=Int16Array.from(L);for(let i=0;i<nv;i++){const c={};c[L[i]]=1.1;for(const j of N[i])c[L[j]]=(c[L[j]]||0)+1;M[i]=+Object.entries(c).sort((a,b)=>b[1]-a[1])[0][0]}L=M}ilhas(140);for(let i=0;i<nv;i++){const n=LISTA[L[i]]?.[0],y=V[i][1];if((n==='latissimo'||n==='eretores'||n==='trapezio_inferior')&&ns[i][2]<0){const h=y>1.01?1-((y-1.01)/.135)**2:1;if(h>0&&y>.9&&X[i]<.062*Math.sqrt(h))poe(i,'fascia_lombar')}if((n==='flexores_perna'||n==='soleo')&&y<.41&&ns[i][2]>-.05&&X[i]<.115)poe(i,'tibia');if(ns[i][2]>.3&&X[i]<.026&&y>.86&&y<1.235&&(n==='obliquo_externo'||n==='peitoral_abdominal'||n==='pectineo'))poe(i,'reto_abdome');if(n==='vasto_lateral'&&ns[i][2]<-.15)poe(i,'trato_iliotibial')}ilhas(110);
{let s=0;for(let i=0;i<nv;i++)if(L[i]<0){s++;L[i]=K('cabeca')}console.log('soltos',s)}

// ---- volume: relevo do músculo + massa atlética por região ----
const EX={deltoide:.019,biceps:.013,triceps:.014,antebraco:.009,peitoral:.011,dorsal:.016,escapula:.006,trapezio:.006,quadriceps:.013,iliotibial:.007,quadril:-.002,adutores:.000,posterior:.010,panturrilha:.009,canela:.004,obliquo:-.006,abdome:.002,lombar:0,gluteo:.002,pescoco:.004,joelho:.003,cotovelo:.004,aquiles:.001,punho:.002};
let ex=new Float32Array(nv);for(let i=0;i<nv;i++){const g=LISTA[L[i]];ex[i]=(EX[g[2]]||0);if(g[0]==='trapezio_medio')ex[i]=.002;if(g[0]==='latissimo'&&V[i][1]<1.12)ex[i]=.001;if(g[2]==='obliquo'&&V[i][1]>1.12)ex[i]=.006}ex=dif(ex,45);
const baixo=dif(d,70);const P0=C.V;const sai=i=>d[i]-.72*baixo[i]-ex[i];let mv=new Float32Array(nv);for(let i=0;i<nv;i++)mv[i]=sai(i);mv=dif(mv,5,.5);
const w2=dif(wB,30);V=P0.map((p,i)=>{const q=p.map((x,k)=>x-ns[i][k]*mv[i]);const pn=Math.max(0,Math.min(1,(.87-p[1])/.11));q[0]+=(p[0]===0?0:p[0]<0?-1:1)*(.021*w2[i]+.012*pn*(1-w2[i])*Math.min(1,Math.abs(p[0])/.02));return q});V.forEach((p,i)=>{if(X[i]===0)p[0]=0});
const ct={};for(let i=0;i<nv;i++)if(C.V[i][0]>=0)ct[LISTA[L[i]][0]]=(ct[LISTA[L[i]][0]]||0)+1;console.log(Object.entries(ct).map(x=>x.join(':')).join(' '),'| ausentes:',LISTA.filter(l=>!ct[l[0]]).map(l=>l[0]).join(' '));
fs.writeFileSync('molde.json',JSON.stringify({V:V.map(p=>p.map(x=>+x.toFixed(6))),F,L:[...L],w:[...w].map(x=>+x.toFixed(3)),P0,ns}));console.log(Date.now()-t0,'ms');
const liso={P:V,F,cor:[170,190,205]},por={};F.forEach(f=>(por[L[f[0]]]??=[]).push(f));const cor=Object.entries(por).map(([m,F])=>({P:V,F,cor:hash(LISTA[m][0])}));
await Promise.all([junta([await desenha([liso],0),await desenha([liso],90,360),await desenha([liso],180),await desenha([liso],40)],'v.png'),junta([await desenha(cor,0),await desenha(cor,90,360),await desenha(cor,180),await desenha(cor,40)],'v2.png')]);
