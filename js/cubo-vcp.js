// ══════════════════════════════════════════════════════════════════════
//  Cubo dourado da Vibe Coding Process (o mesmo do site deles: assets/js/cubo.js em
//  vibecodingprocess), desenhado em canvas 2D: gira de verdade, sem nenhuma escrita, só movimento,
//  com as faíscas orbitando. Toque no cubo e ele dá uma girada rápida. Leve: pausa fora da tela,
//  com a aba escondida e fica parado pra quem pede menos movimento.
// ══════════════════════════════════════════════════════════════════════
(function () {
  'use strict';
  var alvo = document.getElementById('cuboRodape');
  if (!alvo) return;

  var VERTICES = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
  var FACES = [[5,4,7,6],[0,1,2,3],[4,0,3,7],[1,5,6,2],[4,5,1,0],[3,2,6,7]];
  var ARESTAS = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];

  function girar(p, ry, rx) {
    var cy = Math.cos(ry), sy = Math.sin(ry), x1 = p[0] * cy + p[2] * sy, z1 = -p[0] * sy + p[2] * cy;
    var cx = Math.cos(rx), sx = Math.sin(rx);
    return [x1, p[1] * cx - z1 * sx, p[1] * sx + z1 * cx];
  }
  function caminho(ctx, f, pts) {
    ctx.beginPath(); ctx.moveTo(pts[f[0]][0], pts[f[0]][1]);
    for (var k = 1; k < 4; k++) ctx.lineTo(pts[f[k]][0], pts[f[k]][1]);
    ctx.closePath();
  }
  function linha(ctx, a, b) { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }

  function desenhar(ctx, o) {
    var dist = 4.2, ouro = '#e4c97e';
    var p3 = VERTICES.map(function (v) { return girar(v, o.rotY, o.rotX); });
    var pts = p3.map(function (p) { var s = (o.tamanho * dist) / (p[2] + dist); return [o.cx + p[0] * s, o.cy + p[1] * s]; });
    var faces = FACES.map(function (f, i) {
      var a = pts[f[0]], b = pts[f[1]], c = pts[f[2]];
      var giro = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      var z = f.reduce(function (s, k) { return s + p3[k][2]; }, 0) / 4;
      return { f: f, i: i, frente: giro > 0, z: z };
    }).sort(function (p, q) { return q.z - p.z; });
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    faces.forEach(function (face) { // faces de trás: só o contorno, apagado
      if (face.frente) return;
      caminho(ctx, face.f, pts); ctx.strokeStyle = 'rgba(201,168,76,0.35)'; ctx.lineWidth = o.tamanho * 0.02; ctx.stroke();
    });
    faces.forEach(function (face) { // faces da frente: só o véu dourado
      if (!face.frente) return;
      caminho(ctx, face.f, pts); ctx.fillStyle = 'rgba(201,168,76,0.07)'; ctx.fill();
    });
    ctx.strokeStyle = 'rgba(201,168,76,0.28)'; ctx.lineWidth = o.tamanho * 0.11;
    ARESTAS.forEach(function (e) { linha(ctx, pts[e[0]], pts[e[1]]); });
    ctx.strokeStyle = ouro; ctx.lineWidth = o.tamanho * 0.035;
    faces.forEach(function (face) { if (face.frente) { caminho(ctx, face.f, pts); ctx.stroke(); } });
    for (var i = 0; i < 7; i++) { // faíscas orbitando
      var a = o.tempo * (0.4 + i * 0.07) + i * 0.9, r = o.tamanho * (1.55 + 0.12 * Math.sin(o.tempo + i));
      ctx.fillStyle = i % 3 === 0 ? '#fff3d0' : 'rgba(228,201,126,0.85)';
      ctx.beginPath(); ctx.arc(o.cx + Math.cos(a) * r, o.cy + Math.sin(a) * r * 0.42, o.tamanho * 0.035, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  var LADO = 132, dpr = Math.min(window.devicePixelRatio || 1, 2);
  var canvas = document.createElement('canvas');
  canvas.width = LADO * dpr; canvas.height = LADO * dpr;
  canvas.style.width = LADO + 'px'; canvas.style.height = LADO + 'px';
  canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'Cubo dourado da Vibe Coding Process, girando');
  alvo.appendChild(canvas);
  var ctx = canvas.getContext('2d'); if (!ctx) return;
  ctx.scale(dpr, dpr);

  var parado = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var leve = document.documentElement.getAttribute('data-leve') === '1';
  var rotY = 0.6, extra = 0, tempo = 0, ultimo = 0, visivel = true, rodando = false;

  function quadro(agora) {
    rodando = false;
    if (!visivel || document.hidden) return; // fora da tela = não gasta bateria
    if (leve && ultimo && agora - ultimo < 30) { agendar(); return; } // aparelho fraco: 30 quadros por segundo
    var dt = ultimo ? Math.min((agora - ultimo) / 1000, 0.1) : 0.016; ultimo = agora;
    tempo += dt; rotY += (0.75 + extra) * dt; extra *= Math.pow(0.12, dt); if (extra < 0.01) extra = 0;
    ctx.clearRect(0, 0, LADO, LADO);
    desenhar(ctx, { cx: LADO / 2, cy: LADO / 2, tamanho: 30, rotY: rotY, rotX: 0.42 + 0.22 * Math.sin(tempo * 0.7), tempo: tempo });
    if (!parado) agendar();
  }
  function agendar() { if (!rodando) { rodando = true; requestAnimationFrame(quadro); } }

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) { visivel = es[0].isIntersecting; if (visivel) { ultimo = 0; agendar(); } }).observe(alvo);
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { ultimo = 0; agendar(); } });
  alvo.style.cursor = 'pointer';
  alvo.addEventListener('click', function () { extra = 7; if (parado) agendar(); }); // toque: gira rápido e desacelera
  agendar();
})();
