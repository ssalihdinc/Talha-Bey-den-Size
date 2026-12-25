(() => {
  const $ = id => document.getElementById(id);
  const startEl = $("start");
  const yesBtn = $("yes");
  const noBtn = $("no");
  const giftCard = $("giftCard");
  const boxEl = document.querySelector(".box");
  const view = $("view");
  const party = $("party");

  const rnd = (a = 1) => (Math.random() - 0.5) * a;
  const shade = (c, l) => c.map(v => v * l);
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];
  const unit = a => {
    const l = Math.hypot(...a) || 1;
    return a.map(v => v / l);
  };
  const LIGHT = unit([-0.45, 0.85, 0.42]);
  const ss = (a, b, x) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  const makeLayer = () => {
    const c = document.createElement("canvas");
    c.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:1";
    return [c, c.getContext("2d")];
  };
  const [back, bg] = makeLayer();
  const [front, fg] = makeLayer();
  if (view) {
    view.style.zIndex = "1";
    view.before(back);
    view.after(front);
  }

  const gl = view ? view.getContext("webgl", { antialias: true, powerPreference: "high-performance" }) : null;
  let P = [], glReady = false, count = 0;
  const U = {};

  let T = 0, last = performance.now(), yaw = 0, pitch = -0.85, zoom = 0.86;
  let running = false, opening = false, openTimer = null, refused = 0, drag = null, burst = false;
  const sparks = [];

  function resize() {
    if (!view) return;
    const s = Math.min((devicePixelRatio || 1) * 1.5, 2);
    const W = Math.round(innerWidth * s);
    const H = Math.round(innerHeight * s);
    view.width = back.width = front.width = W;
    view.height = back.height = front.height = H;
    if (glReady && gl) gl.viewport(0, 0, W, H);
  }
  addEventListener("resize", resize);
  resize();

  function surface(nu, nv, delay, shape, kind = 0) {
    const g = [];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const u = i / nu, v = (j / nv) * 2 - 1;
      g.push({ u, v, ...shape(u, v) });
    }
    const at = (i, j) => g[Math.max(0, Math.min(nu, i)) * (nv + 1) + Math.max(0, Math.min(nv, j))];
    const rawN = g.map((_, idx) => {
      const i = (idx / (nv + 1)) | 0, j = idx % (nv + 1);
      const du = at(i + 1, j).p.map((x, k) => x - at(i - 1, j).p[k]);
      const dv = at(i, j + 1).p.map((x, k) => x - at(i, j - 1).p[k]);
      return unit(cross(du, dv));
    });
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const idx = i * (nv + 1) + j, n0 = rawN[idx];
      const nAvg = unit([0, 1, 2].map(k =>
        n0[k] * 0.58 +
        (rawN[Math.max(0, i - 1) * (nv + 1) + j][k] +
         rawN[Math.min(nu, i + 1) * (nv + 1) + j][k] +
         rawN[i * (nv + 1) + Math.max(0, j - 1)][k] +
         rawN[i * (nv + 1) + Math.min(nv, j + 1)][k]) * 0.105
      ));
      const ndl = nAvg[0] * LIGHT[0] + nAvg[1] * LIGHT[1] + nAvg[2] * LIGHT[2];
      const diff = 0.66 + 0.34 * Math.max(0, ndl);
      const sss = 0.16 * Math.pow(Math.max(0, -ndl * 0.55 + 0.45), 2.0);
      const [r, gg, b] = shade(at(i, j).c, diff + sss).map(x => Math.max(0, Math.min(255, x | 0)));
      at(i, j).rgb = ((255 << 24) | (b << 16) | (gg << 8) | r) >>> 0;
    }
    const push = v => P.push(
      v.p[0], v.p[1], v.p[2], v.rgb, delay,
      v.from[0] - v.p[0], v.from[1] - v.p[1], v.from[2] - v.p[2],
      v.u, v.v, kind
    );
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      [at(i, j), at(i + 1, j), at(i, j + 1), at(i, j + 1), at(i + 1, j), at(i + 1, j + 1)].forEach(push);
    }
  }

  const TONES = [[255, 248, 242], [248, 162, 190], [228, 96, 144], [254, 202, 218]];
  function buildPeony(c, size, tone, delay, type) {
    const N = unit([c[0] * 0.5, 1.2, c[2] * 0.5]);
    const Uv = unit([N[1], -N[0], 0]), Vv = cross(N, Uv);
    const world = (a, rad, h) => [0, 1, 2].map(i => c[i] + Uv[i] * Math.cos(a) * rad + Vv[i] * Math.sin(a) * rad + N[i] * h);
    const col = TONES[tone];
    const shells = [[6, 1.04, [2.25, 1.92, 1.58][type]], [6, 0.9, [2.52, 2.18, 1.82][type]], [5, 0.76, [2.8, 2.42, 2.02][type]]];
    shells.forEach(([petals, scale, open], ring) => {
      for (let p = 0; p < petals; p++) {
        const a0 = (p / petals) * Math.PI * 2 + ring * 0.75 + rnd(0.22);
        const rho = size * scale * (0.97 + rnd(0.06)), reach = open + rnd(0.16);
        surface(12, 12, delay + ring * 0.08, (u, v) => {
          const a = a0 + v * Math.PI / petals * 1.65 * Math.pow(Math.sin(Math.PI * Math.min(0.72, u * 0.6 + 0.13)), 0.7);
          const psi = u * reach * (1 - 0.22 * v ** 4) * (1 - 0.05 * u * Math.abs(Math.sin(v * 5 + p)));
          const r = rho * (1 + 0.03 * Math.sin(v * 8 + p * 3) * u * u);
          const tint = 0.78 + 0.24 * u + (u > 0.88 ? 0.08 : 0) - 0.03 * ring;
          return { p: world(a, r * Math.sin(psi), -r * Math.cos(psi)), c: shade(col, tint), from: world(a + 2, r * 0.08, u * size * 0.3 - 0.3) };
        }, 1);
      }
    });
    const inner = [8, 20, 26][type];
    for (let p = 0; p < inner; p++) {
      const q = (p + 0.5) / inner, a0 = p * 2.39996, lean = Math.sqrt(q) * [0.55, 0.96, 1.12][type];
      const len = size * (0.92 - 0.12 * q) * (0.92 + rnd(0.16)), wide = 0.32 + rnd(0.08);
      surface(7, 8, delay + 0.25, (u, v) => {
        const curl = lean * (1 - 0.52 * u * u) + Math.sin(u * 7 + p) * 0.04;
        const a = a0 + v * wide * (0.6 + u) / (0.35 + lean) + Math.sin(u * 9 + v * 4) * 0.05;
        const r = len * u * (1 + 0.09 * Math.sin(v * 11 + p * 2) * u * u - 0.08 * v * v);
        return { p: world(a, r * Math.sin(curl), r * Math.cos(curl) - size * 0.12), c: shade(col, 0.76 + 0.28 * u + 0.04 * Math.sin(v * 7 + p)), from: world(a0, 0, -0.3) };
      }, 1);
    }
    if (type === 2) for (let i = 0; i < 36; i++) {
      const a = i * 2.39996, r = Math.sqrt(i / 36) * size * 0.32, h = size * 0.74 + rnd(0.06);
      surface(3, 3, delay + 0.5, (u, v) => ({
        p: world(a + v * 0.06 / (r + 0.1), r + u * 0.035, h + u * 0.065),
        c: [255, 204, 72], from: world(0, 0, 0)
      }), 2);
    }
  }

  function buildGreens() {
    for (let b = 0; b < 12; b++) {
      const a = (b / 12) * Math.PI * 2 + 0.35;
      for (let n = 1; n < 8; n++) {
        const r = 1.6 + n * 0.17, side = n % 2 ? 0.17 : -0.17;
        const x = Math.cos(a) * r - Math.sin(a) * side, z = Math.sin(a) * r + Math.cos(a) * side, y = 0.3 + n * 0.1 - n * n * 0.008;
        surface(3, 9, 1.3 + n * 0.05, (u, v) => ({
          p: [x + Math.cos(v * 3.1416) * u * 0.15, y + u * u * 0.05, z + Math.sin(v * 3.1416) * u * 0.15],
          c: [132, 168, 150], from: [0, 0, 0]
        }), 3);
      }
      const d = a + 0.26;
      surface(12, 3, 1.1, (u, v) => {
        const r = 1 + u * 2.3, w = v * 0.075 * (1 - u);
        return { p: [Math.cos(d) * r - Math.sin(d) * w, 0.1 + u * 1.2 - u * u * 0.7, Math.sin(d) * r + Math.cos(d) * w], c: [54, 112, 64], from: [0, 0, 0] };
      }, 3);
    }
    for (let g = 0; g < 22; g++) {
      const a = g * 2.39996, q = 0.52 + Math.random() * 0.52;
      const x = Math.cos(a) * q * 1.95, z = Math.sin(a) * q * 1.95, y = (1 - q * q / 1.3) * 1.18 + 0.76;
      surface(3, 4, 2.5 + Math.random() * 0.8, (u, v) => ({
        p: [x + Math.cos(v * 3.1416) * u * 0.036, y + Math.sin(u * 3.1416) * 0.025, z + Math.sin(v * 3.1416) * u * 0.036],
        c: [255, 246, 224], from: [0, 0, 0]
      }), 2);
    }
  }

  function buildLeaf(a, y, delay) {
    surface(12, 8, delay, (u, v) => {
      const w = 0.3 * Math.sin(Math.PI * u) * v, r = 1.2 + 1.2 * u;
      return {
        p: [Math.cos(a) * r - Math.sin(a) * w, y + 0.5 * u - 0.3 * u * u + Math.abs(w) * 0.4, Math.sin(a) * r + Math.cos(a) * w],
        c: shade([98, 138, 96], Math.abs(v) < 0.1 ? 1.28 : 0.86 + 0.22 * u),
        from: [0, -0.5, 0]
      };
    }, 3);
  }

  function buildFan() {
    for (let s = 0; s < 14; s++) {
      const a = (s / 14) * Math.PI * 2, lift = (s % 2) * 0.14, col = s % 2 ? [252, 246, 240] : [240, 206, 212];
      surface(14, 10, s * 0.07, (u, v) => {
        const r = 0.4 + u * (2.55 + lift) * (1 - 0.34 * Math.abs(v)), b = a + v * 0.36;
        return {
          p: [Math.cos(b) * r, -0.5 + u * u * 1.05 + lift * 0.5 + Math.abs(v) * 0.08 * u, Math.sin(b) * r],
          c: shade(col, 0.84 + 0.15 * u + 0.04 * v),
          from: [Math.cos(b) * r * 0.12, r * 0.7 - 0.6, Math.sin(b) * r * 0.12]
        };
      }, 0);
    }
  }

  function buildHandle() {
    surface(24, 96, 0.3, (u, v) => {
      const a = v * Math.PI, r = (0.32 + 1.3 * u) * (1 + 0.05 * Math.sin(a * 12) * u);
      return { p: [Math.cos(a) * r, -2.7 + u * 2.25, Math.sin(a) * r], c: [228, 190, 194], from: [0, -3, 0] };
    }, 0);
    for (const side of [-1, 1]) {
      surface(32, 5, 1.2, (u, v) => {
        const t = u * Math.PI * 2;
        return { p: [side * (0.45 - 0.43 * Math.cos(t)), -2.1 + 0.24 * Math.sin(t) + v * 0.08, 0.66], c: shade([148, 56, 84], 0.92 + 0.25 * Math.sin(t)), from: [0, -2.1, 0.6] };
      }, 0);
      surface(14, 4, 1.3, (u, v) => ({
        p: [side * (0.06 + u * 0.5) + v * 0.1, -2.15 - u * 1.1, 0.68 + u * 0.2],
        c: shade([148, 56, 84], 1 - 0.2 * u), from: [0, -2.1, 0.6]
      }), 0);
    }
  }

  function buildBouquet() {
    P = [];
    buildFan();
    buildHandle();
    surface(18, 54, 1, (u, v) => {
      const r = u * 1.8, a = v * Math.PI;
      return { p: [Math.cos(a) * r, (1 - (r / 2) ** 2) * 0.75, Math.sin(a) * r], c: [82, 114, 80], from: [0, 0, 0] };
    }, 3);
    for (let i = 0; i < 16; i++) buildLeaf((i / 16) * Math.PI * 2 + 0.2, 0.15, 1.1 + i * 0.03);
    buildGreens();
    for (let i = 0; i < 31; i++) {
      const q = Math.sqrt((i + 0.35) / 31), a = i * 2.39996;
      buildPeony(
        [Math.cos(a) * q * 1.9, (1 - q * q) * 1.15 + 0.55, Math.sin(a) * q * 1.9],
        0.42 + rnd(0.05),
        [1, 3, 1, 0, 2, 3, 1][i % 7],
        1.6 + i * 0.13,
        [1, 2, 1, 0, 1][i % 5]
      );
    }
  }

  function initGL() {
    if (glReady || !gl) return;
    try {
      buildBouquet();
      const program = gl.createProgram();
      const sources = [
        [gl.VERTEX_SHADER, `
          attribute vec3 pos, from;
          attribute vec4 color;
          attribute float delay;
          attribute vec3 uvKind;
          uniform float T, fov, yaw, pitch;
          uniform vec2 size, center;
          varying vec3 tint, vUvKind;
          void main() {
            float grow = smoothstep(delay, delay + 1.7, T);
            float open = smoothstep(delay + 1.1, delay + 3.0, T);
            float e = 1.0 - grow;
            vec3 p = pos + from * (1.0 - open);
            float a = e * e * 6.0;
            p.xz = vec2(p.x * cos(a) - p.z * sin(a), p.x * sin(a) + p.z * cos(a)) * (1.0 + e * 1.4);
            p.y += -e * 3.5 + sin(e * 3.14159) * 1.3;
            float x = p.x * cos(yaw) - p.z * sin(yaw), z = p.x * sin(yaw) + p.z * cos(yaw);
            float y = p.y * cos(pitch) - z * sin(pitch), depth = p.y * sin(pitch) + z * cos(pitch) + 10.0;
            float s = fov / depth;
            vec2 screen = center + vec2(x, -y) * s;
            gl_Position = vec4(screen.x / size.x * 2.0 - 1.0, 1.0 - screen.y / size.y * 2.0, (depth - 10.0) / 10.0, 1.0);
            if (T < delay) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            tint = mix(vec3(1.0, 0.84, 0.5), color.rgb, smoothstep(0.35, 1.0, grow));
            tint += vec3(0.28, 0.19, 0.08) * sin(open * 3.14159);
            vUvKind = uvKind;
          }`],
        [gl.FRAGMENT_SHADER, `
          precision mediump float;
          varying vec3 tint, vUvKind;
          void main() {
            float u = vUvKind.x, v = vUvKind.y, kind = vUvKind.z;
            vec3 col = tint;
            if (kind > 0.5 && kind < 1.5) {
              float vein = exp(-abs(v) * 10.0) * smoothstep(0.1, 0.9, u) * 0.12;
              float rim = pow(abs(v), 2.8) * smoothstep(0.35, 1.0, u) * 0.16;
              col += vec3(1.0, 0.92, 0.95) * (vein + rim);
            } else if (kind > 1.5 && kind < 2.5) {
              col += vec3(0.32, 0.24, 0.08);
            }
            gl_FragColor = vec4(col, 1.0);
          }`]
      ];
      for (const [type, src] of sources) {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
        gl.attachShader(program, sh);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);

      const STRIDE = 44;
      count = Math.floor(P.length / 11);
      const data = new Float32Array(count * 11);
      for (let i = 0; i < count * 11; i++) data[i] = P[i];
      const colors = new Uint32Array(data.buffer);
      for (let i = 0; i < count; i++) colors[i * 11 + 3] = P[i * 11 + 3] >>> 0;

      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      for (const [name, n, offset, byte] of [
        ["pos", 3, 0], ["color", 4, 12, true], ["delay", 1, 16], ["from", 3, 20], ["uvKind", 3, 32]
      ]) {
        const at = gl.getAttribLocation(program, name);
        if (at >= 0) {
          gl.enableVertexAttribArray(at);
          gl.vertexAttribPointer(at, n, byte ? gl.UNSIGNED_BYTE : gl.FLOAT, !!byte, STRIDE, offset);
        }
      }
      for (const n of ["T", "fov", "yaw", "pitch", "size", "center"]) U[n] = gl.getUniformLocation(program, n);
      gl.enable(gl.DEPTH_TEST);
      glReady = true;
      resize();
    } catch (err) {
      console.warn("WebGL devre disi:", err);
    }
  }

  const stars = Array.from({ length: 160 }, () => ({ x: Math.random(), y: Math.random(), s: Math.random() }));
  const bokeh = Array.from({ length: 24 }, () => ({
    x: Math.random(), y: Math.random(), r: 18 + Math.random() * 48,
    phase: Math.random() * 6.28, hue: Math.random() > 0.5 ? 42 : 342
  }));

  function drawSky(t, W, H, cx, cy) {
    if (!bg) return;
    bg.clearRect(0, 0, W, H);
    bg.fillStyle = "rgba(8, 12, 24, 0.25)";
    bg.fillRect(0, 0, W, H);
    bg.globalCompositeOperation = "lighter";
    for (const b of bokeh) {
      const a = 0.03 + 0.04 * Math.sin(t * 0.7 + b.phase);
      const g = bg.createRadialGradient(b.x * W, b.y * H, 0, b.x * W, b.y * H, b.r);
      g.addColorStop(0, `hsla(${b.hue},85%,75%,${a})`);
      g.addColorStop(1, `hsla(${b.hue},85%,75%,0)`);
      bg.fillStyle = g;
      bg.beginPath();
      bg.arc(b.x * W, b.y * H, b.r, 0, 7);
      bg.fill();
    }
    for (const p of stars) {
      bg.fillStyle = `rgba(255,242,218,${0.2 + 0.6 * Math.abs(Math.sin(t * (0.6 + p.s * 1.4) + p.s * 9))})`;
      bg.fillRect(p.x * W, p.y * H, 1 + p.s * 2, 1 + p.s * 2);
    }
    const R = Math.min(W, H) * (0.36 + 0.02 * Math.sin(t * 1.6)) * ss(0.5, 6, T);
    bg.save(); bg.translate(cx, cy); bg.lineWidth = 1.4;
    [[1, 12, 0.06], [0.86, 16, -0.09], [1.12, 24, 0.04]].forEach(([k, n, speed]) => {
      bg.strokeStyle = "rgba(238,200,136,0.25)";
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + t * speed;
        bg.beginPath();
        bg.ellipse(Math.cos(a) * R * k * 0.72, Math.sin(a) * R * k * 0.72, R * k * 0.3, R * k * 0.1, a, 0, 7);
        bg.stroke();
      }
    });
    bg.restore();
    bg.globalCompositeOperation = "source-over";
  }

  function drawFront(dt, t, W, H, cx, cy) {
    if (!fg) return;
    fg.clearRect(0, 0, W, H);
    const M = Math.min(W, H);
    if (T < 7.5) for (let i = 0; i < 14; i++) {
      const u = (T * 0.46 + i / 14) % 1, a = u * 12 + i * 0.65, r = M * (0.5 - 0.32 * u);
      sparks.push({ x: cx + Math.cos(a) * r, y: cy + M * 0.42 - u * M * 0.62 + Math.sin(a) * r * 0.25, vx: rnd(14), vy: 10, life: 1.15, size: 2.8, hue: i % 3 ? 42 : 345 });
    }
    if (T > 6.6 && !burst) {
      burst = true;
      for (let i = 0; i < 360; i++) {
        const a = Math.random() * 6.283, v = (0.2 + Math.random() * 0.85) * M * 0.76;
        sparks.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 2.1, size: 3.2 + Math.random() * 4.5, hue: i % 3 ? 345 : 42 });
      }
    }
    if (T > 8 && Math.random() < dt * 13) {
      sparks.push({ x: Math.random() * W, y: -12, vx: rnd(38), vy: H * 0.08, life: 8.5, size: 3.2 + Math.random() * 4.5, hue: Math.random() > 0.22 ? 345 : 42 });
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.life -= dt * 0.85;
      if (p.life <= 0 || p.y > H + 24) { sparks.splice(i, 1); continue; }
      p.x += (p.vx + Math.sin(t * 1.4 + p.size) * 16) * dt;
      p.y += p.vy * dt;
      if (Math.abs(p.vx) > 40) { p.vx *= 0.96; p.vy *= 0.96; }
      fg.fillStyle = `hsla(${p.hue},88%,78%,${Math.min(1, p.life)})`;
      fg.beginPath();
      fg.ellipse(p.x, p.y, p.size, p.size * 0.55, t + p.size, 0, 7);
      fg.fill();
    }
  }

  const source = [buildPeony, buildGreens, surface, buildFan, buildHandle, buildBouquet].join("\n\n").split("\n");
  const message = "Şakayık şans getirirmiş ama benim en büyük şansım zaten sensin.";

  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (running && view) {
      T += dt;
      if (!drag) yaw += dt * 0.18;
      const W = view.width, H = view.height, wide = innerWidth > 900;
      const cam = ss(0, 9, T);
      // Çiçek sol tarafta duracak, sağ tarafta yüzler açıkta kalacak
      const cx = W * (wide ? 0.23 : 0.5), cy = H * (wide ? 0.46 : 0.44);
      if (glReady && count > 0) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        const values = {
          T, yaw,
          pitch: pitch + (1 - cam) * 0.6,
          fov: (0.82 + 0.18 * cam) * Math.min(W * (wide ? 0.95 : 1.4), H * 1.1) * zoom
        };
        for (const k in values) if (U[k]) gl.uniform1f(U[k], values[k]);
        if (U.size) gl.uniform2f(U.size, W, H);
        if (U.center) gl.uniform2f(U.center, cx, cy);
        gl.drawArrays(gl.TRIANGLES, 0, count);
      }
      drawSky(now / 1000, W, H, cx, cy);
      drawFront(dt, now / 1000, W, H, cx, cy);
      const n = Math.floor(T * 5) % source.length;
      if ($("code")) $("code").textContent = source.slice(Math.max(0, n - 8), n + 1).join("\n");
      if ($("msg")) $("msg").textContent = T > 2 ? message.slice(0, Math.floor((T - 2) * 14)) : "";
      if ($("sign")) $("sign").classList.toggle("show", T > 5);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  const pg = party ? party.getContext("2d") : null;
  const flakes = Array.from({ length: 110 }, (_, i) => ({ x: Math.random(), y: Math.random(), s: Math.random(), kind: i % 4 }));
  function decorate(now) {
    if (running || !pg || !party) return;
    const t = now / 1000, W = party.width = innerWidth, H = party.height = innerHeight;
    pg.clearRect(0, 0, W, H);
    for (const f of flakes) {
      const fall = f.kind === 0;
      const x = (f.x + Math.sin(t * 0.5 + f.s * 9) * 0.02) * W;
      const y = ((f.y + t * (fall ? 0.025 + f.s * 0.03 : -0.006) + 1000) % 1) * H;
      pg.beginPath();
      if (fall) {
        pg.fillStyle = `rgba(240,170,190,${0.35 + f.s * 0.45})`;
        pg.ellipse(x, y, 5 + f.s * 7, 3 + f.s * 3, t * 0.8 + f.s * 7, 0, 7);
      } else {
        pg.fillStyle = `rgba(255,222,170,${0.25 + 0.55 * Math.abs(Math.sin(t * (0.4 + f.s) + f.s * 20))})`;
        pg.arc(x, y, 1.1 + f.s * 2.2, 0, 7);
      }
      pg.fill();
    }
    requestAnimationFrame(decorate);
  }
  requestAnimationFrame(decorate);

  function finishOpening() {
    if (openTimer) { clearTimeout(openTimer); openTimer = null; }
    try {
      if (startEl) {
        startEl.classList.add("gone");
        startEl.style.display = "none";
      }
      initGL();
      T = 0;
      burst = false;
      last = performance.now();
      running = true;
    } finally {
      opening = false;
    }
  }

  function openGift() {
    if (opening || running) return;
    opening = true;
    if (yesBtn) yesBtn.classList.remove("full");
    if (startEl) startEl.classList.add("opening");
    openTimer = setTimeout(finishOpening, 1200);
  }

  const pleas = ["Emin misiniz?", "Bir daha düşünün", "Çok güzel ama", "Kalbim kırılıyor", "Lütfen evet deyin"];
  function refuseGift() {
    if (opening || !noBtn || !yesBtn) return;
    noBtn.textContent = pleas[refused % pleas.length];
    yesBtn.style.fontSize = `${19 + ++refused * 9}px`;
    if (refused >= 6) yesBtn.classList.add("full");
  }

  window.__openGift = openGift;
  window.__refuseGift = refuseGift;
  window.__finishGift = finishOpening;

  if (startEl && boxEl) {
    startEl.addEventListener("pointermove", e => {
      boxEl.style.setProperty("--ry", -35 + (e.clientX / (innerWidth || 1) - 0.5) * 70 + "deg");
    });
  }
  if (view) {
    view.onpointerdown = e => (drag = e);
    view.onpointerup = view.onpointercancel = view.onpointerleave = () => (drag = null);
    view.onpointermove = e => {
      if (!drag) return;
      yaw += (e.clientX - drag.clientX) * 0.008;
      pitch = Math.max(-1.35, Math.min(0, pitch - (e.clientY - drag.clientY) * 0.005));
      drag = e;
    };
  }
  addEventListener("wheel", e => {
    zoom = Math.max(0.6, Math.min(2.4, zoom - e.deltaY * 0.001));
  }, { passive: true });
})();