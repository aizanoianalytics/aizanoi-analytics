/**
 * Packs pictures that never change into the block formats graphics cards read directly: a quarter of the memory, and a
 * quarter of what has to travel for every point that is drawn. The files stay the small WebP ones; the card packs them itself
 * while the game loads: a shader works out the 16 bytes for each 4 x 4 points and paints them into a picture of whole numbers,
 * and a buffer on the card carries them over into the packed texture. No second set of files.
 *
 * Computers get BC7 in its mode 6 (one line of colours with 16 steps per block), telephones ASTC 4x4 with a line of 8 steps.
 * Where the four channels have nothing to do with each other (slopes, roughness, height) one line stains them: such pictures
 * may use mode 5 as well, block by block, with a line of 4 steps of its own for whichever channel strays most.
 * Written from the format descriptions (Khronos Data Format Specification, chapters BPTC and ASTC); the fit is the usual one:
 * main axis of the 16 colours, then the best ends for the steps chosen (least squares).
 */
import { G } from '../core/g.js';

const VERTEX = `#version 300 es
void main(){ gl_Position = vec4(vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.), 0., 1.); }`;

const shader = (array, astc) => `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray; precision highp usampler2D;
uniform ${array ? 'sampler2DArray' : 'sampler2D'} t; uniform ivec4 at; // width, height, level, layer
uniform bool srgb, split; out uvec4 bits;
#define N ${astc ? '3' : '4'}
const float TOP = ${astc ? '7.' : '15.'};
vec4 load(ivec2 p){
  p = min(p, at.xy - 1);
  vec4 c = ${array ? 'texelFetch(t, ivec3(p, at.w), at.z)' : 'texelFetch(t, p, at.z)'};
  if (srgb) c.rgb = mix(c.rgb * 12.92, 1.055 * pow(max(c.rgb, 1e-6), vec3(1. / 2.4)) - .055, step(.0031308, c.rgb));
  return c * 255.;
}
uint out_[4];
void put(uint v, int from, int n){
  int w = from >> 5, s = from & 31;
  out_[w] |= v << s;
  if (s + n > 32) out_[w + 1] |= v >> (32 - s);
}
${astc ? '' : /* glsl */ `
vec4 turned(vec4 v, int r){ return r == 1 ? v.agbr : r == 2 ? v.rabg : r == 3 ? v.rgab : v; }
/** Mode 5: what is left over after packing the block with channel r set apart (0: the fourth). Writes the bits when asked. */
float five(vec4 c[16], int r, bool write){
  vec4 s[16]; vec4 mid = vec4(0.); float lo = 255., hi = 0.;
  for (int i = 0; i < 16; i++) { s[i] = turned(c[i], r); mid += s[i]; lo = min(lo, s[i].a); hi = max(hi, s[i].a); }
  mid /= 16.;
  mat3 cov = mat3(0.);
  for (int i = 0; i < 16; i++) { vec3 d = s[i].rgb - mid.rgb; cov += outerProduct(d, d); }
  vec3 dia = vec3(cov[0][0], cov[1][1], cov[2][2]);
  float m = max(dia.x, max(dia.y, dia.z));
  vec3 ax = m < 1e-3 ? vec3(.577) : dia.x == m ? cov[0] : dia.y == m ? cov[1] : cov[2];
  for (int k = 0; k < 6; k++) { ax = cov * ax; ax /= max(length(ax), 1e-6); }
  float a0 = 1e9, a1 = -1e9;
  for (int i = 0; i < 16; i++) { float d = dot(s[i].rgb - mid.rgb, ax); a0 = min(a0, d); a1 = max(a1, d); }
  vec4 e0 = vec4(clamp(mid.rgb + ax * a0, 0., 255.), lo), e1 = vec4(clamp(mid.rgb + ax * a1, 0., 255.), hi);
  for (int k = 0; k < 3; k++) {
    vec3 d = e1.rgb - e0.rgb; float l = max(dot(d, d), 1e-4), l4 = max(e1.a - e0.a, 1e-4);
    vec2 aa = vec2(0.), ab = vec2(0.), bb = vec2(0.); vec4 ca = vec4(0.), cb = vec4(0.);
    for (int i = 0; i < 16; i++) {
      vec2 w = floor(clamp(vec2(dot(s[i].rgb - e0.rgb, d) / l, (s[i].a - e0.a) / l4), 0., 1.) * 3. + .5) / 3., u = 1. - w;
      aa += u * u; ab += u * w; bb += w * w; ca += u.xxxy * s[i]; cb += w.xxxy * s[i];
    }
    vec2 det = aa * bb - ab * ab;
    if (det.x > 1e-3) { e0.rgb = clamp((ca.rgb * bb.x - cb.rgb * ab.x) / det.x, 0., 255.); e1.rgb = clamp((cb.rgb * aa.x - ca.rgb * ab.x) / det.x, 0., 255.); }
    if (det.y > 1e-3) { e0.a = clamp((ca.a * bb.y - cb.a * ab.y) / det.y, 0., 255.); e1.a = clamp((cb.a * aa.y - ca.a * ab.y) / det.y, 0., 255.); }
  }
  uvec4 q0 = uvec4(vec4(e0.rgb * 127. / 255., e0.a) + .5), q1 = uvec4(vec4(e1.rgb * 127. / 255., e1.a) + .5);
  vec4 f0 = vec4(vec3((q0.rgb << 1u) | (q0.rgb >> 6u)), q0.a), f1 = vec4(vec3((q1.rgb << 1u) | (q1.rgb >> 6u)), q1.a), d = f1 - f0;
  float l = max(dot(d.rgb, d.rgb), 1e-4), left = 0.; uvec2 w[16];
  for (int i = 0; i < 16; i++) {
    float t4 = abs(d.a) < 1e-3 ? 0. : (s[i].a - f0.a) / d.a;
    w[i] = uvec2(clamp(vec2(dot(s[i].rgb - f0.rgb, d.rgb) / l, t4), 0., 1.) * 3. + .5);
    vec4 x = f0 + d * (vec4(uvec4(w[i].xxxy)) * 21.33) / 64. - s[i];
    left += dot(x, x);
  }
  if (!write) return left;
  if (w[0].x > 1u) { uvec3 h = q0.rgb; q0.rgb = q1.rgb; q1.rgb = h; for (int i = 0; i < 16; i++) w[i].x = 3u - w[i].x; }
  if (w[0].y > 1u) { uint h = q0.a; q0.a = q1.a; q1.a = h; for (int i = 0; i < 16; i++) w[i].y = 3u - w[i].y; }
  out_ = uint[4](0u, 0u, 0u, 0u);
  put(32u, 0, 6); put(uint(r), 6, 2);
  put(q0.r, 8, 7); put(q1.r, 15, 7); put(q0.g, 22, 7); put(q1.g, 29, 7); put(q0.b, 36, 7); put(q1.b, 43, 7); put(q0.a, 50, 8); put(q1.a, 58, 8);
  put(w[0].x, 66, 1); put(w[0].y, 97, 1);
  for (int i = 1; i < 16; i++) { put(w[i].x, 65 + i * 2, 2); put(w[i].y, 96 + i * 2, 2); }
  return left;
}`}
void main(){
  ivec2 o = ivec2(gl_FragCoord.xy) * 4;
  vec4 c[16]; vec4 mid = vec4(0.), lo = vec4(255.), hi = vec4(0.);
  for (int i = 0; i < 16; i++) { c[i] = load(o + ivec2(i & 3, i >> 2)); ${astc ? 'c[i].a = 255.;' : ''} mid += c[i]; lo = min(lo, c[i]); hi = max(hi, c[i]); }
  mid /= 16.;
  mat4 cov = mat4(0.);
  for (int i = 0; i < 16; i++) { vec4 d = c[i] - mid; cov += outerProduct(d, d); }
  // Start with the column of the liveliest channel: the diagonal of the box may lie across the true axis.
  vec4 dia = vec4(cov[0][0], cov[1][1], cov[2][2], cov[3][3]);
  float m = max(max(dia.x, dia.y), max(dia.z, dia.w));
  vec4 ax = m < 1e-3 ? vec4(.5) : dia.x == m ? cov[0] : dia.y == m ? cov[1] : dia.z == m ? cov[2] : cov[3];
  for (int k = 0; k < 6; k++) { ax = cov * ax; ax /= max(length(ax), 1e-6); }
  float a0 = 1e9, a1 = -1e9;
  for (int i = 0; i < 16; i++) { float d = dot(c[i] - mid, ax); a0 = min(a0, d); a1 = max(a1, d); }
  vec4 e0 = clamp(mid + ax * a0, 0., 255.), e1 = clamp(mid + ax * a1, 0., 255.);
  for (int k = 0; k < 2; k++) { // the ends that suit the steps best
    vec4 d = e1 - e0; float l = max(dot(d, d), 1e-4);
    float aa = 0., ab = 0., bb = 0.; vec4 ca = vec4(0.), cb = vec4(0.);
    for (int i = 0; i < 16; i++) { float w = floor(clamp(dot(c[i] - e0, d) / l, 0., 1.) * TOP + .5) / TOP, u = 1. - w; aa += u * u; ab += u * w; bb += w * w; ca += u * c[i]; cb += w * c[i]; }
    float det = aa * bb - ab * ab;
    if (det < 1e-3) break;
    e0 = clamp((ca * bb - cb * ab) / det, 0., 255.); e1 = clamp((cb * aa - ca * ab) / det, 0., 255.);
  }
  out_ = uint[4](0u, 0u, 0u, 0u);
${astc ? /* glsl */ `
  uvec4 q0 = uvec4(e0 + .5), q1 = uvec4(e1 + .5);
  // The brighter end must come second, or the reader takes it for the other way of writing blue.
  if (q1.r + q1.g + q1.b < q0.r + q0.g + q0.b) { uvec4 h = q0; q0 = q1; q1 = h; }
  put(0x53u | 8u << 13, 0, 17);
  put(q0.r, 17, 8); put(q1.r, 25, 8); put(q0.g, 33, 8); put(q1.g, 41, 8); put(q0.b, 49, 8); put(q1.b, 57, 8);
  vec4 f0 = vec4(q0), d = vec4(q1) - f0; d.a = 0.; float l = max(dot(d, d), 1e-4);
  for (int i = 0; i < 16; i++) { // counted from the far end, bit by bit
    uint w = uint(clamp(dot(c[i].rgb - f0.rgb, d.rgb) / l, 0., 1.) * 7. + .5);
    for (int b = 0; b < 3; b++) put(w >> b & 1u, 127 - i * 3 - b, 1);
  }` : /* glsl */ `
  // Seven bits for each channel and one they share at each end.
  float far0 = 1e9, far1 = 1e9; uvec4 q0, q1; uint p0 = 0u, p1 = 0u;
  for (uint p = 0u; p < 2u; p++) {
    vec4 f0 = clamp(floor((e0 - float(p)) * .5 + .5), 0., 127.), f1 = clamp(floor((e1 - float(p)) * .5 + .5), 0., 127.);
    vec4 r0 = f0 * 2. + float(p) - e0, r1 = f1 * 2. + float(p) - e1;
    // What is opaque stays opaque.
    float s0 = dot(r0, r0) + (e0.a > 254.5 && p == 0u ? 1e3 : 0.), s1 = dot(r1, r1) + (e1.a > 254.5 && p == 0u ? 1e3 : 0.);
    if (s0 < far0) { far0 = s0; q0 = uvec4(f0); p0 = p; }
    if (s1 < far1) { far1 = s1; q1 = uvec4(f1); p1 = p; }
  }
  vec4 f0 = vec4(q0 * 2u + p0), d = vec4(q1 * 2u + p1) - f0; float l = max(dot(d, d), 1e-4);
  uint w[16];
  for (int i = 0; i < 16; i++) w[i] = uint(clamp(dot(c[i] - f0, d) / l, 0., 1.) * 15. + .5);
  if (w[0] > 7u) { // the first step is written without its top bit
    uvec4 h = q0; q0 = q1; q1 = h; uint g = p0; p0 = p1; p1 = g;
    for (int i = 0; i < 16; i++) w[i] = 15u - w[i];
  }
  put(64u, 0, 7);
  put(q0.r, 7, 7); put(q1.r, 14, 7); put(q0.g, 21, 7); put(q1.g, 28, 7); put(q0.b, 35, 7); put(q1.b, 42, 7); put(q0.a, 49, 7); put(q1.a, 56, 7);
  put(p0, 63, 1); put(p1, 64, 1);
  put(w[0], 65, 3);
  for (int i = 1; i < 16; i++) put(w[i], 64 + i * 4, 4);
  if (split) {
    float left = 0.; int best = -1;
    for (int i = 0; i < 16; i++) { uint k = w[i]; vec4 a = vec4(q0 * 2u + p0), b = vec4(q1 * 2u + p1); vec4 x = mix(a, b, float(k) / 15.) - c[i]; left += dot(x, x); }
    for (int r = 0; r < 4; r++) { float e = five(c, r, false); if (e < left) { left = e; best = r; } }
    if (best >= 0) five(c, best, true);
  }`}
  bits = uvec4(out_[0], out_[1], out_[2], out_[3]);
}`;

