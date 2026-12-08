// Baralho Interativo — física com Matter.js (vista de cima da mesa).
// Sem gravidade: as cartas deslizam, giram e quicam nas bordas.
// Arraste uma carta com o mouse/toque; segure Ctrl e arraste para mover o
// baralho todo (as cartas que ainda estão no monte). Duplo clique vira a carta.

(function () {
  'use strict';

  var mesa = document.getElementById('mesa');

  if (typeof Matter === 'undefined') {
    mesa.innerHTML = '<p style="padding:2rem">Não foi possível carregar o Matter.js. Verifique a conexão e recarregue a página.</p>';
    return;
  }

  var Engine = Matter.Engine;
  var Bodies = Matter.Bodies;
  var Body = Matter.Body;
  var Composite = Matter.Composite;
  var Constraint = Matter.Constraint;
  var Query = Matter.Query;

  // ---- Tamanho das cartas (responsivo) ----
  function tamanhoCarta() {
    var w = Math.max(58, Math.min(88, window.innerWidth * 0.085));
    return { w: Math.round(w), h: Math.round(w * 1.4) };
  }

  var TAM = tamanhoCarta();
  document.documentElement.style.setProperty('--cw', TAM.w + 'px');
  document.documentElement.style.setProperty('--ch', TAM.h + 'px');

  // ---- Motor de física: vista de cima, sem gravidade ----
  var engine = Engine.create();
  engine.gravity.x = 0;
  engine.gravity.y = 0;
  var world = engine.world;

  // Paredes nas bordas da tela, para as cartas quicarem sem sair da mesa.
  var paredes = [];
  function construirParedes() {
    paredes.forEach(function (p) { Composite.remove(world, p); });
    paredes = [];
    var w = window.innerWidth;
    var h = window.innerHeight;
    var g = 120; // espessura da parede (fica fora da tela)
    var opts = { isStatic: true, friction: 0.1, restitution: 0.6 };
    paredes = [
      Bodies.rectangle(w / 2, -g / 2, w + g * 2, g, opts),       // topo
      Bodies.rectangle(w / 2, h + g / 2, w + g * 2, g, opts),    // base
      Bodies.rectangle(-g / 2, h / 2, g, h + g * 2, opts),       // esquerda
      Bodies.rectangle(w + g / 2, h / 2, g, h + g * 2, opts)     // direita
    ];
    paredes.forEach(function (p) { Composite.add(world, p); });
  }
  construirParedes();

  // ---- As 52 cartas ----
  var NAIPES = [
    { simbolo: '\u2660', nome: 'espadas', cor: 'preta' },    // ♠
    { simbolo: '\u2665', nome: 'copas', cor: 'vermelha' },   // ♥
    { simbolo: '\u2666', nome: 'ouros', cor: 'vermelha' },   // ♦
    { simbolo: '\u2663', nome: 'paus', cor: 'preta' }         // ♣
  ];
  var VALORES = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

  var cartas = []; // { id, valor, naipe, corpo, el, noMonte, z }
  var topZ = 100;

  function centroMesa() {
    return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  }

  function criarCartaEl(carta) {
    var el = document.createElement('div');
    el.className = 'carta verso'; // começa virada para baixo, como um monte de verdade
    el.dataset.id = carta.id;
    el.innerHTML =
      '<div class="carta-inner">' +
        '<div class="face frente ' + carta.naipe.cor + '">' +
          '<div class="canto topo"><span class="valor">' + carta.valor + '</span>' +
          '<span class="naipe">' + carta.naipe.simbolo + '</span></div>' +
          '<div class="centro">' + carta.naipe.simbolo + '</div>' +
          '<div class="canto baixo"><span class="valor">' + carta.valor + '</span>' +
          '<span class="naipe">' + carta.naipe.simbolo + '</span></div>' +
        '</div>' +
        '<div class="face verso-face"><span class="marca">' + carta.naipe.simbolo + '</span></div>' +
      '</div>';
    mesa.appendChild(el);
    return el;
  }

  function montarBaralho() {
    var c = centroMesa();
    var id = 0;
    NAIPES.forEach(function (naipe) {
      VALORES.forEach(function (valor) {
        var carta = {
          id: id,
          valor: valor,
          naipe: naipe,
          noMonte: true,
          z: id + 1
        };
        // Monte no centro, com um pequeno deslocamento/ângulo aleatório
        // para parecer um baralho de verdade empilhado.
        carta.corpo = Bodies.rectangle(
          c.x + (Math.random() - 0.5) * 10,
          c.y + (Math.random() - 0.5) * 10,
          TAM.w, TAM.h,
          {
            angle: (Math.random() - 0.5) * 0.3,
            friction: 0.15,
            frictionAir: 0.03,
            restitution: 0.35,
            density: 0.001
          }
        );
        carta.corpo.cartaRef = carta;
        carta.el = criarCartaEl(carta);
        cartas.push(carta);
        Composite.add(world, carta.corpo);
        id++;
      });
    });
  }
  montarBaralho();

  function corpos() {
    return cartas.map(function (c) { return c.corpo; });
  }

  function cartaSobPonto(x, y) {
    var achados = Query.point(corpos(), { x: x, y: y });
    if (!achados.length) return null;
    // Se várias cartas estão sob o ponto (monte empilhado), pega a de cima.
    achados.sort(function (a, b) { return b.cartaRef.z - a.cartaRef.z; });
    return achados[0].cartaRef;
  }

  // ---- Arraste ----
  var arraste = null; // { tipo: 'carta'|'monte', cartas: [...], restricao, ultimoX, ultimoY, vx, vy, moveu }

  function posPonteiro(e) {
    return { x: e.clientX, y: e.clientY };
  }

  function trazerParaFrente(carta) {
    carta.z = ++topZ;
    carta.el.style.zIndex = carta.z;
  }

  mesa.addEventListener('pointerdown', function (e) {
    if (arraste) return;
    var p = posPonteiro(e);
    var carta = cartaSobPonto(p.x, p.y);
    if (!carta) return;
    e.preventDefault();
    recolhendo = false;

    var monte = cartas.filter(function (c) { return c.noMonte; });
    if (e.ctrlKey && carta.noMonte && monte.length > 1) {
      // Ctrl + arrastar sobre o monte: move o baralho todo junto.
      arraste = { tipo: 'monte', cartas: monte.slice(), ultimoX: p.x, ultimoY: p.y, vx: 0, vy: 0, moveu: false };
      monte.forEach(function (c) { trazerParaFrente(c); c.el.classList.add('arrastando'); });
    } else {
      // Arraste de uma carta só: mola entre o ponteiro e a carta (dá inércia ao soltar).
      carta.noMonte = false;
      trazerParaFrente(carta);
      carta.el.classList.add('arrastando');
      var restricao = Constraint.create({
        pointA: { x: p.x, y: p.y },
        body: carta.corpo,
        pointB: { x: 0, y: 0 },
        stiffness: 0.08,
        damping: 0.08,
        length: 0
      });
      Composite.add(world, restricao);
      arraste = { tipo: 'carta', cartas: [carta], restricao: restricao, ultimoX: p.x, ultimoY: p.y, vx: 0, vy: 0, moveu: false };
    }
  });

  window.addEventListener('pointermove', function (e) {
    if (!arraste) return;
    var p = posPonteiro(e);
    var dx = p.x - arraste.ultimoX;
    var dy = p.y - arraste.ultimoY;
    if (Math.abs(dx) + Math.abs(dy) > 0) arraste.moveu = true;
    arraste.vx = Math.max(-30, Math.min(30, dx));
    arraste.vy = Math.max(-30, Math.min(30, dy));

    if (arraste.tipo === 'monte') {
      // Move todas as cartas do monte juntas, mantendo o deslocamento relativo.
      arraste.cartas.forEach(function (c) {
        Body.setPosition(c.corpo, { x: c.corpo.position.x + dx, y: c.corpo.position.y + dy });
        Body.setVelocity(c.corpo, { x: arraste.vx, y: arraste.vy });
        Body.setAngularVelocity(c.corpo, 0);
      });
    } else if (arraste.restricao) {
      arraste.restricao.pointA.x = p.x;
      arraste.restricao.pointA.y = p.y;
    }
    arraste.ultimoX = p.x;
    arraste.ultimoY = p.y;
  });

  function fimArraste() {
    if (!arraste) return;
    if (arraste.tipo === 'carta' && arraste.restricao) {
      // Soltar com inércia: a carta continua deslizando com a velocidade do arraste.
      Body.setVelocity(arraste.cartas[0].corpo, { x: arraste.vx, y: arraste.vy });
      Composite.remove(world, arraste.restricao);
    }
    // No arraste do monte, a velocidade já foi aplicada a cada movimento.
    arraste.cartas.forEach(function (c) { c.el.classList.remove('arrastando'); });
    arraste = null;
  }
  window.addEventListener('pointerup', fimArraste);
  window.addEventListener('pointercancel', fimArraste);

  // ---- Virar a carta: duplo clique (mouse) ou toque duplo ----
  var ultimoToque = { tempo: 0, id: -1 };
  mesa.addEventListener('dblclick', function (e) {
    var el = e.target.closest ? e.target.closest('.carta') : null;
    if (!el) return;
    el.classList.toggle('verso');
  });
  mesa.addEventListener('pointerup', function (e) {
    var el = e.target.closest ? e.target.closest('.carta') : null;
    if (!el || arraste) return;
    var agora = Date.now();
    if (agora - ultimoToque.tempo < 320 && ultimoToque.id === el.dataset.id) {
      el.classList.toggle('verso');
      ultimoToque.tempo = 0;
    } else {
      ultimoToque = { tempo: agora, id: el.dataset.id };
    }
  });

  // ---- Embaralhar: espalha as cartas pela mesa, viradas para cima ----
  var recolhendo = false;

  document.getElementById('btn-embaralhar').addEventListener('click', function () {
    recolhendo = false;
    var margem = 70;
    var w = window.innerWidth;
    var h = window.innerHeight;
    cartas.forEach(function (c, i) {
      c.noMonte = false;
      c.el.classList.remove('verso'); // espalha viradas para cima, para ver o baralho
      c.z = i + 1;
      Body.setPosition(c.corpo, {
        x: margem + Math.random() * Math.max(50, w - margem * 2),
        y: margem + 60 + Math.random() * Math.max(50, h - margem * 2 - 60)
      });
      Body.setAngle(c.corpo, (Math.random() - 0.5) * Math.PI * 2);
      var ang = Math.random() * Math.PI * 2;
      var vel = 6 + Math.random() * 9;
      Body.setVelocity(c.corpo, { x: Math.cos(ang) * vel, y: Math.sin(ang) * vel });
      Body.setAngularVelocity(c.corpo, (Math.random() - 0.5) * 0.4);
    });
    topZ = cartas.length + 1;
  });

  // ---- Recolher: as cartas voltam para o monte no centro, viradas para baixo ----
  document.getElementById('btn-recolher').addEventListener('click', function () {
    recolhendo = true;
  });

  function passoRecolher() {
    if (!recolhendo) return;
    var c = centroMesa();
    var todasNoLugar = true;
    cartas.forEach(function (carta, i) {
      var alvoX = c.x + ((i % 13) - 6) * 1.5;
      var alvoY = c.y + (Math.floor(i / 13) - 1.5) * 1.5;
      var alvoAng = ((i % 7) - 3) * 0.02;
      var dx = alvoX - carta.corpo.position.x;
      var dy = alvoY - carta.corpo.position.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > 14) {
        todasNoLugar = false;
        Body.setVelocity(carta.corpo, { x: dx * 0.12, y: dy * 0.12 });
        Body.setAngularVelocity(carta.corpo, (alvoAng - carta.corpo.angle) * 0.1);
      } else {
        Body.setPosition(carta.corpo, { x: alvoX, y: alvoY });
        Body.setVelocity(carta.corpo, { x: 0, y: 0 });
        Body.setAngle(carta.corpo, alvoAng);
        Body.setAngularVelocity(carta.corpo, 0);
      }
    });
    if (todasNoLugar) {
      recolhendo = false;
      cartas.forEach(function (carta, i) {
        carta.noMonte = true;
        carta.z = i + 1;
        carta.el.classList.add('verso');
      });
      topZ = cartas.length + 1;
    }
  }

  // ---- Loop principal: física + sincronização com o DOM ----
  function loop() {
    Engine.update(engine, 1000 / 60);
    passoRecolher();
    cartas.forEach(function (carta) {
      var p = carta.corpo.position;
      carta.el.style.transform =
        'translate(' + p.x + 'px, ' + p.y + 'px) rotate(' + carta.corpo.angle + 'rad)';
      carta.el.style.zIndex = carta.z;
    });
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // ---- Redimensionar: reconstrói as paredes ----
  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(construirParedes, 150);
  });
})();
