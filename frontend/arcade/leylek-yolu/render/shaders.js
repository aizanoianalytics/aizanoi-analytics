// All positions reach the GPU relative to the camera (uCam is subtracted first).
const COMMON = `
  uniform mat4 uVP;
  uniform vec3 uCam;
  uniform float uTime;
`;
const LIGHT = `
  uniform vec3 uSun, uSunCol, uAmb, uSkyTop, uSkyMid, uSkyLow, uFogCol;
  uniform float uDusk;
  vec3 skyColor(vec3 d){
    float h = clamp(d.y, -0.2, 1.0);
    vec3 c = mix(uSkyLow, uSkyMid, smoothstep(-0.02, 0.17, h));
    c = mix(c, uSkyTop, smoothstep(0.12, 0.62, h));
    float s = max(dot(normalize(d), uSun), 0.0);
    c += uSunCol * (pow(s, 10.0) * 0.16 + pow(s, 90.0) * 0.18);
    return c;
  }
  vec3 haze(vec3 c, vec3 rel, float amount){
    float d = length(rel);
    float f = 1.0 - exp(-pow(d / 5200.0, 1.5) * amount);
    vec3 dir = rel / max(d, 1.0);
    return mix(c, skyColor(vec3(dir.x, max(dir.y, 0.015), dir.z)), clamp(f, 0.0, 1.0));
  }
  vec3 toon(vec3 albedo, vec3 n, float shade){
    float l = dot(n, uSun);
    float band = smoothstep(-0.12, 0.1, l) * 0.55 + smoothstep(0.24, 0.52, l) * 0.45;
    return albedo * (uAmb + uSunCol * band * shade);
  }
`;
const HASH = `
  float h11(float p){ p = fract(p * 0.1031); p *= p + 33.33; return fract(p * (p + p)); }
  float h21(vec2 p){
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  vec2 h22(vec2 p){
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.xx + q.yz) * q.zy);
  }
  float vn(vec2 p){
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.0-2.0*f);
    return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y);
  }
`;
const CLOUDS = `
  uniform vec4 uShade[12];
  float cloudShade(vec2 p){
    float s = 0.0;
    for (int i = 0; i < 12; i++) {
      vec4 c = uShade[i];
      if (c.z <= 0.0) break;
      s = max(s, 1.0 - smoothstep(0.72, 1.0, distance(p, c.xy) / c.z));
    }
    return 1.0 - s * 0.3;
  }
`;

export const SKY = {
  vs: `
  out vec2 v;
  void main(){
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    v = p * 2.0 - 1.0;
    gl_Position = vec4(v, 0.99999, 1.0);
  }
`,
  fs: `  in vec2 v; layout(location=0) out vec4 o; uniform mat4 uInv; uniform float uTime, uNight, uBow; ${LIGHT} ${HASH}
  // Far ranges, one behind the other, paler with distance.
  float range(vec2 a, float k, float seed){
    vec2 p = a * k + seed;
    return vn(p) * 0.6 + vn(p * 2.7) * 0.28 + vn(p * 7.0) * 0.12;
  }
  void main(){
    vec4 q = uInv * vec4(v, 1.0, 1.0); vec3 d = normalize(q.xyz / q.w);
    vec3 c = skyColor(d);
    // Gold-leaf flecks, denser near the light.
    vec2 g = vec2(atan(d.x, -d.z) * 46.0, d.y * 58.0); vec2 id = floor(g), f = fract(g) - 0.5; vec2 r = h22(id);
    float fleck = smoothstep(0.17, 0.09, length(f - (r - 0.5) * 0.6)) * step(0.93 - uDusk * 0.12, h21(id + 7.0));
    c += fleck * mix(vec3(0.16, 0.12, 0.03), vec3(0.5, 0.42, 0.22), uDusk) * smoothstep(0.1, 0.4, d.y) *
      (0.6 + 0.4 * sin(uTime * 0.7 + r.x * 40.0));
    // Stars: small eight-pointed leaves of gold, and a crescent opposite the sun.
    if (uNight > 0.0 && d.y > 0.04) {
      vec2 sg = vec2(atan(d.x, -d.z) * 21.0, d.y * 24.0), si = floor(sg), sf = fract(sg) - 0.5;
      vec2 sr = h22(si + 31.0);
      vec2 sp = abs(sf - (sr - 0.5) * 0.7);
      float star = min(sp.x + sp.y, max(sp.x, sp.y) * 1.35);
      float w = 0.028 + sr.x * 0.05;
      c += vec3(1.0, 0.86, 0.52) * smoothstep(w, w * 0.45, star) * step(0.5, h21(si + 3.0)) * uNight *
        smoothstep(0.05, 0.22, d.y) * (0.65 + 0.35 * sin(uTime * 1.3 + sr.y * 50.0));
      vec3 md = normalize(vec3(-uSun.x + 0.25, 0.52, uSun.z * 0.3 - 0.8));
      vec3 mx = normalize(cross(vec3(0,1,0), md)), my = cross(md, mx);
      vec2 mp = vec2(dot(d, mx), dot(d, my)) * 17.0;
      if (dot(d, md) > 0.0) {
        float a0 = fwidth(mp.x) + 0.02;
        float cres = smoothstep(1.0 + a0, 1.0 - a0, length(mp)) * smoothstep(0.82 - a0, 0.82 + a0, length(mp - vec2(0.42, 0.16)));
        c = mix(c, vec3(1.0, 0.9, 0.62), cres * uNight);
        c += vec3(0.5, 0.4, 0.2) * exp(-dot(mp, mp) * 0.18) * 0.3 * uNight;
      }
    }
    // After a shower: seven painted bands.
    if (uBow > 0.0) {
      vec3 bc = normalize(vec3(uSun.x * 0.3 + 0.35, -0.42, -1.0));
      float br = acos(clamp(dot(d, bc), -1.0, 1.0));
      float bt = (br - 0.68) / 0.085;
      if (bt > 0.0 && bt < 1.0) {
        float bi = floor(bt * 7.0);
        vec3 bow = bi < 1.0 ? vec3(0.42, 0.28, 0.62) : bi < 2.0 ? vec3(0.2, 0.34, 0.72) : bi < 3.0 ?
          vec3(0.14, 0.58, 0.68) : bi < 4.0 ? vec3(0.32, 0.66, 0.36) : bi < 5.0 ? vec3(0.96, 0.82, 0.32) :
          bi < 6.0 ? vec3(0.95, 0.55, 0.24) : vec3(0.84, 0.26, 0.2);
        float seam = smoothstep(0.0, 0.12, bt) * smoothstep(1.0, 0.88, bt);
        c = mix(c, bow, uBow * 0.5 * seam * smoothstep(-0.02, 0.1, d.y));
      }
    }
    // The sun as an illuminated medallion.
    vec3 s = uSun; vec3 rx = normalize(cross(vec3(0,1,0), s)), ry = cross(s, rx);
    vec2 m = vec2(dot(d, rx), dot(d, ry)) / max(dot(d, s), 0.001) * 15.0;
    if (dot(d, s) > 0.0) {
      float r2 = length(m), a = atan(m.y, m.x);
      float aa = fwidth(r2) * 1.2;
      float petals = 1.26 + 0.13 * abs(sin(a * 8.0));
      float rays = 1.66 + 0.5 * pow(abs(sin(a * 8.0 + 1.57)), 6.0);
      vec3 gold = mix(vec3(1.0, 0.86, 0.5), vec3(1.0, 0.62, 0.32), uDusk);
      c = mix(c, gold * 0.98, (1.0 - smoothstep(rays - aa, rays + aa, r2)) * step(petals, r2) * 0.38);
      c = mix(c, gold, 1.0 - smoothstep(petals - aa, petals + aa, r2));
      c = mix(c, vec3(1.0, 0.97, 0.86), 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r2));
      float ring = abs(r2 - 1.12);
      c = mix(c, vec3(0.78, 0.4, 0.22), (1.0 - smoothstep(0.02, 0.02 + aa, ring)) * 0.75);
    }
    // Mountains beyond the edge of the map.
    vec2 az = normalize(d.xz);
    vec3 far = skyColor(vec3(d.x, 0.02, d.z));
    vec3 cold = mix(vec3(0.42, 0.52, 0.7), vec3(0.5, 0.27, 0.46), uDusk) * (uAmb + uSunCol * 0.55);
    float w1 = fwidth(d.y) * 1.3;
    float m1 = 0.012 + range(az, 3.2, 20.0) * 0.092, m2 = 0.004 + range(az, 4.6, 57.0) * 0.062;
    float k1 = smoothstep(m1 + w1, m1 - w1, d.y), k2 = smoothstep(m2 + w1, m2 - w1, d.y);
    c = mix(c, mix(far, cold, 0.42 + 0.16 * smoothstep(0.02, 0.1, d.y)), k1);
    c = mix(c, vec3(1.0, 0.97, 0.94) * (uAmb + uSunCol * 0.7), k1 * smoothstep(0.0, 0.004, d.y - 0.062 - 0.016 * vn(az * 60.0)) * 0.6);
    c = mix(c, mix(far, cold, 0.62), k2);
    c = mix(c, far, smoothstep(0.03, -0.01, d.y) * 0.85);
    o = vec4(c, 1.0);
  }`,
};

