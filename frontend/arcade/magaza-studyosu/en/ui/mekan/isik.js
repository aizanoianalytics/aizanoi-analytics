import*as THREE from"../../../ui/ucuncu/three/three.module.min.js";const KOK=new URL("../../../ui/varlik/isik/",import.meta.url).href,YUZLER=["zemin","kuzey","bati","dogu"];export const POZ=4.6;const U={izVar:{value:0},izPoz:{value:1},izBoy:{value:new THREE.Vector4(1,1,1,1)},izNy:{value:1},izA:{value:null},izB:{value:null},izGun:{value:0},izOrt:{value:Array.from({length:6},()=>1)},izYuzYer:{value:new THREE.Vector3},izYuzRenk:{value:new THREE.Color(0)},izYuzG:{value:new THREE.Vector3},izArkaYon:{value:new THREE.Vector3(0,0,1)},izArkaRenk:{value:new THREE.Color(0)},izAyna:{value:null},izAynaD:{value:null},izAynaM:{value:new THREE.Matrix4},izAynaVar:{value:0},izAynaP:{value:new THREE.Vector4(1,1,1,1)}};export const planAnahtari=m=>`${m.tur}|${m.m2}|${m.kabin}|${m.kasaSayisi}|${m.yerlesim.raflar.map(r=>[r.x,r.y,r.w].join(".")).join()}`;const ISLEV=`
uniform float izVar, izPoz, izNy, izGun; uniform vec4 izBoy; uniform float izOrt[ 6 ]; uniform vec3 izYuzYer, izYuzRenk, izYuzG, izArkaYon, izArkaRenk; uniform highp sampler3D izA, izB;
#ifdef USE_LIGHTMAP
  uniform sampler2D izHaritaB;
#endif
vec3 izDunya( vec3 v ) { return ( vec4( v, 0. ) * viewMatrix ).xyz; }
vec3 izOku( highp sampler3D g, vec3 p, vec3 n ) { // p: 0..1 (x, y, z); n: dünya yönü
  vec3 k = n * n, u = vec3( p.x, p.z, clamp( p.y * izNy, .5, izNy - .5 ) );
  return k.x * texture( g, vec3( u.xy, ( u.z + ( n.x > 0. ? 0. : izNy ) ) / ( izNy * 6. ) ) ).rgb
    + k.y * texture( g, vec3( u.xy, ( u.z + ( n.y > 0. ? 2. : 3. ) * izNy ) / ( izNy * 6. ) ) ).rgb
    + k.z * texture( g, vec3( u.xy, ( u.z + ( n.z > 0. ? 4. : 5. ) * izNy ) / ( izNy * 6. ) ) ).rgb;
}
vec3 izKup( vec3 yer, vec3 n ) { vec3 p = yer / izBoy.xyz, c = izOku( izA, p, n ); if ( izGun > 0. ) c += izOku( izB, p, n ) * izGun; return c; }
float izParlak( vec3 c ) { return dot( c, vec3( .2126, .7152, .0722 ) ); }
// Yansıma, panoramanın çekildiği noktadan değil yüzeyin kendi yerinden görünür
vec3 izKutu( vec3 yon ) {
  if ( izVar < .5 ) return yon; vec3 p = izDunya( - vViewPosition ) + cameraPosition; if ( p.z > izBoy.w ) return yon;
  p = clamp( p, vec3( .02 ), vec3( izBoy.x, izBoy.y, izBoy.w ) - .02 );
  vec3 y = mix( vec3( 1e-4 ), yon, step( vec3( 1e-4 ), abs( yon ) ) ), t = max( - p / y, ( vec3( izBoy.x, izBoy.y, izBoy.w ) - p ) / y );
  return normalize( p + yon * min( t.x, min( t.y, t.z ) ) - vec3( izBoy.x * .5, 1.7, izBoy.w * .5 ) );
}
`;const YUZ_GOLGE=`
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
float izYuzGolge( vec4 k ) { // izYuzG: kadraj (m), derinlik (m), ışığın büyüklüğü / uzaklığı
  vec3 c = k.xyz / k.w; if ( any( lessThan( c, vec3( .01 ) ) ) || any( greaterThan( c, vec3( .99 ) ) ) ) return 1.;
  float d, a = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) ) * 6.2832, sapma = .0022 / izYuzG.y, t = 0., n = 0.;
  for ( int i = 0; i < 10; i ++ ) { a += 2.39996; d = sqrt( ( float( i ) + .5 ) / 10. ) * .035; float z = unpackRGBAToDepth( textureLod( directionalShadowMap[ 0 ], c.xy + vec2( cos( a ), sin( a ) ) * d / izYuzG.x, 0. ) ); if ( z < c.z - sapma - d * 1.1 / izYuzG.y ) { t += z; n ++; } }
  if ( n < .5 ) return 1.;
  float r = clamp( ( c.z - t / n ) * izYuzG.y * izYuzG.z, .0015, .03 ), s = 0.;
  for ( int i = 0; i < 32; i ++ ) { a += 2.39996; d = sqrt( ( float( i ) + .5 ) / 32. ) * r; s += step( c.z - sapma - d * .9 / izYuzG.y, unpackRGBAToDepth( textureLod( directionalShadowMap[ 0 ], c.xy + vec2( cos( a ), sin( a ) ) * d / izYuzG.x, 0. ) ) ); }
  return s / 32.;
}
#endif
`;const AYNA=`
#ifdef IZ_AYNA
uniform sampler2D izAyna, izAynaD; uniform mat4 izAynaM; uniform float izAynaVar; uniform vec4 izAynaP; // yakin, uzak, gorus carpani, yukseklik (piksel)
float izAynaZ( vec2 p ) { return izAynaP.x * izAynaP.y / ( izAynaP.y - textureLod( izAynaD, p, 0. ).x * ( izAynaP.y - izAynaP.x ) ); }
vec3 izYansi( vec3 yer, vec3 n, float puruz, float nv ) {
  vec4 c = izAynaM * vec4( yer, 1. ); vec2 p = c.xy / c.w * .5 + .5 + n.xz * .035, en = vec2( izAynaP.w / float( textureSize( izAyna, 0 ).x ) * mix( .4, 1., nv ), 1. );
  float d = 0., a = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) ) * 6.2832, yay = puruz * puruz * 1.1 * izAynaP.z;
  for ( int i = 0; i < 5; i ++ ) { float b = a + float( i ) * 2.39996; float z = izAynaZ( p + vec2( cos( b ), sin( b ) ) * en * yay * .22 * sqrt( float( i ) / 5. ) ); d += max( 0., z - c.w ) / z; }
  float r = max( .0012, yay * d / 5. ), lod = max( 0., log2( r * izAynaP.w * .42 ) ); vec3 top = vec3( 0. );
  for ( int i = 0; i < 14; i ++ ) { a += 2.39996; top += min( textureLod( izAyna, p + vec2( cos( a ), sin( a ) ) * en * r * sqrt( ( float( i ) + .5 ) / 14. ), lod ).rgb, vec3( 30. ) ); }
  return top / 14.;
}
#endif
`;const AYNA_AL=`
#ifdef IZ_AYNA
  if ( izAynaVar > .5 ) { vec3 izA0 = izDunya( - vViewPosition ) + cameraPosition; if ( izA0.z < izBoy.w ) radiance = izYansi( izA0, izDunya( normal ) * vec3( 1., 0., 1. ), material.roughness, saturate( dot( geometryNormal, geometryViewDir ) ) ); }
#endif
`;const UYGULA=`${AYNA_AL}#include <lights_fragment_end>
if ( izVar > .5 ) {
  vec3 izP = izDunya( - vViewPosition ) + cameraPosition, izN = normalize( izDunya( normal ) ), izG = normalize( izDunya( nonPerturbedNormal ) );
  float izAg = 1. - smoothstep( izBoy.w - .02, izBoy.w + .43, izP.z );
  if ( izAg > 0. ) {
    vec3 izYer = izP + izG * .07, izL = izKup( izYer, izN );
    #ifdef USE_LIGHTMAP
      vec3 izH = texture2D( lightMap, vLightMapUv ).rgb; if ( izGun > 0. ) izH += texture2D( izHaritaB, vLightMapUv ).rgb * izGun;
      izL = izH * clamp( izParlak( izL ) / max( 1e-4, izParlak( izKup( izYer, izG ) ) ), .5, 1.8 );
    #endif
    #ifdef IZ_URUN
      // Sık asılı ürünün arasındaki ızgara noktası kapkaranlıktır; kameranın gördüğü yüz, önündeki açıklığın ışığını da alır
      vec3 izAc = izKup( izYer + normalize( cameraPosition - izP ) * .32, izN ); izL = mix( izL, max( izL, izAc ), .7 );
    #endif
    float izS = 1.;
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      if ( receiveShadow ) izS = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, 1., directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );
      if ( izYuzG.x > 0. ) izS = 1.; izL *= mix( mix( .8, .45, saturate( izG.y ) ), 1., izS );
    #endif
    #ifdef IZ_KISI
      izL += izParlak( izL ) * ( .25 + .75 * saturate( dot( normal, normalize( vViewPosition ) ) ) ) * vec3( .62, .56, .5 ) * ( izYuzG.x > 0. ? .12 : 1. ); // kamera tarafından yumuşak dolgu
    #endif
    izL += vec3( .017, .015, .013 ) * exp( - izParlak( izL ) / .017 ); // raf içleri simsiyah kesilmesin
    vec3 izD = izYuzYer - izP; float izU = max( .05, dot( izD, izD ) );
    if ( izYuzG.x > 0. ) {
      izL *= .62;
      float izYg = 1., izNl = dot( izN, izD ) / sqrt( izU );
      #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
        izYg = izYuzGolge( vDirectionalShadowCoord[ 0 ] );
      #endif
      #ifdef IZ_TEN
        // Ten altında dağılan ışık: gölge sınırı kırmızıya döner
        vec3 izW = vec3( .20, .10, .07 ); izL += izYuzRenk * saturate( ( izNl + izW ) / ( 1. + izW ) ) * pow( vec3( izYg ), vec3( .78, .95, 1.03 ) ) / izU;
      #else
        izL += izYuzRenk * saturate( izNl * .92 + .08 ) * izYg / izU;
      #endif
      izL += izArkaRenk * pow( saturate( dot( izN, izArkaYon ) ), 1.6 ); reflectedLight.directSpecular *= izYg;
    }
    vec3 izR = izDunya( reflect( - normalize( vViewPosition ), normal ) ), izK = izR * izR;
    float izO = dot( izK, vec3( izR.x > 0. ? izOrt[ 0 ] : izOrt[ 1 ], izR.y > 0. ? izOrt[ 2 ] : izOrt[ 3 ], izR.z > 0. ? izOrt[ 4 ] : izOrt[ 5 ] ) );
    float izY = clamp( izParlak( izKup( izYer, izR ) ) / max( 1e-4, izO ), .12, 1.8 );
    reflectedLight.directDiffuse *= 1. - izAg; reflectedLight.directSpecular *= mix( 1., IZ_PARILTI, izAg );
    reflectedLight.indirectDiffuse = mix( reflectedLight.indirectDiffuse, izL * izPoz * material.diffuseColor, izAg );
    #ifdef IZ_AYNA
      if ( izAynaVar > .5 ) izY = 1.;
    #endif
    reflectedLight.indirectSpecular *= mix( 1., mix( 1., izY, smoothstep( .08, .4, material.roughness ) ) * mix( .75, 1., izS ), izAg );
  }
}`;export function isikla(nesne,kisi=false){nesne.traverse(o=>{for(const m of Array.isArray(o.material)?o.material:[o.material])if(m?.isMeshStandardMaterial)sar(m,kisi)});return nesne}function sar(m,kisi){if(m.userData.iz)return;m.userData.iz=true;const eski=m.onBeforeCompile,ozel=Object.hasOwn(m,"customProgramCacheKey")?m.customProgramCacheKey:null,metin=ozel?null:eski.toString();m.izHaritaB={value:null};m.onBeforeCompile=function(sh,r){eski.call(this,sh,r);Object.assign(sh.uniforms,U,{izHaritaB:m.izHaritaB});sh.fragmentShader=sh.fragmentShader.replace("#include <envmap_physical_pars_fragment>",`#define IZ_PARILTI ${kisi?".3\n#define IZ_KISI":"0."}
${ISLEV}${AYNA}
${THREE.ShaderChunk.envmap_physical_pars_fragment.replace("envMapRotation * reflectVec","envMapRotation * izKutu( reflectVec )")}`).replace("#include <shadowmap_pars_fragment>",`#include <shadowmap_pars_fragment>${YUZ_GOLGE}`).replace("#include <lights_fragment_end>",UYGULA)};m.customProgramCacheKey=()=>`iz${kisi?"k":""}|${ozel?ozel.call(m):metin}`;m.needsUpdate=true}let dizin=null;const depo=new Map;const veriDoku=(T,dizi,...boy)=>{const t=new T(dizi,...boy);t.format=THREE.RGBFormat;t.type=THREE.UnsignedInt5999Type;t.minFilter=t.magFilter=THREE.LinearFilter;t.generateMipmaps=false;t.needsUpdate=true;return t};const parlak=u=>{const e=2**((u>>>27)-24);return((u&511)*.2126+(u>>>9&511)*.7152+(u>>>18&511)*.0722)*e};async function indir(ad,renderer){const y=await fetch(KOK+ad);if(!y.ok)throw new Error(`light file missing: ${ad}`);let ham=await y.arrayBuffer();const ilk=new Uint8Array(ham,0,2);if(ilk[0]===31&&ilk[1]===139)ham=await new Response(new Blob([ham]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();const n=new DataView(ham).getUint32(0,true),b=JSON.parse(new TextDecoder().decode(new Uint8Array(ham,4,n)));let yer=4+n;const al=boy=>{const k=boy.reduce((a,x)=>a*x,1),d=new Uint32Array(ham,yer,k);yer+=k*4;return d};const pm=new THREE.PMREMGenerator(renderer);b.katlar=b.katlar.map(k=>{const g=al(k.izgara),c={ad:k.ad,izgara:veriDoku(THREE.Data3DTexture,g,b.nx,b.nz,b.ny*6)};const o=yon=>{let s=0,a=0;for(let j=-4;j<=4;j++)for(let i=-4;i<=4;i++){s+=parlak(g[((yon*b.ny+Math.floor(1.7/b.T*b.ny))*b.nz+Math.floor(b.H/2/b.D*b.nz)+j)*b.nx+(b.nx>>1)+i]);a++}return s/a};c.ort=[0,1,2,3,4,5].map(o);for(const y2 of YUZLER)c[y2]=veriDoku(THREE.DataTexture,al(k[y2]),k[y2][1],k[y2][0]);const p=veriDoku(THREE.DataTexture,al(k.pano),k.pano[1],k.pano[0]);p.mapping=THREE.EquirectangularReflectionMapping;c.cevre=pm.fromEquirectangular(p).texture;p.dispose();return c});pm.dispose();return b}export async function isikAl(m,renderer){dizin||=await fetch(KOK+"dizin.json").then(y=>y.ok?y.json():{}).catch(()=>({}));const ad=dizin[planAnahtari(m)];if(!ad)return null;if(!depo.has(ad)){const s=indir(ad,renderer);s.catch(()=>depo.delete(ad));depo.set(ad,s)}return depo.get(ad)}export function isikKur(b,pozlama){U.izVar.value=b?1:0;if(!b)return;const[ic,dis]=b.katlar;U.izPoz.value=POZ/pozlama;U.izBoy.value.set(b.W,b.T,b.D,b.H);U.izNy.value=b.ny;U.izA.value=ic.izgara;U.izB.value=dis?.izgara||null;U.izOrt.value=ic.ort;U.izGun.value=0}const olcN=new THREE.Vector3;export function isikOlc(b,kamera,uzak,gun){let t=0,n=0;const[ic,dis]=b.katlar;for(let j=-1;j<=1;j++)for(let i=-2;i<=2;i++){olcN.set(i*.35,j*.5,.5).unproject(kamera).sub(kamera.position).normalize().multiplyScalar(uzak*.92).add(kamera.position);if(olcN.x<0||olcN.x>b.W||olcN.y<0||olcN.y>2.6||olcN.z<0||olcN.z>b.H)continue;const x=Math.min(b.nx-1,Math.floor(olcN.x/b.W*b.nx)),y=Math.min(b.ny-1,Math.floor(olcN.y/b.T*b.ny)),z=Math.min(b.nz-1,Math.floor(olcN.z/b.D*b.nz));let e=0;for(const yon of[0,1,4,5]){const s=((yon*b.ny+y)*b.nz+z)*b.nx+x;e+=parlak(ic.izgara.image.data[s]);if(dis)e+=parlak(dis.izgara.image.data[s])*gun}t+=Math.log(e/4+.001);n++}return n?Math.exp(t/n):null}export const isikGun=(b,gun)=>{if(b?.katlar[1])U.izGun.value=gun};export function isikYuz(yer,renk,guc,golge,arka,arkaGuc=0){if(!yer){U.izYuzRenk.value.setScalar(0);U.izArkaRenk.value.setScalar(0);U.izYuzG.value.setScalar(0);return}U.izYuzYer.value.copy(yer);U.izYuzRenk.value.copy(renk).multiplyScalar(guc/Math.PI);U.izYuzG.value.copy(golge);U.izArkaYon.value.copy(arka).normalize();U.izArkaRenk.value.setRGB(.92,.97,1).multiplyScalar(arkaGuc/Math.PI)}export class Ayna{constructor(){this.rt=new THREE.WebGLRenderTarget(16,16,{type:THREE.HalfFloatType,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter,depthTexture:new THREE.DepthTexture(16,16,THREE.UnsignedIntType)});this.k=new THREE.PerspectiveCamera;this.b=new THREE.Vector3;U.izAyna.value=this.rt.texture;U.izAynaD.value=this.rt.depthTexture}boyut(w,h){const d=this.rt.depthTexture.image;d.width=Math.max(16,Math.round(w/2));d.height=Math.max(16,Math.round(h/2));this.rt.setSize(d.width,d.height)}ciz(r,sahne,kamera,gizli){const k=this.k,l=gizli.filter(o=>o?.visible),eski=r.getRenderTarget();kamera.updateMatrixWorld();kamera.getWorldDirection(this.b);this.b.y*=-1;k.position.copy(kamera.position);k.position.y*=-1;k.up.set(0,-1,0);k.lookAt(this.b.add(k.position));k.updateMatrixWorld();k.projectionMatrix.copy(kamera.projectionMatrix);k.projectionMatrixInverse.copy(kamera.projectionMatrixInverse);U.izAynaM.value.multiplyMatrices(k.projectionMatrix,k.matrixWorldInverse);U.izAynaP.value.set(kamera.near,kamera.far,kamera.projectionMatrix.elements[5]/2,this.rt.height);for(const o of l)o.visible=false;U.izAynaVar.value=0;r.setRenderTarget(this.rt);r.clear();r.render(sahne,k);r.setRenderTarget(eski);U.izAynaVar.value=1;for(const o of l)o.visible=true}kapat(){U.izAynaVar.value=0}}const BA={boyAyna:{value:null},boyAynaM:{value:new THREE.Matrix4},boyAynaVar:{value:0}};export function boyAynasi(m){m.onBeforeCompile=sh=>{Object.assign(sh.uniforms,BA);sh.fragmentShader=sh.fragmentShader.replace("#include <common>",`#include <common>
uniform sampler2D boyAyna; uniform mat4 boyAynaM; uniform float boyAynaVar;`).replace("#include <opaque_fragment>",`if ( boyAynaVar > .5 && izDunya( normal ).z > .9 ) {
        vec4 bc = boyAynaM * vec4( izDunya( - vViewPosition ) + cameraPosition, 1. );
        outgoingLight = min( texture2D( boyAyna, bc.xy / bc.w * .5 + .5 ).rgb, vec3( 40. ) ) * vec3( .90, .925, .91 ) + vec3( .0015 );
      }
      #include <opaque_fragment>`)};return m}export class DuvarAynasi{constructor(){this.rt=new THREE.WebGLRenderTarget(1024,1024,{type:THREE.HalfFloatType,samples:4});BA.boyAyna.value=this.rt.texture;this.k=new THREE.PerspectiveCamera;this.b=new THREE.Vector3;this.v=new THREE.Vector4;this.d=new THREE.Vector4;this.q=new THREE.Vector4;this.kirp=new THREE.Matrix4}ciz(r,sahne,kamera,aynalar,z,once,sonra){const k=this.k,v=this.v;BA.boyAynaVar.value=0;if(!aynalar.length||kamera.position.z<z+.05)return false;kamera.updateMatrixWorld();kamera.getWorldDirection(this.b);this.b.z*=-1;k.position.copy(kamera.position);k.position.z=2*z-k.position.z;k.up.set(0,1,0);k.lookAt(this.b.add(k.position));k.updateMatrixWorld();k.projectionMatrix.copy(kamera.projectionMatrix);const m=BA.boyAynaM.value.multiplyMatrices(k.projectionMatrix,k.matrixWorldInverse);let sol=1,sag=-1,alt=1,ust=-1;for(const a of aynalar){let l=1,g=-1,b=1,t=-1,arka=0;for(const x of[a.x0,a.x1])for(const y of[a.y0,a.y1]){v.set(x,y,z,1).applyMatrix4(m);if(v.w<.05){arka++;continue}const X=v.x/v.w,Y=v.y/v.w;l=Math.min(l,X);g=Math.max(g,X);b=Math.min(b,Y);t=Math.max(t,Y)}if(arka===4)continue;if(arka){l=b=-1;g=t=1}l=Math.max(-1,l);g=Math.min(1,g);b=Math.max(-1,b);t=Math.min(1,t);if(g-l<.02||t-b<.02)continue;sol=Math.min(sol,l);sag=Math.max(sag,g);alt=Math.min(alt,b);ust=Math.max(ust,t)}if(sag<=sol||ust<=alt)return false;const pay=.01;sol-=pay;sag+=pay;alt-=pay;ust+=pay;const sx=2/(sag-sol),sy=2/(ust-alt);k.projectionMatrix.premultiply(this.kirp.set(sx,0,0,-sx*(sag+sol)/2,0,sy,0,-sy*(ust+alt)/2,0,0,1,0,0,0,0,1));const p=k.projectionMatrix.elements,d=this.d.set(0,0,1,-(z+.02)).applyMatrix4(this.kirp.copy(k.matrixWorld).transpose()),q=this.q;q.set((Math.sign(d.x)+p[8])/p[0],(Math.sign(d.y)+p[9])/p[5],-1,(1+p[10])/p[14]);d.multiplyScalar(2/d.dot(q));p[2]=d.x;p[6]=d.y;p[10]=d.z+1;p[14]=d.w;k.projectionMatrixInverse.copy(k.projectionMatrix).invert();m.multiplyMatrices(k.projectionMatrix,k.matrixWorldInverse);const eski=r.getRenderTarget(),zemin=U.izAynaVar.value;U.izAynaVar.value=0;once();r.setRenderTarget(this.rt);r.clear();r.render(sahne,k);r.setRenderTarget(eski);sonra();U.izAynaVar.value=zemin;BA.boyAynaVar.value=1;return true}kapat(){BA.boyAynaVar.value=0}}
