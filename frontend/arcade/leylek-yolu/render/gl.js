// Minimal WebGL2 helpers and column-major matrices.
export function program(gl, vs, fs, name = '') {
  const make = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(
      sh,
      `#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n${src}`,
    );
    gl.compileShader(sh);
    return sh;
  };
  const a = make(gl.VERTEX_SHADER, vs),
    b = make(gl.FRAGMENT_SHADER, fs),
    p = gl.createProgram();
  gl.attachShader(p, a);
  gl.attachShader(p, b);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(
      `Shader ${name}: ${gl.getProgramInfoLog(p) || ''} ${gl.getShaderInfoLog(a) || ''} ${gl.getShaderInfoLog(b) || ''}`,
    );
  }
  gl.deleteShader(a);
  gl.deleteShader(b);
  const u = {},
    n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i),
      key = info.name.replace(/\[0\]$/, '');
    u[key] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}

/** Interleaved float vertex array: layout is [[location, size, divisor?], ...] per buffer. */
export function vao(gl, buffers, index) {
  const v = gl.createVertexArray();
  gl.bindVertexArray(v);
  const out = { v, count: 0, buffers: [], type: gl.UNSIGNED_SHORT, indexed: false };
  for (const b of buffers) {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    if (typeof b.data === 'number') gl.bufferData(gl.ARRAY_BUFFER, b.data * 4, gl.DYNAMIC_DRAW);
    else gl.bufferData(gl.ARRAY_BUFFER, b.data, gl.STATIC_DRAW);
    const stride = b.layout.reduce((n, l) => n + l[1], 0);
    let at = 0;
    for (const [loc, size, div] of b.layout) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride * 4, at * 4);
      if (div) gl.vertexAttribDivisor(loc, div);
      at += size;
    }
    out.buffers.push(buf);
    if (!out.count && typeof b.data !== 'number') out.count = b.data.length / stride;
  }
  if (index) {
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    out.buffers.push(ib);
    out.count = index.length;
    out.indexed = true;
    out.type = index instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
  }
  gl.bindVertexArray(null);
  return out;
}

export function draw(gl, m, instances = 0) {
  gl.bindVertexArray(m.v);
  if (m.indexed) {
    if (instances) gl.drawElementsInstanced(gl.TRIANGLES, m.count, m.type, 0, instances);
    else gl.drawElements(gl.TRIANGLES, m.count, m.type, 0);
  } else if (instances) gl.drawArraysInstanced(gl.TRIANGLES, 0, m.count, instances);
  else gl.drawArrays(gl.TRIANGLES, 0, m.count);
}

export function perspective(out, fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2),
    r = 1 / (near - far);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * r;
  out[11] = -1;
  out[14] = 2 * far * near * r;
  return out;
}

/** View rotation only: the world is drawn relative to the camera to keep float precision. */
export function viewRotation(out, fx, fy, fz, roll) {
  const l = Math.hypot(fx, fy, fz) || 1;
  fx /= l;
  fy /= l;
  fz /= l;
  let rx = -fz,
    rz = fx;
  const rl = Math.hypot(rx, rz) || 1;
  rx /= rl;
  rz /= rl;
  let ux = -rz * fy,
    uy = rz * fx - rx * fz,
    uz = rx * fy;
  const ul = Math.hypot(ux, uy, uz) || 1;
  ux /= ul;
  uy /= ul;
  uz /= ul;
  const c = Math.cos(roll),
    s = Math.sin(roll);
  const Rx = rx * c + ux * s,
    Ry = uy * s,
    Rz = rz * c + uz * s;
  const Ux = ux * c - rx * s,
    Uy = uy * c,
    Uz = uz * c - rz * s;
  out[0] = Rx;
  out[1] = Ux;
  out[2] = -fx;
  out[3] = 0;
  out[4] = Ry;
  out[5] = Uy;
  out[6] = -fy;
  out[7] = 0;
  out[8] = Rz;
  out[9] = Uz;
  out[10] = -fz;
  out[11] = 0;
  out[12] = 0;
  out[13] = 0;
  out[14] = 0;
  out[15] = 1;
  return out;
}

export function multiply(out, a, b) {
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      out[i * 4 + j] = a[j] * b[i * 4] + a[4 + j] * b[i * 4 + 1] + a[8 + j] * b[i * 4 + 2] + a[12 + j] * b[i * 4 + 3];
    }
  return out;
}