const FETCH = `
  uniform sampler2D uH0, uH1;
  const float T0 = 7.0, T1 = 36.0; const int N = 512;
  float h0(ivec2 i){ return texelFetch(uH0, i & (N - 1), 0).r; }
  float h1(ivec2 i){ return texelFetch(uH1, i & (N - 1), 0).r; }
  float bil0(vec2 w){
    vec2 q = w / T0;
    ivec2 i = ivec2(floor(q));
    vec2 f = q - floor(q);
    return mix(mix(h0(i), h0(i + ivec2(1,0)), f.x), mix(h0(i + ivec2(0,1)), h0(i + ivec2(1,1)), f.x), f.y);
  }
  float bil1(vec2 w){
    vec2 q = w / T1;
    ivec2 i = ivec2(floor(q));
    vec2 f = q - floor(q);
    return mix(mix(h1(i), h1(i + ivec2(1,0)), f.x), mix(h1(i + ivec2(0,1)), h1(i + ivec2(1,1)), f.x), f.y);
  }
  float farMix(vec2 w){ return smoothstep(1050.0, 1300.0, max(abs(w.x - uCam.x), abs(w.y - uCam.z))); }
  float ground(vec2 w){
    float k = farMix(w);
    float a = k < 1.0 ? bil0(w) : 0.0;
    float b = k > 0.0 ? bil1(w) : 0.0;
    return mix(a, b, k);
  }
`;

