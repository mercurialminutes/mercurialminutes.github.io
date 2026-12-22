(function () {
  "use strict";

  const canvas = document.getElementById("film");
  if (!canvas) return;

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const gl =
    canvas.getContext("webgl", { alpha: true, antialias: false, premultipliedAlpha: false }) ||
    canvas.getContext("experimental-webgl", { alpha: true, antialias: false });
  if (!gl) {
    canvas.remove();
    return;
  }

  const VERT = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

  const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uThick;
uniform float uSeed;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 px = gl_FragCoord.xy;
  float t = uTime;
  float frame = floor(t * 11.0);
  float flicker = 0.88 + 0.08 * sin(t * 0.31) + 0.04 * sin(t * 0.73 + 1.4);

  float g = hash(floor(px * 0.92) + vec2(frame * 13.1, frame * 7.7));
  float g2 = hash(floor(px * 1.85) + vec2(frame * 3.3, 19.0));
  float grain = (g - 0.5) * 0.24 + (g2 - 0.5) * 0.08;

  float n1 = noise(vec2(uv.x * 3.8 + uSeed, t * 0.09));
  float n2 = noise(vec2(uv.x * 8.4 - t * 0.14, uSeed * 1.6));
  float n3 = noise(vec2(uv.x * 2.2 + t * 0.06, uSeed));
  float rise = 0.3 + 0.18 * uThick + 0.14 * n1 + 0.07 * n2;
  float fromMid = smoothstep(rise + 0.1, 0.14, uv.y);
  float leftFade = smoothstep(0.08, 0.82, length(vec2(uv.x / 0.26, uv.y / 0.3)));
  float lick = pow(n2, 2.2) * smoothstep(0.4, 0.0, uv.y);
  float bottom = pow(smoothstep(rise, 0.0, uv.y), 1.15) * fromMid * leftFade;
  bottom *= 0.62 + 0.55 * n3 + lick * 0.7;
  float right = pow(smoothstep(0.78, 1.0, uv.x), 1.55) * smoothstep(0.28, 0.0, uv.y);
  right *= 0.78 + 0.34 * noise(vec2(uv.y * 5.0 + uSeed, t * 0.1));
  float core = pow(smoothstep(0.18 + 0.06 * n1, 0.0, uv.y), 2.2) * fromMid * leftFade;
  core *= 0.7 + 0.5 * n3;

  vec3 leak = vec3(1.0, 0.26, 0.03) * bottom * 0.58;
  leak += vec3(1.0, 0.78, 0.28) * core * 0.3;
  leak += vec3(0.96, 0.16, 0.02) * right * 0.7;
  leak *= flicker;

  float band = 0.022 * sin(uv.y * uRes.y * 0.48 + t * 0.42);
  float gate = 0.014 * sin(uv.y * 16.0 - t * 0.11);

  vec2 dustCell = floor(px / 2.6);
  float dustN = hash(dustCell + vec2(frame * 0.19, 5.1));
  float dust = step(0.9962, dustN) * (0.4 + 0.6 * hash(dustCell + 3.7));

  float scratchOn = step(0.96, hash(vec2(floor(t * 0.22), 2.7)));
  float sx = hash(vec2(floor(t * 0.22), 8.1));
  float scratch = scratchOn * (1.0 - smoothstep(0.0, 0.7 / uRes.x, abs(uv.x - sx)));
  scratch *= 0.12 + 0.22 * noise(vec2(uv.y * 36.0, t * 0.4));

  vec2 vc = (uv - 0.5) * vec2(1.18, 1.02);
  float vig = smoothstep(0.94, 0.28, length(vc));
  float dark = (1.0 - vig) * 0.42 + max(-grain, 0.0) * 0.32;

  vec3 light = leak + vec3(max(grain, 0.0) + max(band, 0.0) + max(gate, 0.0) + dust * 0.72 + scratch);
  float a = length(leak) * 0.88 + abs(grain) * 0.82 + dust * 0.5 + scratch * 0.45 + dark + abs(band) * 0.38;
  a = clamp(a * flicker, 0.0, 0.78);

  vec3 col = light;
  if (dark > length(light) * 1.15) col = vec3(0.02, 0.0, 0.01);

  gl_FragColor = vec4(col, a);
}
`;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error(gl.getShaderInfoLog(s));
      return null;
    }
    return s;
  }

  const vs = compile(gl.VERTEX_SHADER, VERT);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) {
    canvas.remove();
    return;
  }

  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    canvas.remove();
    return;
  }

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

  const loc = gl.getAttribLocation(prog, "aPos");
  const uRes = gl.getUniformLocation(prog, "uRes");
  const uTime = gl.getUniformLocation(prog, "uTime");
  const uThick = gl.getUniformLocation(prog, "uThick");
  const uSeed = gl.getUniformLocation(prog, "uSeed");

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  const start = performance.now();
  let thick = 0.5;
  let thickTarget = 0.5;
  let seed = Math.random() * 8;
  let seedTarget = seed;
  let lastSecond = 0;
  let lastNow = start;

  function draw(now) {
    const t = (now - start) * 0.001;
    const dt = Math.min(0.05, (now - lastNow) * 0.001);
    lastNow = now;

    if (now - lastSecond >= 1000) {
      lastSecond = now;
      thickTarget = Math.random();
      if (Math.random() < 0.5) seedTarget = Math.random() * 12;
    }

    thick += (thickTarget - thick) * Math.min(1, dt * 0.35);
    seed += (seedTarget - seed) * Math.min(1, dt * 0.28);

    const scale = Math.min(window.devicePixelRatio || 1, 1.5) * 0.72;
    const w = Math.max(1, Math.floor(window.innerWidth * scale));
    const h = Math.max(1, Math.floor(window.innerHeight * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = window.innerWidth + "px";
      canvas.style.height = window.innerHeight + "px";
    }
    gl.viewport(0, 0, w, h);
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(uRes, w, h);
    gl.uniform1f(uTime, t);
    gl.uniform1f(uThick, thick);
    gl.uniform1f(uSeed, seed);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!reduceMotion) requestAnimationFrame(draw);
  }

  window.addEventListener("resize", function () {
    if (reduceMotion) requestAnimationFrame(draw);
  });

  requestAnimationFrame(draw);
})();