const FORMATS = [
  ['EXT_texture_compression_bptc', 'COMPRESSED_RGBA_BPTC_UNORM_EXT', 'COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT', false],
  ['WEBGL_compressed_texture_astc', 'COMPRESSED_RGBA_ASTC_4x4_KHR', 'COMPRESSED_SRGB8_ALPHA8_ASTC_4x4_KHR', true],
];

/** What this card can be given: {linear, srgb, astc}, or null. `only`: 'bptc' or 'astc', for tests. */
function format(gl, only) {
  for (const [name, linear, srgb, astc] of FORMATS) {
    const e = (!only || name.includes(only)) && gl.getExtension(name);
    if (e) return { linear: e[linear], srgb: e[srgb], astc };
  }
  return null;
}

export class Squeeze {
  constructor(renderer, only) {
    this.renderer = renderer;
    this.gl = renderer.getContext();
    this.format = format(this.gl, only);
    this.programs = {};
    /** bytes before and after */
    this.was = this.is = this.count = 0;
  }

  program(array) {
    const { gl, format: { astc } } = this;
    return (this.programs[array] ??= (() => {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, shader(array, astc)]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        gl.attachShader(p, s);
        gl.deleteShader(s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'no packing shader');
      return { p, ...Object.fromEntries(['t', 'at', 'srgb', 'split'].map((n) => [n, gl.getUniformLocation(p, n)])) };
    })());
  }

  /** Packs `t` if the card and the picture allow it; true when it did. The page must not change the texture afterwards.
   *  `opaque`: its fourth channel means nothing; `split`: its channels have little to do with each other. */
  pack(t, { opaque = false, split = false } = {}) {
    const { gl, renderer, format: f } = this;
    if (!f || (f.astc && !opaque)) return false;
    const array = !!t.isDataArrayTexture;
    const { width, height, depth = 1 } = t.image ?? {};
    // 1023, 1009: four channels of eight bits.
    if (!(width >= 64) || width % 4 || height % 4 || t.format !== 1023 || t.type !== 1009 || t.version === 0) return false;
    renderer.initTexture(t);
    const props = renderer.properties.get(t);
    const old = props.__webglTexture;
    const target = array ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
    const srgb = t.colorSpace === 'srgb';
    const levels = t.generateMipmaps ? Math.floor(Math.log2(Math.max(width, height))) + 1 : 1;
    const { p, ...at } = this.program(array);
    this.fbo ??= gl.createFramebuffer();
    this.bytes ??= gl.createBuffer();
    this.vao ??= gl.createVertexArray();
    const wide = width >> 2, high = height >> 2;
    const board = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, board);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, wide, high);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, board, 0);
    const made = gl.createTexture();
    gl.bindTexture(target, made);
    if (array) gl.texStorage3D(target, levels, srgb ? f.srgb : f.linear, width, height, depth);
    else gl.texStorage2D(target, levels, srgb ? f.srgb : f.linear, width, height);
    gl.bindTexture(target, old);
    const ask = [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].map((n) => [n, gl.getTexParameter(target, n)]);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) ask.push([aniso.TEXTURE_MAX_ANISOTROPY_EXT, gl.getTexParameter(target, aniso.TEXTURE_MAX_ANISOTROPY_EXT)]);
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);
    gl.uniform1i(at.t, 0);
    gl.uniform1i(at.srgb, srgb ? 1 : 0);
    gl.uniform1i(at.split, split ? 1 : 0);
    for (const c of [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.SAMPLE_ALPHA_TO_COVERAGE, gl.POLYGON_OFFSET_FILL, gl.STENCIL_TEST]) gl.disable(c);
    gl.colorMask(true, true, true, true);
    let sum = 0;
    for (let l = 0; l < levels; l++) {
      const [w, h] = [Math.max(1, width >> l), Math.max(1, height >> l)];
      const [bw, bh] = [Math.ceil(w / 4), Math.ceil(h / 4)];
      const size = bw * bh * 16;
      for (let d = 0; d < depth; d++) {
        gl.bindTexture(target, old);
        gl.viewport(0, 0, bw, bh);
        gl.uniform4i(at.at, w, h, l, d);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.bytes);
        gl.bufferData(gl.PIXEL_PACK_BUFFER, size, gl.STREAM_COPY);
        gl.readPixels(0, 0, bw, bh, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, this.bytes);
        gl.bindTexture(target, made);
        if (array) gl.compressedTexSubImage3D(target, l, 0, 0, d, w, h, 1, srgb ? f.srgb : f.linear, size, 0);
        else gl.compressedTexSubImage2D(target, l, 0, 0, w, h, srgb ? f.srgb : f.linear, size, 0);
        gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
        sum += size;
      }
    }
    for (const [n, v] of ask) if (n === aniso?.TEXTURE_MAX_ANISOTROPY_EXT) gl.texParameterf(target, n, v);
      else gl.texParameteri(target, n, v);
    // One question for each picture: a card that cannot do it after all keeps the plain ones.
    const wrong = gl.getError();
    gl.bindTexture(target, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    gl.deleteTexture(board);
    if (wrong) {
      gl.deleteTexture(made);
      this.format = null;
    } else {
      gl.deleteTexture(old);
      props.__webglTexture = made;
      this.was += sum * 4;
      this.is += sum;
      this.count++;
    }
    return !wrong;
  }

  /** Leaves the renderer as it was found. */
  end() {
    const { gl } = this;
    for (const q of Object.values(this.programs)) gl.deleteProgram(q.p);
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    if (this.bytes) gl.deleteBuffer(this.bytes);
    if (this.vao) gl.deleteVertexArray(this.vao);
    this.programs = {};
    this.renderer.resetState();
  }
}

/** Packs a list of [texture, options], a few in a row so that the page keeps breathing. */
export async function squeeze(list) {
  const s = new Squeeze(G.renderer);
  // Where the processor plays the graphics card there is nothing to save, and packing takes seconds.
  const info = s.gl.getExtension('WEBGL_debug_renderer_info');
  if (!G.debug && /swiftshader|llvmpipe|softpipe|basic render/i.test(s.gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : s.gl.RENDERER))) return s;
  if (s.format)
    try {
      for (const [t, o] of list) {
        if (!s.format) break;
        s.pack(t, o);
        await new Promise((r) => setTimeout(r));
      }
    } catch (e) {
      console.warn('pictures stay unpacked', e);
    }
  s.end();
  return s;
}