export const TERRAIN = {
  vs: `${COMMON} ${FETCH}
  // cell, centre x, centre z, half extent
  layout(location=0) in vec2 aG; uniform vec4 uLevel;
  out vec3 vW; out vec3 vRel;
  void main(){
    vec2 w = aG * uLevel.x + uLevel.yz;
    vec2 e = abs(w - uLevel.yz) / uLevel.w;
    float morph = smoothstep(0.74, 0.96, max(e.x, e.y));
    vec2 odd = fract(aG * 0.5) * 2.0;
    w -= odd * uLevel.x * morph;
    float h = ground(w);
    vW = vec3(w.x, h, w.y); vRel = vW - uCam;
    gl_Position = uVP * vec4(vRel, 1.0);
  }`,
  fs: `${COMMON.replace('uniform mat4 uVP;', '')} ${LIGHT} ${HASH} ${CLOUDS}
  in vec3 vW; in vec3 vRel; layout(location=0) out vec4 o;
  uniform sampler2D uC0, uC1, uN0, uN1; uniform vec4 uHole; uniform float uDetail;
  const float T0 = 7.0, T1 = 36.0;
  float isField(ivec2 i, out float delta){
    int q = int(texelFetch(uC0, i & 511, 0).a * 255.0 / 16.0 + 0.5);
    delta = q == 7 ? 1.0 : 0.0;
    return q == 1 || q == 7 ? 1.0 : 0.0;
  }
  // Patchwork of plots, drawn at screen resolution with hedges and furrows.
  vec4 plots(vec2 p){
    vec2 q = p / T0; ivec2 i = ivec2(floor(q)); vec2 f = fract(q); float da, db, dc, dd;
    float a = isField(i, da), b = isField(i + ivec2(1,0), db), c = isField(i + ivec2(0,1), dc), d =
      isField(i + ivec2(1,1), dd);
    float w = mix(mix(a, b, f.x), mix(c, d, f.x), f.y); if (w < 0.05) return vec4(0.0);
    float delta = max(max(da, db), max(dc, dd));
    vec2 wp = p + (vec2(vn(p / 130.0), vn(p / 130.0 + 40.0)) - 0.5) * 34.0;
    vec2 reg = floor(wp / 640.0);
    float ang = (h21(reg + 3.0) - 0.5) * 1.1;
    mat2 r = mat2(cos(ang), sin(ang), -sin(ang), cos(ang));
    vec2 g = r * wp;
    g.x /= 92.0;
    float col = floor(g.x);
    g.y = g.y / 58.0 + h11(col + 5.0) * 0.9;
    float row = floor(g.y);
    vec2 id = vec2(col, row) + reg * 17.0;
    vec2 cf = vec2(g.x - col, g.y - row);
    vec2 ed = min(cf, 1.0 - cf) * vec2(92.0, 58.0);
    vec2 rg = fract(wp / 640.0);
    vec2 re = min(rg, 1.0 - rg) * 640.0;
    float edge = min(min(ed.x, ed.y), min(re.x, re.y));
    float h = h21(id + 1.3), h2 = h21(id + 8.1); int n = int(h * 10.0);
    vec3 crop = n == 0 ? vec3(0.9, 0.74, 0.36) : n == 1 ? vec3(0.76, 0.78, 0.4) : n == 2 ?
      vec3(0.55, 0.69, 0.4) : n == 3 ? vec3(0.8, 0.55, 0.36) : n == 4 ? vec3(0.89, 0.68, 0.32) : n == 5 ?
      vec3(0.66, 0.74, 0.5) : n == 6 ? vec3(0.84, 0.75, 0.55) : n == 7 ? vec3(0.75, 0.4, 0.33) : n == 8 ?
      vec3(0.62, 0.68, 0.36) : vec3(0.93, 0.84, 0.62);
    if (delta > 0.5) crop = mix(crop, n % 2 == 0 ? vec3(0.47, 0.66, 0.4) : vec3(0.62, 0.74, 0.42), 0.72);
    crop *= 0.94 + h2 * 0.1; crop *= crop;
    float px = max(fwidth(p.x), fwidth(p.y));
    float u = (h2 < 0.5 ? cf.x * 92.0 : cf.y * 58.0) + sin((h2 < 0.5 ? cf.y * 58.0 : cf.x * 92.0) * 0.09) * 0.9;
    float fr = abs(fract(u / 5.2) - 0.5) * 5.2;
    float vis = (1.0 - smoothstep(0.45, 1.5, px)) * uDetail;
    if (h2 < 0.82) crop = mix(crop, crop * 0.7, (1.0 - smoothstep(0.4, 0.9 + px, fr)) * vis);
    else {
      vec2 dv = fract(vec2(cf.x * 92.0, cf.y * 58.0) / 5.4) - 0.5;
      crop = mix(crop, vec3(0.16, 0.3, 0.16), (1.0 - smoothstep(0.2, 0.3 + px * 0.1, length(dv))) * vis);
    }
    float hedge = 1.0 - smoothstep(1.3, 2.2 + px * 1.2, edge);
    crop = mix(crop, vec3(0.13, 0.17, 0.09), hedge * 0.62 * (1.0 - smoothstep(6.0, 20.0, px)));
    return vec4(mix(crop, vec3(0.6, 0.55, 0.27), smoothstep(16.0, 46.0, px)), smoothstep(0.4, 0.6, w));
  }
  void main(){
    vec2 p = vW.xz;
    if (abs(p.x - uHole.x) < uHole.z && abs(p.y - uHole.y) < uHole.z) discard;
    if (vW.y < -3.0) discard;
    float k = smoothstep(1050.0, 1300.0, max(abs(vRel.x), abs(vRel.z)));
    vec4 c0 = vec4(0.0), c1 = c0, n0 = c0, n1 = c0;
    if (k < 1.0) { vec2 q = (p / T0 + 0.5) / 512.0; c0 = textureLod(uC0, q, 0.0); n0 = textureLod(uN0, q, 0.0); }
    if (k > 0.0) { vec2 q = (p / T1 + 0.5) / 512.0; c1 = textureLod(uC1, q, 0.0); n1 = textureLod(uN1, q, 0.0); }
    // stored as square root of linear-ish pigment
    vec3 base = mix(c0.rgb, c1.rgb, k); base *= base;
    vec4 ns = mix(n0, n1, k);
    vec2 nn = ns.xy * 2.0 - 1.0; vec3 n = normalize(vec3(nn.x, sqrt(max(0.02, 1.0 - dot(nn, nn))), nn.y));
    float crease = ns.z;
    float px = length(vec2(fwidth(p.x), fwidth(p.y)));
    vec2 jit = (h22(floor(p / 3.0)) - 0.5) * 3.0;
    int pat = int(texelFetch(uC0, ivec2(floor((p + jit) / T0 + 0.5)) & 511, 0).a * 255.0 / 16.0 + 0.5);
    vec4 plot = k < 1.0 ? plots(p) : vec4(0.0);
    vec3 ink = vec3(0.25, 0.17, 0.2);
    if (plot.a > 0.0 && k < 1.0) {
      base = mix(base, plot.rgb, plot.a * (1.0 - k));
      if (plot.a < 0.5 && (pat == 1 || pat == 7)) pat = 9;
    }
    // Pigment never dries evenly.
    float wash = vn(p / 55.0) * 0.6 + vn(p / 17.0) * 0.4;
    base *= 0.93 + wash * 0.13;
    float near = (1.0 - k) * uDetail;
    // Wind walking over grass and wheat.
    if (near > 0.0 && (pat <= 1 || pat == 6 || pat == 7 || pat == 9)) {
      float gust = vn(p / 74.0 - vec2(uTime * 0.16, uTime * 0.23)) * 0.65 + vn(p / 21.0 - uTime * 0.5) * 0.35;
      base *= 1.0 + (smoothstep(0.52, 0.74, gust) * 0.13 - 0.02) * near * smoothstep(0.2, 3.0, vW.y);
    }
    if (near > 0.0) {
      if (pat == 5 || (pat == 2 && n.y > 0.9)) {
        // Wind-blown drifts: small brushed arcs, the way snow is hatched on the page.
        vec2 q = p / 15.0;
        q.x += step(1.0, mod(floor(q.y), 2.0)) * 0.5;
        vec2 id = floor(q), g = fract(q) - 0.5 - (h22(id) - 0.5) * 0.35;
        float arc = abs(length(g * vec2(1.0, 1.7) + vec2(0.0, 0.34)) - 0.4);
        float w = fwidth(q.y);
        float drift = (1.0 - smoothstep(0.018, 0.04 + w, arc)) * step(0.0, g.y) * step(h21(id + 5.0), 0.55);
        base = mix(base, base * vec3(0.5, 0.55, 0.78), drift * near * (1.0 - smoothstep(0.08, 0.3, w)) * (pat == 5 ? 0.55 : 0.4 * smoothstep(0.9, 0.97, n.y)));
      }
      if (pat == 0 || pat == 6) {
        // Tufts keep their size on the page: farther hills get bigger ones.
        float oct = max(0.0, log2(px * 0.62));
        float lv = min(floor(oct), 3.0);
        float ft = clamp(oct - lv, 0.0, 1.0);
        float cs = (pat == 6 ? 17.0 : 25.0) * exp2(lv);
        float vis = near * smoothstep(0.0, 0.18, lv > 0.0 ? ft : 1.0) * (1.0 - smoothstep(0.72, 1.0, ft)) *
          (pat == 6 ? 1.0 : 1.0 - lv * 0.2) * smoothstep(0.012, 0.05, px);
        if (vis > 0.0) {
          vec2 q = p / cs, id = floor(q); vec2 r = h22(id); vec2 f = (fract(q) - 0.5 - (r - 0.5) * 0.45) * cs;
          if (h21(id + 3.7) < (pat == 6 ? 0.85 : 0.5)) {
            float s = (0.8 + r.x * 0.5) * exp2(lv); f /= s;
            float leaf = 1e3;
            for (int i = -1; i <= 1; i++) {
              float a = float(i) * 0.62;
              vec2 g = mat2(cos(a), sin(a), -sin(a), cos(a)) * (f + vec2(0.0, -2.2));
              g.y = -g.y - 0.0;
              leaf = min(leaf, max(abs(g.x) - 0.75 * (1.0 - abs(g.y - 2.4) / 2.7), abs(g.y - 2.4) - 2.6));
            }
            float a = fwidth(leaf) + 0.05;
            vec3 leafCol = pat == 6 ? base * 0.62 : mix(vec3(0.2, 0.37, 0.27), base * 0.55, 0.35);
            base = mix(base, leafCol, (1.0 - smoothstep(-a, a, leaf)) * vis * 0.8);
            if (pat == 0 && r.y > 0.35) {
              vec3 fc = r.y > 0.8 ? vec3(0.95, 0.93, 0.85) : r.y > 0.58 ? vec3(0.8, 0.22, 0.17) :
                vec3(0.23, 0.32, 0.62);
              float dotd = length(f - vec2(0.0, -3.4)) - 1.05; float b = fwidth(dotd) + 0.05;
              base = mix(base, fc, (1.0 - smoothstep(-b, b, dotd)) * vis);
            }
          }
        }
      } else if (pat == 2) {
        float u = vW.y / 5.5 + vn(p / 23.0) * 1.7;
        float f = abs(fract(u) - 0.5);
        float vis = near * (1.0 - smoothstep(0.15, 0.5, fwidth(u))) * smoothstep(0.98, 0.86, n.y);
        base = mix(base, base * 0.68, (1.0 - smoothstep(0.03, 0.12, f)) * vis);
      } else if (pat == 3) {
        float u = (p.y + p.x * 0.35) / 7.0 + vn(p / 40.0) * 2.6;
        float f = abs(fract(u) - 0.5);
        float vis = near * (1.0 - smoothstep(0.16, 0.5, fwidth(u)));
        base = mix(base, base * 0.8, (1.0 - smoothstep(0.03, 0.13, f)) * vis);
      } else if (pat == 4) {
        vec2 q = p / 27.0, id = floor(q), f = fract(q); float d1 = 9.0, d2 = 9.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 g = vec2(x, y);
          float d = length(g + h22(id + g) * 0.8 - f);
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else d2 = min(d2, d);
        }
        float vis = near * (1.0 - smoothstep(0.6, 3.4, px));
        base = mix(base, vec3(0.78, 0.52, 0.52), (1.0 - smoothstep(0.03, 0.075 + px * 0.02, d2 - d1)) * vis *
          0.75);
      } else if (pat == 5) {
        float u = (p.x - p.y) / 13.0 + vn(p / 30.0) * 3.0;
        float f = abs(fract(u) - 0.5);
        float vis = near * (1.0 - smoothstep(0.15, 0.5, fwidth(u))) * step(0.55, vn(p / 60.0));
        base = mix(base, vec3(0.55, 0.62, 0.78), (1.0 - smoothstep(0.02, 0.1, f)) * vis * 0.6);
      } else if (pat == 8) {
        vec2 q = p / 7.0;
        q.x += step(1.0, mod(q.y, 2.0)) * 0.5;
        vec2 f = abs(fract(q) - 0.5);
        float vis = near * (1.0 - smoothstep(0.5, 2.5, px));
        base = mix(base, base * 0.76, smoothstep(0.42, 0.48, max(f.x, f.y)) * vis);
      }
    }
    float shade = cloudShade(p);
    vec3 c = toon(base, n, shade);
    // Mounds are lined where they overlap and warm toward their crown.
    c = mix(c, ink * (uAmb + uSunCol * 0.4), smoothstep(0.35, 0.95, crease) * 0.62);
    c += base * uSunCol * 0.09 * smoothstep(0.9, 1.0, n.y) * shade;
    // Wet edge.
    c *= mix(0.78, 1.0, smoothstep(0.0, 2.2, vW.y));
    o = vec4(haze(c, vRel, 1.0), 1.0);
  }`,
};

