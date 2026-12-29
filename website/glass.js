/* The gallery's glass cards: a small WebGL 2 renderer with no library behind it.
   Each card is a real slab with a bevelled rim, so light catches the edges as it turns.
   app.js decides which card is in front; this file only draws. Returns null where WebGL 2
   is missing or would run in software, and the page keeps its CSS ring instead. */
window.OneHomeGlass = function (canvas, sources) {
  'use strict';
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, depth: false, failIfMajorPerformanceCaveat: true });
  if (!gl) return null;

  const H = 2.165, R = 0.15, T = 0.05, B = 0.022, CAM = 6;

  /* ---------- Slab: rounded outline, four rings (bevel, wall, bevel) and two faces ---------- */
  const out = [], SEG = 9;
  [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sy], q) => {
    for (let i = 0; i <= SEG; i++) {
      const a = (q + i / SEG) * Math.PI / 2, nx = Math.cos(a), ny = Math.sin(a);
      out.push([sx * (0.5 - R), sy * (H / 2 - R), nx, ny]);
    }
  });
  const v = []; // x y z  nx ny nz  kind (0 front, 1 rim, 2 back)
  const at = (p, inset, z, nz, kind) => {
    const l = Math.hypot(1, nz);
    return [p[0] + p[2] * (R - inset), p[1] + p[3] * (R - inset), z, p[2] / l, p[3] / l, nz / l, kind];
  };
  const rings = [[B, T, 1.6], [0, T - B, 0.35], [0, B - T, -0.35], [B, -T, -1.6]];
  out.forEach((p, i) => {
    const q = out[(i + 1) % out.length];
    for (let k = 0; k < 3; k++) {
      const [i0, z0, n0] = rings[k], [i1, z1, n1] = rings[k + 1];
      const a = at(p, i0, z0, n0, 1), b = at(q, i0, z0, n0, 1), c = at(p, i1, z1, n1, 1), d = at(q, i1, z1, n1, 1);
      v.push(...a, ...c, ...b, ...b, ...c, ...d);
    }
    const f = (pt, z, n, kind) => [pt[0] + pt[2] * (R - B), pt[1] + pt[3] * (R - B), z, 0, 0, n, kind];
    v.push(0, 0, T, 0, 0, 1, 0, ...f(p, T, 1, 0), ...f(q, T, 1, 0));
    v.push(0, 0, -T, 0, 0, -1, 2, ...f(q, -T, -1, 2), ...f(p, -T, -1, 2));
  });
  const slab = v.length / 7;
  // Soft shadow, drawn before each card
  const s = 0.32, qx = 0.5 + s, qy = H / 2 + s;
  [[-qx, -qy], [qx, -qy], [qx, qy], [-qx, -qy], [qx, qy], [-qx, qy]].forEach(([x, y]) => v.push(x, y, -T, 0, 0, 1, 3));

  const VS = `#version 300 es
  layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in float k;
  uniform mat3 M; uniform vec3 O; uniform vec2 S;
  out vec3 vN; out vec3 vP; out vec2 vL; flat out float vK;
  void main(){ vec3 w=M*p+O; vN=M*n; vP=w; vL=p.xy; vK=k; gl_Position=vec4(w.xy*S,0.,(${CAM}.-w.z)/${CAM}.); }`;
  const FS = `#version 300 es
  precision highp float;
  in vec3 vN; in vec3 vP; in vec2 vL; flat in float vK;
  uniform sampler2D tex; uniform float ready, fade, dim; uniform vec2 light; uniform vec3 tint;
  out vec4 o;
  float box(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
  // A dark studio with two tall softboxes and a strip overhead
  float studio(vec3 r){
    float a=atan(r.x,r.z)-light.x*.9, e=r.y-light.y*.5;
    float l=smoothstep(.34,.0,abs(a-1.25))*smoothstep(1.,.35,abs(e));
    l+=.75*smoothstep(.22,.0,abs(a+1.35))*smoothstep(1.,.35,abs(e));
    l+=.6*smoothstep(.25,.0,abs(e-.86));
    return l;
  }
  void main(){
    if(vK>2.5){
      float d=box(vL-vec2(0.,-.05),vec2(.5,${(H / 2).toFixed(4)}),.15);
      float a=smoothstep(.28,-.12,d)*.34*fade; o=vec4(vec3(.02,.03,.09)*a,a); return;
    }
    vec3 N=normalize(vN), V=normalize(vec3(0.,0.,${CAM}.)-vP);
    if(dot(N,V)<0.) N=-N;
    vec3 Q=reflect(-V,N);
    float fr=.04+.96*pow(1.-max(dot(N,V),0.),5.), li=studio(Q);
    vec3 c; float a;
    if(vK<.5){
      float aa=fwidth(vL.x)+.0015;
      float d=box(vL,vec2(.448,${(H / 2 - 0.052).toFixed(4)}),.105);
      float scr=smoothstep(aa,-aa,d)*ready;
      vec2 uv=vec2(vL.x/.896+.5,.5-vL.y/${(H - 0.104).toFixed(4)});
      vec3 img=texture(tex,uv).rgb*(1.-dim);
      // Clear border: light tint, brighter line where the screen meets the glass
      float line=smoothstep(.012,.0,abs(d-.006));
      vec3 g=mix(tint,vec3(1.),.45)+line*.3;
      c=mix(g*.42,img,scr); a=mix(.42,1.,scr);
      float sh=li*(.16+fr*1.6)+fr*.25;
      c+=sh; a=min(1.,a+sh);
    } else if(vK<1.5){
      // Rim: bright, with a little colour split like real edge glass
      vec3 sp=vec3(studio(reflect(-V,normalize(N+vec3(.05,0.,0.)))),li,studio(reflect(-V,normalize(N-vec3(.05,0.,0.)))));
      c=mix(tint,vec3(1.),.35)*.5+sp*.85+fr*.35; a=.78;
      c=min(c,vec3(1.)); a=min(1.,a+li*.3);
      c*=a;
    } else { c=tint*.3+li*.2; a=.55; }
    o=vec4(min(c,vec3(a)),a)*fade;
  }`;
  const compile = (type, src) => { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); return sh; };
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  const U = {}; ['M', 'O', 'S', 'ready', 'fade', 'dim', 'light', 'tint'].forEach(k => { U[k] = gl.getUniformLocation(prog, k); });
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
  [[0, 3, 0], [1, 3, 12], [2, 1, 24]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 28, o); });
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.enable(gl.CULL_FACE);

  /* ---------- Screens as textures ---------- */
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const N = sources.length, api = { onready: null, lost: null };
  const tex = sources.map(() => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([20, 24, 40, 255]));
    return { t, ok: 0 };
  });
  api.load = () => {
    api.load = () => {};
    sources.forEach((src, i) => {
      const im = new Image();
      im.onload = () => {
        if (gl.isContextLost()) return;
        gl.bindTexture(gl.TEXTURE_2D, tex[i].t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
        tex[i].ok = 1;
        if (api.onready) api.onready();
      };
      im.src = src;
    });
  };

  /* ---------- Fan: one card faces you, the rest lean away on both sides ---------- */
  let W = 1, Hh = 1, unit = 200, laid = [];
  api.resize = ph => {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    W = r.width || 1; Hh = r.height || 1; unit = ph;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(Hh * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  const place = (d, open, lift) => {
    const m = Math.abs(d), sg = Math.sign(d), near = Math.min(m, 1), e = near * near * (3 - 2 * near), far = Math.max(0, m - 1);
    const room = Math.min(1, Math.max(0, (W / unit - 1.9) / 4));
    const x = sg * open * (e * (0.8 + room * 0.24) + far * (0.27 + room * 0.17));
    const ry = -sg * e * open * 0.98, rz = -d * open * 0.075;
    const y = -0.022 * m * m * open + lift * 0.09 + (1 - open) * -0.25;
    const z = -e * 0.75 - far * 0.2 + lift * 0.12;
    const cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
    // Lean first, then turn. Column-major for GL
    return { M: [cy * cz, sz, -sy * cz, -cy * sz, cz, sy * sz, sy, 0, cy], O: [x, y, z], m };
  };
  const project = (c, x, y) => {
    const M = c.M, X = M[0] * x + M[3] * y + c.O[0], Y = M[1] * x + M[4] * y + c.O[1], w = (CAM - (M[2] * x + M[5] * y + c.O[2])) / CAM;
    return [W / 2 + X * unit / w, Hh / 2 - Y * unit / w];
  };

  // pos: which card is in front (fractions between two). open: 0 a closed deck, 1 the full fan
  api.draw = (pos, open, lifts, light, tint) => {
    if (gl.isContextLost()) return;
    laid = sources.map((_, i) => {
      let d = ((i - pos) % N + N) % N; if (d > N / 2) d -= N;
      return Object.assign(place(d, open, lifts[i] || 0), { i });
    }).sort((a, b) => b.m - a.m);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(U.S, 2 * unit / W, 2 * unit / Hh);
    gl.uniform2f(U.light, light[0], light[1]); gl.uniform3fv(U.tint, tint);
    laid.forEach(c => {
      const fade = Math.min(1, Math.max(0, (N / 2 - 0.15 - c.m) / 0.7));
      if (!fade) return;
      gl.uniformMatrix3fv(U.M, false, c.M); gl.uniform3fv(U.O, c.O);
      gl.uniform1f(U.fade, fade); gl.uniform1f(U.ready, tex[c.i].ok); gl.uniform1f(U.dim, Math.min(0.24, c.m * 0.06));
      gl.bindTexture(gl.TEXTURE_2D, tex[c.i].t);
      gl.disable(gl.CULL_FACE); gl.drawArrays(gl.TRIANGLES, slab, 6);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.FRONT); gl.drawArrays(gl.TRIANGLES, 0, slab);
      gl.cullFace(gl.BACK); gl.drawArrays(gl.TRIANGLES, 0, slab);
    });
  };
  // The card under a point of the canvas, front ones first, or -1
  api.hit = (px, py) => {
    for (let k = laid.length - 1; k >= 0; k--) {
      const c = laid[k]; if (c.m > N / 2 - 0.5) continue;
      const q = [[-0.5, -H / 2], [0.5, -H / 2], [0.5, H / 2], [-0.5, H / 2]].map(p => project(c, p[0], p[1]));
      const side = q.map((a, j) => { const b = q[(j + 1) % 4]; return Math.sign((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])); });
      if (side.every(x => x === side[0])) return c.i;
    }
    return -1;
  };
  canvas.addEventListener('webglcontextlost', () => { if (api.lost) api.lost(); });
  return api;
};
