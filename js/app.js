// Baralho Interativo — física com Matter.js (vista de cima da mesa).
// Sem gravidade: as cartas deslizam, giram e quicam nas bordas.
// Arraste uma carta com o mouse/toque; segure Ctrl e arraste para mover o
// baralho todo (as cartas que ainda estão no monte). Duplo clique vira a carta.
// Solte uma carta sobre outra para empilhar: ela encaixa em cima da pilha.
//
// PILHAS — por que existem: 52 corpos do Matter.js empilhados exatamente no
// mesmo ponto se empurram uns aos outros e EXPLODEM pela tela (foi o que
// aconteceu na primeira versão). Por isso as cartas de uma mesma pilha
// compartilham um "grupo de colisão" negativo do Matter.js (corpos com o
// mesmo grupo negativo nunca colidem entre si) e só voltam a colidir
// normalmente quando saem da pilha. A pilha é, na prática, um monte de
// cartas no mesmo lugar, com um pequeno deslocamento visual entre elas.

(function () {
  'use strict';

  var mesa = document.getElementById('mesa');
  var topoEl = document.querySelector('.topo');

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
  // No celular as cartas eram grandes demais (mínimo de 58px) e o baralho
  // inteiro cobria a mesa: agora o mínimo é 50px, para sobrar espaço livre.
  function tamanhoCarta() {
    var w = Math.max(50, Math.min(88, window.innerWidth * 0.13));
    return { w: Math.round(w), h: Math.round(w * 1.4) };
  }

  var TAM = tamanhoCarta();
  document.documentElement.style.setProperty('--cw', TAM.w + 'px');
  document.documentElement.style.setProperty('--ch', TAM.h + 'px');

  function alturaTopo() {
    return topoEl ? topoEl.offsetHeight : 70;
  }

  // ---- Motor de física: vista de cima, sem gravidade ----
  var engine = Engine.create();
  engine.gravity.x = 0;
  engine.gravity.y = 0;
  var world = engine.world;

  // Paredes nas bordas da tela, para as cartas quicarem sem sair da mesa.
  // A parede de cima fica logo abaixo da barra superior, para nenhuma carta
  // se esconder atrás dela.
  var paredes = [];
  function construirParedes() {
    paredes.forEach(function (p) { Composite.remove(world, p); });
    paredes = [];
    var w = window.innerWidth;
    var h = window.innerHeight;
    var topoH = alturaTopo();
    var g = 120; // espessura da parede (fica fora da tela)
    var opts = { isStatic: true, friction: 0.1, restitution: 0.6 };
    paredes = [
      Bodies.rectangle(w / 2, topoH - g / 2, w + g * 2, g, opts), // topo (abaixo da barra)
      Bodies.rectangle(w / 2, h + g / 2, w + g * 2, g, opts),     // base
      Bodies.rectangle(-g / 2, h / 2, g, h + g * 2, opts),        // esquerda
      Bodies.rectangle(w + g / 2, h / 2, g, h + g * 2, opts)      // direita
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

  var cartas = []; // { id, valor, naipe, corpo, el, noMonte, pileId, z }
  var topZ = 100;

  // Pilhas: id -> { grupo } (grupo de colisão negativo do Matter.js).
  // Todas as cartas de uma pilha compartilham o grupo e, por isso, não
  // colidem entre si — é o que permite empilhar sem explodir o monte.
  var pilhas = {};
  var pilhaSeq = 0;

  function novaPilha() {
    var id = 'p' + (++pilhaSeq);
    pilhas[id] = { grupo: Body.nextGroup(true) };
    return id;
  }

  function centroMesa() {
    return {
      x: window.innerWidth / 2,
      y: (alturaTopo() + window.innerHeight) / 2
    };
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

  // ---- Pilhas: utilidades ----
  function cartasDaPilha(pileId) {
    return cartas
      .filter(function (c) { return c.pileId === pileId; })
      .sort(function (a, b) { return a.z - b.z; });
  }

  function topoDaPilha(pileId) {
    var lista = cartasDaPilha(pileId);
    return lista.length ? lista[lista.length - 1] : null;
  }

  // Pequeno deslocamento visual de uma carta dentro da pilha (a borda das
  // cartas de baixo aparece um pouco — é por essa borda que dá para pegar
  // a pilha inteira arrastando uma carta que não é a de cima).
  function deslocamentoNaPilha(n) {
    return {
      x: ((n % 13) - 6) * 0.9,
      y: (Math.floor(n / 13) - 1.5) * 0.9,
      angulo: ((n % 7) - 3) * 0.012
    };
  }

  // Tira uma carta da pilha dela: volta a colidir normalmente com as outras.
  function destacarDaPilha(carta) {
    if (!carta.pileId) return;
    var pid = carta.pileId;
    carta.pileId = null;
    carta.noMonte = false;
    carta.corpo.collisionFilter.group = 0;
    if (!cartasDaPilha(pid).length) delete pilhas[pid];
  }

  // Encaixa uma carta em cima da pilha da carta-alvo (ou cria uma pilha nova
  // com as duas, se o alvo estiver solto). A carta fica alinhada à de baixo,
  // por cima dela, e passa a fazer parte da pilha.
  function empilharSobre(carta, alvo) {
    var pid;
    var n;
    if (alvo.pileId) {
      pid = alvo.pileId;
      n = cartasDaPilha(pid).length;
    } else {
      pid = novaPilha();
      alvo.pileId = pid;
      alvo.noMonte = false;
      alvo.corpo.collisionFilter.group = pilhas[pid].grupo;
      n = 1;
    }
    var topo = topoDaPilha(pid);
    var d = deslocamentoNaPilha(n);
    carta.pileId = pid;
    carta.noMonte = (pid === 'monte');
    carta.corpo.collisionFilter.group = pilhas[pid].grupo;
    carta.z = ++topZ;
    Body.setPosition(carta.corpo, {
      x: topo.corpo.position.x + d.x,
      y: topo.corpo.position.y + d.y
    });
    Body.setAngle(carta.corpo, topo.corpo.angle + d.angulo);
    Body.setVelocity(carta.corpo, { x: 0, y: 0 });
    Body.setAngularVelocity(carta.corpo, 0);
  }

  // Procura uma carta para empilhar em cima da carta solta: a carta de cima
  // que estiver sob o PONTO ONDE O USUÁRIO SOLTOU (posição do ponteiro).
  // Usa o ponteiro, e não o centro da carta arrastada, porque a mola do
  // arraste faz a carta ficar um pouco atrás do dedo/mouse — e a intenção
  // de quem solta é o lugar onde o ponteiro está, sobre a outra carta.
  function alvoParaEmpilhar(carta, ponto) {
    var achados = Query.point(corpos(), ponto).filter(function (b) {
      return b.cartaRef !== carta;
    });
    if (!achados.length) return null;
    achados.sort(function (a, b) { return b.cartaRef.z - a.cartaRef.z; });
    return achados[0].cartaRef;
  }

  function montarBaralho() {
    var c = centroMesa();
    var grupoMonte = Body.nextGroup(true);
    pilhas['monte'] = { grupo: grupoMonte };
    var id = 0;
    NAIPES.forEach(function (naipe) {
      VALORES.forEach(function (valor) {
        var d = deslocamentoNaPilha(id);
        var carta = {
          id: id,
          valor: valor,
          naipe: naipe,
          noMonte: true,
          pileId: 'monte',
          z: id + 1
        };
        // Monte no centro, com um pequeno deslocamento/ângulo por carta.
        // Como todas compartilham o grupo de colisão do monte, elas NÃO se
        // empurram — o monte fica parado no centro, com a mesa livre ao redor.
        carta.corpo = Bodies.rectangle(
          c.x + d.x,
          c.y + d.y,
          TAM.w, TAM.h,
          {
            angle: d.angulo,
            friction: 0.15,
            frictionAir: 0.03,
            restitution: 0.35,
            density: 0.001,
            collisionFilter: { group: grupoMonte }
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
  var arraste = null; // { tipo: 'carta'|'pilha', cartas: [...], restricao, ultimoX, ultimoY, vx, vy, moveu }
  var recolhendo = false;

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

    var pilha = carta.pileId ? cartasDaPilha(carta.pileId) : null;
    var ehTopo = !pilha || topoDaPilha(carta.pileId) === carta;

    if (pilha && pilha.length > 1 && (e.ctrlKey || !ehTopo)) {
      // Ctrl + arrastar, ou arrastar uma carta que não é a de cima da pilha
      // (pegando pela borda que aparece): move a pilha toda junta.
      arraste = { tipo: 'pilha', cartas: pilha.slice(), ultimoX: p.x, ultimoY: p.y, vx: 0, vy: 0, moveu: false };
      pilha.forEach(function (c) { trazerParaFrente(c); c.el.classList.add('arrastando'); });
    } else {
      // Arraste de uma carta só: ela sai da pilha e volta a colidir
      // normalmente; a mola entre o ponteiro e a carta dá inércia ao soltar.
      if (pilha) destacarDaPilha(carta);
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

    if (arraste.tipo === 'pilha') {
      // Move todas as cartas da pilha juntas, mantendo o deslocamento relativo.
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
      var carta = arraste.cartas[0];
      Composite.remove(world, arraste.restricao);
      // Soltou sobre outra carta? Encaixa em cima dela (empilha).
      // Se não, solta com inércia: a carta continua deslizando.
      var alvo = alvoParaEmpilhar(carta, { x: arraste.ultimoX, y: arraste.ultimoY });
      if (alvo) {
        empilharSobre(carta, alvo);
      } else {
        Body.setVelocity(carta.corpo, { x: arraste.vx, y: arraste.vy });
      }
    }
    // No arraste de pilha, a velocidade já foi aplicada a cada movimento.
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
    // Um toque simples (sem arrastar) conta para o toque duplo — por isso
    // só ignora quando houve arraste de verdade.
    if (!el || (arraste && arraste.moveu)) return;
    var agora = Date.now();
    if (agora - ultimoToque.tempo < 320 && ultimoToque.id === el.dataset.id) {
      el.classList.toggle('verso');
      ultimoToque.tempo = 0;
    } else {
      ultimoToque = { tempo: agora, id: el.dataset.id };
    }
  });

  // ---- Embaralhar: espalha as cartas pela mesa, viradas para cima ----
  // Com margens nas bordas e numa área menor que a tela, para sempre sobrar
  // espaço livre na mesa — antes as cartas cobriam a tela inteira.
  document.getElementById('btn-embaralhar').addEventListener('click', function () {
    recolhendo = false;
    pilhas = {};
    var w = window.innerWidth;
    var h = window.innerHeight;
    var topoH = alturaTopo();
    var margemX = Math.max(TAM.w, w * 0.10);
    var minY = topoH + TAM.h / 2 + 12;
    var maxY = h - TAM.h / 2 - 12;
    var minX = margemX;
    var maxX = w - margemX;
    cartas.forEach(function (c, i) {
      c.noMonte = false;
      c.pileId = null;
      c.corpo.collisionFilter.group = 0;
      c.el.classList.remove('verso'); // espalha viradas para cima, para ver o baralho
      c.z = i + 1;
      Body.setPosition(c.corpo, {
        x: minX + Math.random() * Math.max(50, maxX - minX),
        y: minY + Math.random() * Math.max(50, maxY - minY)
      });
      Body.setAngle(c.corpo, (Math.random() - 0.5) * Math.PI * 2);
      var ang = Math.random() * Math.PI * 2;
      var vel = 4 + Math.random() * 5;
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
      var d = deslocamentoNaPilha(i);
      var alvoX = c.x + d.x;
      var alvoY = c.y + d.y;
      var alvoAng = d.angulo;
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
      // De volta ao monte: todas compartilham o grupo de colisão do monte,
      // para ficarem empilhadas sem se empurrar.
      var grupoMonte = Body.nextGroup(true);
      pilhas = { monte: { grupo: grupoMonte } };
      cartas.forEach(function (carta, i) {
        carta.noMonte = true;
        carta.pileId = 'monte';
        carta.corpo.collisionFilter.group = grupoMonte;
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