export const WATER = {
  vs: `${COMMON} layout(location=0) in vec2 aG; uniform vec4 uLevel; out vec3 vW, vRel;
  void main(){
    vec2 w = aG * uLevel.x + uLevel.yz;
    vW = vec3(w.x, 0.0, w.y);
    vRel = vW - uCam;
    gl_Position = uVP * vec4(vRel, 1.0);
  }`,
  fs: `${COMMON.replace('uniform mat4 uVP;', '')} ${LIGHT} ${HASH} ${CLOUDS} ${FETCH}
  in vec3 vW, vRel; layout(location=0) out vec4 o; uniform float uDetail, uMilk;
  // Overlapping scales, the way a potter draws a river.
  float scales(vec2 p, float r){
    float best = -1.0; float row = floor(p.y / (r * 0.5));
    for (int j = 1; j >= -2; j--) {
      float y = row + float(j);
      float off = mod(y, 2.0) * r;
      float cx = (floor((p.x - off) / (2.0 * r)) + 0.5) * 2.0 * r + off;
      vec2 d = p - vec2(cx, y * r * 0.5);
      float l = length(d);
      if (l < r && d.y < r) {
        best = l / r;
        break;
      }
    }
    return best;
  }
  void main(){
    vec2 p = vW.xz; float depth = -ground(p);
    if (depth < -0.6) discard;
    float px = length(vec2(fwidth(p.x), fwidth(p.y)));
    vec3 deep = mix(vec3(0.065, 0.2, 0.47), vec3(0.2, 0.17, 0.42), uDusk * 0.7), shal =
      mix(vec3(0.15, 0.56, 0.6), vec3(0.62, 0.42, 0.47), uDusk * 0.6);
    vec3 c = mix(shal, deep, smoothstep(0.5, 11.0, depth));
    float drift = sin(uTime * 0.35 + p.y * 0.01) * 1.6;
    float s = scales(p + vec2(drift, uTime * 1.1), 15.0);
    float vis = 1.0 - smoothstep(0.7, 3.2, px);
    float arcs = 0.0;
    for (int i = 0; i < 3; i++) {
      float t = 0.96 - float(i) * 0.24;
      arcs = max(arcs, 1.0 - smoothstep(0.02 + px * 0.035, 0.05 + px * 0.075, abs(s - t)));
    }
    vec3 lineCol = mix(vec3(0.72, 0.87, 0.9), vec3(1.0, 0.8, 0.62), uDusk);
    c = mix(c, lineCol, arcs * vis * 0.5 * uDetail + (1.0 - vis) * 0.1);
    // Shore rings.
    float ring = abs(fract(depth * 0.55 - uTime * 0.16) - 0.5); float near = 1.0 - smoothstep(1.0, 5.0, depth);
    c = mix(c, vec3(0.97, 0.96, 0.9), smoothstep(0.38, 0.46, ring) * near * 0.7 *
      (1.0 - smoothstep(2.0, 8.0, px)));
    c = mix(c, vec3(0.98, 0.95, 0.86), 1.0 - smoothstep(0.0, 0.55, depth));
    c = mix(c, vec3(0.97, 0.95, 0.9) - arcs * vis * 0.16, uMilk);
    c *= (uAmb + uSunCol * 0.92 * cloudShade(p));
    // Low angles hold the sky.
    vec3 vd = normalize(vRel);
    float fres = pow(1.0 - clamp(-vd.y, 0.0, 1.0), 3.0);
    c = mix(c, skyColor(vec3(vd.x, 0.1 + 0.3 * -vd.y, vd.z)) * 0.92, fres * 0.55 * smoothstep(0.2, 2.0, depth) * (1.0 - uMilk));
    // Light path.
    vec3 d = normalize(vRel); vec3 h = normalize(uSun - d); float g = pow(max(h.y, 0.0), 160.0);
    vec2 q = floor(p / 5.0); float tw = step(0.62, h21(q + floor(uTime * 2.5 + h21(q) * 7.0)));
    c += uSunCol * g * (0.3 + tw * 0.9) * mix(vec3(1.0, 0.9, 0.65), vec3(1.0, 0.6, 0.35), uDusk);
    o = vec4(haze(c, vRel, 1.0), 1.0);
  }`,
};

/** Trees and other scattered plants. */
export const PLANTS = {
  vs: `${COMMON} layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aC;
  layout(location=4) in vec4 iP;
  layout(location=5) in vec4 iC;
  out vec3 vN, vC, vRel, vL;
  out float vK;
  uniform float uRange;
  void main(){
    vec3 rel = iP.xyz - uCam; float d = length(rel.xz);
    float grow = 1.0 - smoothstep(uRange * 0.8, uRange, d);
    float s = iP.w * grow, a = iC.w * 6.283; mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
    vec3 q = aP; q.xz = r * q.xz; q.x += sin(uTime * 1.3 + iP.x) * 0.02 * q.y * q.y * 0.06;
    vN = aN; vN.xz = r * vN.xz; vL = aP; vK = aC.w; vC = mix(aC.rgb, aC.rgb * iC.rgb * 1.6, aC.w);
    vRel = rel + q * s; gl_Position = uVP * vec4(vRel, 1.0);
  }`,
  fs: `${LIGHT} ${HASH} in vec3 vN, vC, vRel, vL; in float vK; layout(location=0) out vec4 o;
  void main(){
    vec3 n = normalize(vN); vec3 c = vC * vC;
    // brushed leaves
    if (vK > 0.5) {
      vec2 g = vec2(atan(vL.z, vL.x) * 3.2, vL.y * 1.15);
      g.x += mod(floor(g.y), 2.0) * 0.5;
      vec2 f = fract(g) - 0.5;
      float px = fwidth(g.y) + 0.001;
      float leaf = 1.0 - smoothstep(0.2, 0.32, length(f * vec2(1.0, 1.5)));
      c *= 1.0 + leaf * 0.3 * (1.0 - smoothstep(0.2, 0.7, px)) - 0.08;
    }
    o = vec4(haze(toon(c, n, 1.0), vRel, 1.0), 1.0);
  }`,
};

/** Buildings, boats and other solid things with baked vertex colours. */
export const SOLID = {
  vs: `${COMMON} layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aC;
  uniform vec4 uAt; uniform vec4 uSpin; out vec3 vN, vC, vRel;
  void main(){
    vec3 p = aP, n = aN;
    if (aC.w > 0.5) {
      p -= vec3(0.0, uSpin.x, 0.0);
      float c = cos(uSpin.w), s = sin(uSpin.w);
      mat2 m = mat2(c, s, -s, c);
      p.xy = m * p.xy;
      n.xy = m * n.xy;
      p += vec3(0.0, uSpin.x, 0.0);
    }
    float c = cos(uAt.w), s = sin(uAt.w); mat2 r = mat2(c, s, -s, c); p.xz = r * p.xz; n.xz = r * n.xz;
    vN = n; vC = aC.rgb; vRel = p + uAt.xyz - uCam; gl_Position = uVP * vec4(vRel, 1.0);
  }`,
  fs: `${LIGHT} in vec3 vN, vC, vRel; layout(location=0) out vec4 o; uniform float uGlow;
  void main(){ vec3 c = vC * vC; o = vec4(haze(toon(c, normalize(vN), 1.0) + c * uGlow, vRel, 1.0), 1.0); }`,
};

const BIRD_BODY = `
  // colour.w: span along the wing
  layout(location=0) in vec3 aP;
  layout(location=1) in vec3 aN;
  layout(location=2) in vec4 aC;
  // pos+scale, yaw pitch bank phase, amp kind tint tuck
  layout(location=4) in vec4 iP;
  layout(location=5) in vec4 iR;
  layout(location=6) in vec4 iF;
  vec3 pose(out vec3 n){
    vec3 p = aP; n = aN; float u = aC.w, side = sign(aP.x);
    if (u > 0.0) {
      float beat = sin(iR.w - u * 0.95), amp = iF.x;
      float slope = amp * (0.42 + 0.5 * u) * beat + (1.0 - amp) * (0.05 + 0.2 * u * u) + 0.03;
      float lift = amp * u * (0.42 + 0.26 * u) * beat + (1.0 - amp) * (0.05 * u + 0.085 * u * u);
      p.y += lift * 1.12;
      p.x *= 1.0 - 0.13 * slope * slope * 4.0 - iF.w * 0.35 * u;
      p.z += amp * 0.1 * u * cos(iR.w - u) + iF.w * u * 0.42;
      n = normalize(n + vec3(-side * slope * 1.3, 0.0, 0.0));
    } else p.y -= iF.x * sin(iR.w) * 0.055;
    float c = cos(iR.z), s = sin(iR.z);
    p.xy = vec2(c * p.x + s * p.y, -s * p.x + c * p.y);
    n.xy = vec2(c * n.x + s * n.y, -s * n.x + c * n.y);
    c = cos(iR.y);
    s = sin(iR.y);
    p.yz = vec2(c * p.y - s * p.z, s * p.y + c * p.z);
    n.yz = vec2(c * n.y - s * n.z, s * n.y + c * n.z);
    c = cos(iR.x);
    s = sin(iR.x);
    p.xz = vec2(c * p.x - s * p.z, s * p.x + c * p.z);
    n.xz = vec2(c * n.x - s * n.z, s * n.x + c * n.z);
    return p;
  }`;
export const BIRDS = {
  vs: `${COMMON} ${BIRD_BODY} out vec3 vN, vC, vRel; flat out float vGhost;
  void main(){
    vec3 n;
    vec3 p = pose(n);
    vN = n;
    vRel = p * iP.w + iP.xyz - uCam;
    vec3 eagle = vec3(0.42, 0.29, 0.22) * (0.75 + 0.5 * aC.r);
    vGhost = iF.y > 2.5 && iF.y < 3.5 ? 1.0 : 0.0;
    vec3 pink = mix(vec3(0.99, 0.62, 0.62), vec3(0.93, 0.3, 0.33), step(aC.r, 0.35));
    vec3 gilt = vec3(1.0, 0.78, 0.34) * (0.55 + 0.5 * aC.r);
    vC = iF.y > 3.5 ? gilt : iF.y > 2.5 ? vec3(1.0, 0.86, 0.5) : iF.y > 1.5 ? pink : iF.y > 0.5 ? mix(eagle, vec3(0.9, 0.72, 0.42), step(aC.b, 0.5) * step(0.7, aC.r)) : aC.rgb;
    vC = mix(vC, vec3(1.0, 0.78, 0.45), iF.z);
    gl_Position = uVP * vec4(vRel, 1.0); }`,
  fs: `${LIGHT} in vec3 vN, vC, vRel; flat in float vGhost; layout(location=0) out vec4 o;
  void main(){
    // The remembered flight is only half there.
    if (vGhost > 0.5 && mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0) > 0.5) discard;
    vec3 n = normalize(vN);
    if (!gl_FrontFacing) n = -n;
    vec3 c = vC * vC;
    float l = dot(n, uSun); float band = smoothstep(-0.35, 0.05, l) * 0.45 + smoothstep(0.1, 0.4, l) * 0.55;
    // light through the wing
    vec3 col = c * (uAmb * 1.1 + uSunCol * band);
    col += c * uSunCol * 0.22 * smoothstep(0.2, 0.9, -dot(normalize(vRel), -uSun)) * step(l, 0.0);
    o = vec4(haze(col, vRel, 0.6), 1.0); }`,
};
export const SHADOWS = {
  vs: `${COMMON} ${FETCH} ${BIRD_BODY} uniform vec3 uSun; out float vA;
  void main(){
    vec3 n;
    vec3 p = pose(n) * iP.w;
    vec3 w = p + iP.xyz;
    vec2 drop = uSun.xz / max(uSun.y, 0.45);
    float g = max(0.0, ground(iP.xz - drop * 30.0));
    float agl = max(0.0, iP.y - g);
    w.xz -= drop * min(agl, 260.0);
    g = max(0.0, ground(w.xz)); w.y = g + 0.7; w.xz = mix(w.xz, w.xz + p.xz * 0.6, clamp(agl / 160.0, 0.0, 1.0));
    vA = 0.34 * (1.0 - smoothstep(60.0, 420.0, agl) * 0.75);
    vec3 rel = w - uCam;
    rel *= 0.996;
    gl_Position = uVP * vec4(rel, 1.0);
  }`,
  fs: `in float vA; layout(location=0) out vec4 o; void main(){ o = vec4(0.16, 0.1, 0.2, vA); }`,
};

/** Clouds: painted scroll puffs. */
export const PUFFS = {
  vs: `  // pos+radius, seed dark stretch fade
  ${
    COMMON
  }
  layout(location=0) in vec2 aP;
  layout(location=4) in vec4 iP;
  layout(location=5) in vec4 iQ;
  uniform vec3 uRight, uUp; out vec2 vP; out vec3 vRel; flat out vec4 vQ; out float vNear;
  void main(){
    vP = aP;
    vQ = iQ;
    vec3 rel = iP.xyz - uCam;
    vec2 q = aP * iP.w * vec2(iQ.z, 1.0);
    vRel = rel + uRight * q.x + uUp * q.y;
    vNear = smoothstep(iP.w * 0.6, iP.w * 2.4, length(rel));
    gl_Position = uVP * vec4(vRel, 1.0);
  }`,
  fs: `${
    LIGHT
  }
  in vec2 vP;
  in vec3 vRel;
  flat in vec4 vQ;
  in float vNear;
  layout(location=0) out vec4 o;
  uniform float uTime;
  void main(){
    vec2 p = vP; float flip = vQ.x > 0.5 ? 1.0 : -1.0; p.x *= flip;
    float r = length(p), a = atan(p.y, p.x);
    float edge = 1.0 - 0.035 * abs(sin(a * 4.0 + vQ.x * 20.0));
    float w = fwidth(r) + 0.002;
    float cover = 1.0 - smoothstep(edge - w, edge, r);
    if (vNear * vQ.w < 1.0) {
      float d = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
      if (d > vNear * vQ.w) discard;
    }
    if (cover < 0.5) discard;
    vec3 lit = mix(vec3(1.0, 0.985, 0.95), vec3(1.0, 0.86, 0.7), uDusk), low =
      mix(vec3(0.72, 0.8, 0.88), vec3(0.74, 0.5, 0.62), uDusk);
    lit = mix(lit, vec3(0.44, 0.46, 0.6), vQ.y); low = mix(low, vec3(0.2, 0.21, 0.36), vQ.y);
    float up = p.y * 0.62 + dot(vec2(p.x * flip, 0.0), vec2(0.18, 0.0)) + 0.42;
    vec3 c = mix(low, lit, smoothstep(0.02, 0.2, up) * 0.45 + smoothstep(0.42, 0.62, up) * 0.55);
    // One brushed curl inside every puff.
    float t = a / 6.28318 + 0.5;
    float turn = (r - 0.1) / 0.62;
    float sp = abs(fract(turn * 1.45 - t + 0.15) - 0.5);
    float curl = (1.0 - smoothstep(0.035, 0.035 + w * 1.7, sp * 0.43)) * step(0.13, r) *
      (1.0 - smoothstep(0.66, 0.74, r)) * smoothstep(1.15, 0.5, turn);
    vec3 inkc = mix(vec3(0.36, 0.5, 0.68), vec3(0.62, 0.3, 0.42), uDusk);
    inkc = mix(inkc, vec3(0.75, 0.75, 0.88), vQ.y);
    c = mix(c, inkc, curl * 0.5 * (1.0 - smoothstep(0.02, 0.1, w)));
    c = mix(c, inkc * 0.8, smoothstep(edge - 0.075 - w, edge - 0.055, r) * 0.55);
    c *= uAmb * 0.62 + uSunCol * 0.72;
    o = vec4(haze(c, vRel, 0.72), 1.0);
  }`,
};

/** Rising air: gilded ribbons turning up a column, with drifting leaf. */
export const LIFT = {
  vs: `  // strand, along 0..1, side
  ${COMMON} layout(location=0) in vec3 aP;
  // x ground z radius | top spin phase alpha | lean x z, devil, heat
  layout(location=4) in vec4 iA;
  layout(location=5) in vec4 iB;
  layout(location=6) in vec4 iC;
  out float vT, vS, vA, vD, vO; out vec3 vRel;
  void main(){
    float t = aP.y, turns = iC.z > 0.5 ? 5.0 : 2.6; float ph = aP.x * 1.2566 + iB.z;
    float rise = t; float h = iA.y + 6.0 + (iB.x - iA.y - 10.0) * rise;
    float r = iA.w * (0.38 + 0.12 * sin(aP.x * 2.4) + (iC.z > 0.5 ? rise * 0.4 : 0.1 * rise));
    float ang = ph + iB.y * (t * turns * 6.283 + uTime * (iC.z > 0.5 ? 1.6 : 0.42));
    float lean = (h - iA.y) * 0.05;
    vec3 c = vec3(iA.x + cos(ang) * r + iC.x * lean, h, iA.z + sin(ang) * r + iC.y * lean);
    float wid = (iC.z > 0.5 ? 1.5 : 1.7) * (0.35 + 0.65 * sin(3.1416 * t));
    vec3 rel = c - uCam;
    vec3 tang = normalize(vec3(-sin(ang) * iB.y, 0.55, cos(ang) * iB.y));
    vec3 side = normalize(cross(tang, normalize(rel)));
    vRel = rel + side * aP.z * wid * (1.0 + length(rel) * 0.0016);
    vT = t;
    vS = aP.z;
    vA = iB.w;
    vD = iC.z;
    gl_Position = uVP * vec4(vRel, 1.0);
    vT = t; vO = aP.x * 0.37;
  }`,
  fs: `${LIGHT} in float vT, vS, vA, vD, vO; in vec3 vRel; layout(location=0) out vec4 o; uniform float uTime;
  void main(){
    float t = vT;
    float flow = fract((vT + vO) * 7.0 - uTime * 0.38);
    float body = smoothstep(0.0, 0.25, flow) * smoothstep(1.0, 0.45, flow);
    float ends = smoothstep(0.0, 0.08, t) ;
    float edge = 1.0 - smoothstep(0.55, 1.0, abs(vS));
    vec3 gold = mix(vec3(0.95, 0.52, 0.1), vec3(1.0, 0.8, 0.3), body);
    gold = mix(gold, vec3(0.72, 0.34, 0.16), vD * 0.7);
    gold = mix(gold, vec3(0.5, 0.2, 0.08), smoothstep(0.42, 0.8, abs(vS)) * 0.7);
    float a = edge * (0.3 + 0.7 * body) * min(1.0, vA * 1.15) * ends * smoothstep(1.0, 0.9, t);
    if (a < 0.01) discard;
    o = vec4(gold * (0.75 + 0.35 * uSunCol), a * smoothstep(18.0, 150.0, length(vRel)));
  }`,
};

/** Specks: leaf in lift, rain in storms, stars at dusk. */
export const SPECKS = {
  vs: `${COMMON} layout(location=4) in vec4 iP; layout(location=5) in vec4 iC; out vec4 vC; uniform float uPx;
  void main(){
    vec3 rel = iP.xyz - uCam;
    gl_Position = uVP * vec4(rel, 1.0);
    gl_PointSize = clamp(iP.w * uPx / max(gl_Position.w, 1.0), 1.0, 26.0);
    vC = iC;
    float d = length(rel);
    vC.a *= smoothstep(3.0, 14.0, d);
  }`,
  fs: `
  in vec4 vC;
  layout(location=0) out vec4 o;
  void main(){
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float d = abs(p.x) + abs(p.y) * 1.0;
    float a = 1.0 - smoothstep(0.6, 1.0, d);
    if (a < 0.02) discard;
    o = vec4(vC.rgb, vC.a * a);
  }
`,
};

/** Wind roads: painted bands with a running wave motif. */
export const ROADS = {
  vs: `${
    COMMON
  }
  layout(location=0) in vec3 aP;
  layout(location=1) in vec3 aT;
  layout(location=2) in vec4 aU;
  out vec2 vU;
  out vec3 vRel;
  out float vK;
  uniform float uAlpha;
  void main(){
    vec3 rel = aP - uCam;
    float w = aU.z;
    float ang = aU.w + uTime * 0.25 + aU.x * 0.01;
    vec3 s = normalize(cross(aT, vec3(0,1,0))), u = cross(s, aT);
    vec3 off = (s * cos(ang) + u * sin(ang)) * 19.0;
    vec3 wd = -s * sin(ang) + u * cos(ang);
    vRel = rel + off + wd * aU.y * w;
    vU = aU.xy;
    vK = aU.w;
    gl_Position = uVP * vec4(vRel, 1.0);
  }`,
  fs: `${
    LIGHT
  }
  in vec2 vU;
  in vec3 vRel;
  in float vK;
  layout(location=0) out vec4 o;
  uniform float uTime, uAlpha;
  uniform vec2 uEnds;
  void main(){
    float x = vU.x - uTime * 34.0; float c = fract(x / 26.0) - 0.5; float y = vU.y;
    float wave = sin(x / 26.0 * 6.283) * 0.4;
    float l = 1.0 - smoothstep(0.08, 0.17, abs(y - wave));
    float edge = smoothstep(0.78, 0.86, abs(y));
    float curl = 1.0 - smoothstep(0.03, 0.09, abs(length(vec2(c * 2.0, y + 0.1)) - 0.25));
    vec3 blue = mix(vec3(0.07, 0.42, 0.62), vec3(0.1, 0.2, 0.5), mod(floor(vK * 1.2), 2.0));
    vec3 col = mix(blue, vec3(1.0, 0.97, 0.88), max(max(l, edge), curl));
    float fade = smoothstep(0.0, 90.0, vU.x) * smoothstep(0.0, 90.0, uEnds.x - vU.x);
    float a = uAlpha * fade * smoothstep(4.0, 26.0, length(vRel)) * (1.0 - smoothstep(0.96, 1.0, abs(y)));
    if (a < 0.01) discard; o = vec4(haze(col * (0.4 + 0.65 * uSunCol), vRel, 0.6), a * 0.86);
  }`,
};

/** Camera-facing painted plates: tiles, the goal medallion. */
export const PLATES = {
  vs: `${COMMON} layout(location=0) in vec2 aP; uniform vec4 uAt; uniform vec4 uTurn; out vec2 vP; out vec3 vRel;
  uniform vec3 uRight, uUp;
  void main(){
    vP = aP;
    vec3 r = mix(vec3(cos(uTurn.x), 0.0, sin(uTurn.x)), uRight, uTurn.y), u = mix(vec3(0,1,0), uUp, uTurn.y);
    vRel = uAt.xyz - uCam + (r * aP.x + u * aP.y) * uAt.w;
    gl_Position = uVP * vec4(vRel, 1.0);
  }`,
  fs: `${
    LIGHT
  }
  in vec2 vP;
  in vec3 vRel;
  layout(location=0) out vec4 o;
  uniform float uKind, uTime, uAlpha;
  uniform sampler2D uTex;
  void main(){
    // tile
    if (uKind < 0.5) {
      vec2 q = abs(vP);
      if (max(q.x, q.y) > 1.0) discard;
      vec2 uv = vP * 0.5 + 0.5;
      if (!gl_FrontFacing) uv.x = 1.0 - uv.x;
      vec4 t = texture(uTex, vec2(uv.x, 1.0 - uv.y));
      vec3 c = t.rgb * t.rgb;
      float rim = smoothstep(0.93, 0.95, max(q.x, q.y));
      c = mix(c, vec3(1.0, 0.8, 0.4), rim);
      o = vec4(haze(c * (uAmb * 0.8 + uSunCol * 0.6) + c * 0.18, vRel, 0.5), uAlpha);
      // gilded medallion
    } else {
      float r = length(vP), a = atan(vP.y, vP.x) + uTime * 0.12; float w = fwidth(r) * 1.3;
      float outer = 0.93 - 0.06 * abs(sin(a * 9.0));
      float ring = smoothstep(outer, outer - w, r) * smoothstep(0.76 - w, 0.76, r);
      float ray = smoothstep(0.7, 0.7 - w, r) * smoothstep(0.62 - w, 0.62, r) * step(0.0, sin(a * 18.0));
      float thin = 1.0 - smoothstep(0.012, 0.012 + w, abs(r - 0.56));
      float gilt = max(max(ring, ray), thin);
      // A cobalt ground behind the gold, so the ring reads on a pale morning sky too.
      float ground = smoothstep(outer + 0.07, outer + 0.07 - w, r) * smoothstep(0.53 - w, 0.53, r) * 0.82;
      float k = max(gilt, ground);
      if (k * uAlpha < 0.02) discard;
      vec3 gold = mix(vec3(0.98, 0.68, 0.22), vec3(1.0, 0.9, 0.58), 0.5 + 0.5 * sin(a * 3.0 + uTime));
      o = vec4(mix(vec3(0.02, 0.085, 0.27), gold, gilt), k * uAlpha);
    }
  }`,
};

/** Rain curtain and lightning of a storm. */
export const RAIN = {
  vs: `${
    COMMON
  }
  layout(location=0) in vec3 aP;
  uniform vec4 uAt;
  uniform vec2 uSpan;
  out float vF;
  out vec2 vU;
  out vec3 vRel;
  out float vH;
  uniform vec4 uTint;
  void main(){
    vH = aP.y;
    float wide = uTint.a > 0.5 ? 0.62 + 0.5 * aP.y : 0.86;
    vec3 w = vec3(uAt.x + aP.x * uAt.w * wide, mix(uSpan.x, uSpan.y, aP.y), uAt.z + aP.z * uAt.w * wide);
    vU = vec2(atan(aP.z, aP.x) / 6.28318, w.y);
    vRel = w - uCam;
    vF = abs(dot(normalize(vRel.xz), aP.xz));
    gl_Position = uVP * vec4(vRel, 1.0);
  }`,
  fs: `${
    LIGHT
  }
  ${
    HASH
  }
  in float vF;
  in vec2 vU;
  in vec3 vRel;
  in float vH;
  layout(location=0) out vec4 o;
  uniform float uTime, uFlash;
  uniform vec4 uTint;
  void main(){
    float col = vU.x * 210.0;
    float id = floor(col);
    float f = fract(col) - 0.5;
    float sp = 90.0 + h11(id) * 60.0;
    float y = fract((vU.y + uTime * sp) / 46.0 + h11(id + 9.0));
    float dash = smoothstep(0.0, 0.08, y) * smoothstep(0.55, 0.3, y);
    float a = (1.0 - smoothstep(0.1, 0.32, abs(f))) * dash * 0.5 + 0.13;
    // Thins to nothing at the sides and in ragged ends below, so it never reads as a box.
    a *= smoothstep(20.0, 130.0, length(vRel)) * smoothstep(0.12, 0.85, vF) * (0.55 + 0.45 * h11(floor(col / 7.0) + 3.0));
    if (uTint.a > 0.5) {
      // Dust: slow leaning veils instead of drops.
      float turn = vU.x * 6.28318 + vH * 2.6 - uTime * 0.35;
      vec2 ring = vec2(cos(turn), sin(turn));
      float veil = vn(ring * 3.0 + vec2(0.0, vH * 5.0 - uTime * 0.3)) * 0.55 +
        vn(ring * 8.0 + vec2(vH * 9.0 - uTime * 0.7, 3.0)) * 0.3 + vn(ring * 21.0 + vec2(vH * 34.0, uTime)) * 0.15;
      a = smoothstep(0.24, 0.7, veil) * 0.7 * smoothstep(0.08, 0.8, vF) * smoothstep(20.0, 130.0, length(vRel)) *
        smoothstep(1.0, 0.62, vH + veil * 0.25);
    }
    o = vec4(haze(mix(uTint.rgb, vec3(1.0, 0.93, 0.75), uFlash * 0.7), vRel, 0.8), a); }`,
};

export const POST = {
  vs: SKY.vs,
  fs: `  in vec2 v;
  layout(location=0) out vec4 o;
  uniform sampler2D uColor, uDepth;
  uniform vec2 uTexel, uNF;
  uniform float uTime, uInk, uVig, uFlash, uGrain;
  uniform vec4 uRay;
  uniform vec3 uRayCol;
  ${
    HASH
  }
  float lin(vec2 uv){
    float z = texture(uDepth, uv).r * 2.0 - 1.0;
    return 2.0 * uNF.x * uNF.y / (uNF.y + uNF.x - z * (uNF.y - uNF.x));
  }
  void main(){
    vec2 uv = v * 0.5 + 0.5; vec3 c = texture(uColor, uv).rgb;
    if (uInk > 0.0) {
      vec2 e = uTexel * uInk; float d = lin(uv);
      float l = lin(uv - vec2(e.x, 0.0)), r = lin(uv + vec2(e.x, 0.0)), t = lin(uv + vec2(0.0, e.y)), b =
        lin(uv - vec2(0.0, e.y));
      // Second difference of inverse depth is zero on any plane, so slopes stay clean.
      float q = abs(1.0 / l + 1.0 / r - 2.0 / d) + abs(1.0 / t + 1.0 / b - 2.0 / d); q *= d;
      float m = min(min(l, r), min(t, b));
      float k = smoothstep(0.035, 0.12, q) * (1.0 - smoothstep(700.0, 4200.0, min(d, m)));
      vec3 ink = c * vec3(0.34, 0.27, 0.34); c = mix(c, ink, k * 0.72);
    }
    // Light falling past clouds and wings.
    if (uRay.z > 0.0) {
      vec2 step2 = (uRay.xy - uv) / 11.0;
      vec2 q2 = uv + step2 * h21(gl_FragCoord.xy);
      float sum = 0.0;
      for (int i = 0; i < 10; i++) {
        sum += step(0.99995, texture(uDepth, clamp(q2, 0.0, 1.0)).r);
        q2 += step2;
      }
      float reach = 1.0 - smoothstep(0.0, 0.95, length((uRay.xy - uv) * vec2(uRay.w, 1.0)));
      c += uRayCol * sum * 0.1 * reach * reach * uRay.z;
    }
    c = max(c, 0.0); c = c / (1.0 + max(max(c.r, max(c.g, c.b)) - 0.72, 0.0) * 0.62);
    c = pow(c, vec3(0.4545));
    vec2 px = gl_FragCoord.xy;
    float g = vn(px * 0.42) * 0.6 + h21(px) * 0.4;
    float fib = vn(px * vec2(0.035, 0.4)) * 0.5 + vn(px * vec2(0.4, 0.035)) * 0.5;
    c *= 1.0 + ((g - 0.5) * 0.045 + (fib - 0.5) * 0.026) * uGrain;
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.5);
    float lum = dot(c, vec3(0.3, 0.55, 0.15));
    c = max(mix(vec3(lum), c, 1.14), 0.0);
    float vg = dot(v * vec2(0.86, 0.8), v * vec2(0.86, 0.8));
    c = mix(c, c * vec3(0.62, 0.5, 0.52), smoothstep(0.55, 1.75, vg) * (0.55 + uVig));
    c += uFlash * vec3(0.16, 0.14, 0.1);
    o = vec4(c, 1.0);
  }`,
};
