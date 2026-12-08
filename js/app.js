// Baralho Interativo — física com Matter.js (vista de cima da mesa).
// Sem gravidade: as cartas deslizam, giram e quicam nas bordas.
// Arraste uma carta com o mouse/toque; segure Ctrl e arraste para mover o
// baralho todo (as cartas que ainda estão no monte). Duplo clique vira a carta.
// Solte uma carta sobre outra para empilhar: ela encaixa em cima da pilha.
//
// Etapa 1 (base de melhorias): seletor de modos (só Livre por enquanto;
// Paciência, Memória e Blackjack chegam nas próximas etapas), placar,
// Desfazer (pilha de snapshots), seleção múltipla (Shift + clique),
// zoom na carta (segurar parada ~450ms), sons sintetizados (WebAudio),
// mesa de feltro, flip com elevação, verso mais trabalhado e arraste do
// monte com dois dedos no celular.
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
  var lupaEl = document.getElementById('lupa');
  var lupaCartaEl = document.getElementById('lupa-carta');
  var placarPontosEl = document.getElementById('placar-pontos');
  var placarMovimentosEl = document.getElementById('placar-movimentos');
  var btnDesfazer = document.getElementById('btn-desfazer');
  var btnSom = document.getElementById('btn-som');
  var btnMesa = document.getElementById('btn-mesa');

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
        '<div class="face verso-face"><div class="verso-naipes">' +
          '<span>\u2660</span><span>\u2665</span><span>\u2666</span><span>\u2663</span>' +
        '</div></div>' +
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

  function cartaPorId(id) {
    for (var i = 0; i < cartas.length; i++) {
      if (cartas[i].id === id) return cartas[i];
    }
    return null;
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

  // ---- Modo de jogo (etapa 1: só o Livre funciona) ----
  // Estrutura pronta para as próximas etapas: Paciência, Memória e
  // Blackjack vão plugar aqui, cada um com suas regras e placar.
  var modoAtual = 'livre';
  function switchMode(modo) {
    if (modo !== 'livre') return false; // jogos "em breve": botões desabilitados
    modoAtual = modo;
    Array.prototype.forEach.call(document.querySelectorAll('.modo'), function (btn) {
      var ativo = btn.dataset.modo === modo;
      btn.classList.toggle('ativo', ativo);
      btn.setAttribute('aria-pressed', ativo ? 'true' : 'false');
    });
    return true;
  }
  Array.prototype.forEach.call(document.querySelectorAll('.modo'), function (btn) {
    btn.addEventListener('click', function () {
      if (btn.disabled) return;
      switchMode(btn.dataset.modo);
    });
  });

  // ---- Placar ----
  var pontos = 0; // no modo Livre fica em 0 por enquanto
  var movimentos = 0;
  function atualizarPlacar() {
    if (placarPontosEl) placarPontosEl.textContent = String(pontos);
    if (placarMovimentosEl) placarMovimentosEl.textContent = String(movimentos);
  }
  function contarMovimento() {
    movimentos++;
    atualizarPlacar();
  }

  // ---- Desfazer: pilha de snapshots (limite de 30) ----
  // Cada snapshot guarda posição, ângulo, face, pilha, z e grupo de colisão
  // das 52 cartas, mais o mapa de pilhas — o bastante para restaurar o
  // estado exato de antes da ação.
  var LIMITE_DESFAZER = 30;
  var pilhaDesfazer = [];
  function tirarSnapshot() {
    var snapPilhas = {};
    Object.keys(pilhas).forEach(function (pid) { snapPilhas[pid] = pilhas[pid].grupo; });
    return {
      cartas: cartas.map(function (c) {
        return {
          id: c.id,
          x: c.corpo.position.x,
          y: c.corpo.position.y,
          angulo: c.corpo.angle,
          verso: c.el.classList.contains('verso'),
          pileId: c.pileId,
          noMonte: c.noMonte,
          z: c.z,
          grupo: c.corpo.collisionFilter.group
        };
      }),
      pilhas: snapPilhas,
      topZ: topZ
    };
  }
  function atualizarBotaoDesfazer() {
    if (btnDesfazer) btnDesfazer.disabled = pilhaDesfazer.length === 0;
  }
  function salvarDesfazer() {
    pilhaDesfazer.push(tirarSnapshot());
    if (pilhaDesfazer.length > LIMITE_DESFAZER) pilhaDesfazer.shift();
    atualizarBotaoDesfazer();
  }
  function restaurarSnapshot(snap) {
    recolhendo = false;
    limparSelecao();
    pilhas = {};
    Object.keys(snap.pilhas).forEach(function (pid) {
      pilhas[pid] = { grupo: snap.pilhas[pid] };
    });
    snap.cartas.forEach(function (s) {
      var c = cartaPorId(s.id);
      if (!c) return;
      c.pileId = s.pileId;
      c.noMonte = s.noMonte;
      c.z = s.z;
      c.corpo.collisionFilter.group = s.grupo;
      Body.setPosition(c.corpo, { x: s.x, y: s.y });
      Body.setAngle(c.corpo, s.angulo);
      Body.setVelocity(c.corpo, { x: 0, y: 0 });
      Body.setAngularVelocity(c.corpo, 0);
      if (s.verso) c.el.classList.add('verso'); else c.el.classList.remove('verso');
      c.el.classList.remove('arrastando', 'selecionada');
    });
    topZ = snap.topZ;
    atualizarBotaoDesfazer();
  }
  function desfazer() {
    if (!pilhaDesfazer.length) return;
    restaurarSnapshot(pilhaDesfazer.pop());
  }
  if (btnDesfazer) btnDesfazer.addEventListener('click', desfazer);

  // ---- Seleção múltipla (Shift + clique) ----
  var selecionadas = {}; // id -> carta
  function alternarSelecao(carta) {
    if (selecionadas[carta.id]) {
      delete selecionadas[carta.id];
      carta.el.classList.remove('selecionada');
    } else {
      selecionadas[carta.id] = carta;
      carta.el.classList.add('selecionada');
    }
  }
  function limparSelecao() {
    Object.keys(selecionadas).forEach(function (id) {
      selecionadas[id].el.classList.remove('selecionada');
    });
    selecionadas = {};
  }

  // ---- Sons sintetizados via WebAudio (sem arquivos) ----
  var audioCtx = null;
  var somLigado = true;
  var ultimoSomDeslizar = 0;
  function ctxAudio() {
    if (!audioCtx) {
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        audioCtx = new AC();
      } catch (e) { audioCtx = null; }
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }
  function somDeslizar() {
    if (!somLigado) return;
    var ctx = ctxAudio();
    if (!ctx) return;
    try {
      var dur = 0.09;
      var buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
      var dados = buf.getChannelData(0);
      for (var i = 0; i < dados.length; i++) {
        dados[i] = (Math.random() * 2 - 1) * (1 - i / dados.length);
      }
      var src = ctx.createBufferSource();
      src.buffer = buf;
      var filtro = ctx.createBiquadFilter();
      filtro.type = 'lowpass';
      filtro.frequency.value = 1800;
      var ganho = ctx.createGain();
      ganho.gain.setValueAtTime(0.12, ctx.currentTime);
      ganho.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      src.connect(filtro);
      filtro.connect(ganho);
      ganho.connect(ctx.destination);
      src.start();
    } catch (e) { /* sem som, sem erro */ }
  }
  function tocarDeslizarComLimite() {
    var agora = Date.now();
    if (agora - ultimoSomDeslizar < 140) return;
    ultimoSomDeslizar = agora;
    somDeslizar();
  }
  function somBater() {
    if (!somLigado) return;
    var ctx = ctxAudio();
    if (!ctx) return;
    try {
      var osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(120, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(55, ctx.currentTime + 0.12);
      var ganho = ctx.createGain();
      ganho.gain.setValueAtTime(0.25, ctx.currentTime);
      ganho.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
      osc.connect(ganho);
      ganho.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.13);
    } catch (e) { /* sem som, sem erro */ }
  }
  function somVirar() {
    if (!somLigado) return;
    var ctx = ctxAudio();
    if (!ctx) return;
    try {
      var osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(950, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(500, ctx.currentTime + 0.05);
      var ganho = ctx.createGain();
      ganho.gain.setValueAtTime(0.12, ctx.currentTime);
      ganho.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.05);
      osc.connect(ganho);
      ganho.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.06);
    } catch (e) { /* sem som, sem erro */ }
  }
  function somVitoria() {
    // Arpejo de vitória — sem uso nesta etapa; os jogos vão usá-lo.
    if (!somLigado) return;
    var ctx = ctxAudio();
    if (!ctx) return;
    try {
      var notas = [523.25, 659.25, 783.99, 1046.5];
      notas.forEach(function (freq, i) {
        var t = ctx.currentTime + i * 0.12;
        var osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        var ganho = ctx.createGain();
        ganho.gain.setValueAtTime(0.15, t);
        ganho.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        osc.connect(ganho);
        ganho.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.23);
      });
    } catch (e) { /* sem som, sem erro */ }
  }
  if (btnSom) btnSom.addEventListener('click', function () {
    somLigado = !somLigado;
    btnSom.textContent = somLigado ? 'Som: on' : 'Som: off';
    btnSom.setAttribute('aria-pressed', somLigado ? 'true' : 'false');
    if (somLigado) somVirar();
  });

  // ---- Mesa de feltro ----
  if (btnMesa) btnMesa.addEventListener('click', function () {
    var feltro = document.body.classList.toggle('mesa-feltro');
    btnMesa.textContent = feltro ? 'Mesa: Feltro' : 'Mesa: Papel';
    btnMesa.setAttribute('aria-pressed', feltro ? 'true' : 'false');
  });

  // ---- Zoom na carta (segurar parada ~450ms) ----
  var zoomTimer = null;
  var zoomInicio = null;
  function mostrarLupa(carta) {
    if (!lupaEl || !lupaCartaEl) return;
    lupaCartaEl.innerHTML =
      '<div class="face frente ' + carta.naipe.cor + '">' +
        '<div class="canto topo"><span class="valor">' + carta.valor + '</span>' +
        '<span class="naipe">' + carta.naipe.simbolo + '</span></div>' +
        '<div class="centro">' + carta.naipe.simbolo + '</div>' +
        '<div class="canto baixo"><span class="valor">' + carta.valor + '</span>' +
        '<span class="naipe">' + carta.naipe.simbolo + '</span></div>' +
      '</div>';
    lupaEl.classList.add('visivel');
    lupaEl.setAttribute('aria-hidden', 'false');
  }
  function esconderLupa() {
    if (!lupaEl) return;
    lupaEl.classList.remove('visivel');
    lupaEl.setAttribute('aria-hidden', 'true');
  }
  function iniciarZoom(carta, p) {
    cancelarZoom();
    zoomInicio = { x: p.x, y: p.y };
    zoomTimer = setTimeout(function () {
      zoomTimer = null;
      mostrarLupa(carta);
    }, 450);
  }
  function cancelarZoom() {
    if (zoomTimer) { clearTimeout(zoomTimer); zoomTimer = null; }
    zoomInicio = null;
    esconderLupa();
  }

  // ---- Arraste ----
  // Ponteiros ativos (por pointerId), para o arraste com dois dedos.
  var ponteirosAtivos = {}; // pointerId -> { x, y }
  function registrarPonteiro(e) {
    ponteirosAtivos[e.pointerId] = { x: e.clientX, y: e.clientY };
  }
  function removerPonteiro(e) {
    delete ponteirosAtivos[e.pointerId];
  }

  var arraste = null; // { tipo: 'carta'|'pilha'|'selecao', cartas: [...], restricao, ultimoX, ultimoY, vx, vy, moveu, pointerId, pilhaOrigemId }
  var snapshotAntesArraste = null;
  var recolhendo = false;

  function posPonteiro(e) {
    return { x: e.clientX, y: e.clientY };
  }

  function trazerParaFrente(carta) {
    carta.z = ++topZ;
    carta.el.style.zIndex = carta.z;
  }

  // Dois dedos no celular: o segundo toque sobre o monte converte um
  // arraste de carta avulsa num arraste da pilha toda — igual ao
  // Ctrl + arrastar no computador.
  function tentarConverterDoisDedos(e) {
    if (!arraste || arraste.tipo !== 'carta') return;
    cancelarZoom();
    var p = posPonteiro(e);
    var segunda = cartaSobPonto(p.x, p.y);
    if (!segunda) return;
    var origemId = arraste.pilhaOrigemId;
    if (!origemId || segunda.pileId !== origemId) return;
    var pilha = cartasDaPilha(origemId);
    if (!pilha.length) return;
    var arrastada = arraste.cartas[0];
    if (arraste.restricao) Composite.remove(world, arraste.restricao);
    arrastada.el.classList.remove('arrastando');
    // A carta arrastada volta para a pilha de origem.
    arrastada.pileId = origemId;
    arrastada.noMonte = (origemId === 'monte');
    if (pilhas[origemId]) arrastada.corpo.collisionFilter.group = pilhas[origemId].grupo;
    var completa = pilha.slice();
    if (completa.indexOf(arrastada) === -1) completa.push(arrastada);
    completa.forEach(function (c) { trazerParaFrente(c); c.el.classList.add('arrastando'); });
    arraste = {
      tipo: 'pilha', cartas: completa,
      ultimoX: p.x, ultimoY: p.y, vx: 0, vy: 0,
      moveu: arraste.moveu, pointerId: e.pointerId, pilhaOrigemId: origemId
    };
  }

  mesa.addEventListener('pointerdown', function (e) {
    registrarPonteiro(e);
    if (arraste) { tentarConverterDoisDedos(e); return; }
    var p = posPonteiro(e);
    var carta = cartaSobPonto(p.x, p.y);
    if (!carta) { limparSelecao(); return; }
    e.preventDefault();
    recolhendo = false;

    // Shift + clique: seleciona/desseleciona, sem arrastar.
    if (e.shiftKey) {
      alternarSelecao(carta);
      cancelarZoom();
      return;
    }
    ctxAudio(); // libera o áudio no primeiro gesto do usuário
    snapshotAntesArraste = tirarSnapshot();

    var nSel = Object.keys(selecionadas).length;
    if (nSel > 1 && selecionadas[carta.id] && !e.ctrlKey) {
      // Arrastar uma carta selecionada move TODAS as selecionadas juntas.
      var lista = Object.keys(selecionadas).map(function (id) { return selecionadas[id]; });
      lista.forEach(function (c) {
        if (c.pileId) destacarDaPilha(c);
        trazerParaFrente(c);
        c.el.classList.add('arrastando');
      });
      arraste = {
        tipo: 'selecao', cartas: lista,
        ultimoX: p.x, ultimoY: p.y, vx: 0, vy: 0, moveu: false, pointerId: e.pointerId
      };
      iniciarZoom(carta, p);
      return;
    }
    if (!selecionadas[carta.id]) limparSelecao();

    var pilha = carta.pileId ? cartasDaPilha(carta.pileId) : null;
    var ehTopo = !pilha || topoDaPilha(carta.pileId) === carta;

    if (pilha && pilha.length > 1 && (e.ctrlKey || !ehTopo)) {
      // Ctrl + arrastar, ou arrastar uma carta que não é a de cima da pilha
      // (pegando pela borda que aparece): move a pilha toda junta.
      arraste = {
        tipo: 'pilha', cartas: pilha.slice(),
        ultimoX: p.x, ultimoY: p.y, vx: 0, vy: 0, moveu: false,
        pointerId: e.pointerId, pilhaOrigemId: carta.pileId
      };
      pilha.forEach(function (c) { trazerParaFrente(c); c.el.classList.add('arrastando'); });
    } else {
      // Arraste de uma carta só: ela sai da pilha e volta a colidir
      // normalmente; a mola entre o ponteiro e a carta dá inércia ao soltar.
      // Guarda a pilha de origem: se um segundo dedo tocar o monte, o
      // arraste vira arraste da pilha toda (ver tentarConverterDoisDedos).
      var pilhaOrigemId = carta.pileId;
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
      arraste = {
        tipo: 'carta', cartas: [carta], restricao: restricao,
        ultimoX: p.x, ultimoY: p.y, vx: 0, vy: 0, moveu: false,
        pointerId: e.pointerId, pilhaOrigemId: pilhaOrigemId
      };
    }
    iniciarZoom(carta, p);
  });

  window.addEventListener('pointermove', function (e) {
    if (!arraste) return;
    var p = posPonteiro(e);
    // Mantém a última posição de CADA ponteiro atualizada, mesmo a do dedo
    // que ainda não está arrastando — sem isso, o segundo dedo daria um
    // salto ao converter o arraste para a pilha.
    var anterior = ponteirosAtivos[e.pointerId];
    var dx = anterior ? p.x - anterior.x : p.x - arraste.ultimoX;
    var dy = anterior ? p.y - anterior.y : p.y - arraste.ultimoY;
    ponteirosAtivos[e.pointerId] = { x: p.x, y: p.y };
    if (arraste.tipo === 'carta' && e.pointerId !== arraste.pointerId) return;
    // Zoom: qualquer deslocamento cancela a lupa (só aparece parada).
    if (zoomTimer && zoomInicio &&
        Math.abs(p.x - zoomInicio.x) + Math.abs(p.y - zoomInicio.y) > 10) {
      cancelarZoom();
    }
    if (Math.abs(dx) + Math.abs(dy) > 0) {
      arraste.moveu = true;
      tocarDeslizarComLimite();
    }
    arraste.vx = Math.max(-30, Math.min(30, dx));
    arraste.vy = Math.max(-30, Math.min(30, dy));

    if (arraste.tipo === 'pilha' || arraste.tipo === 'selecao') {
      // Move todas as cartas juntas, mantendo o deslocamento relativo.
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

  function fimArraste(e) {
    if (e && e.pointerId !== undefined) removerPonteiro(e);
    if (!arraste) { cancelarZoom(); return; }
    // Dois dedos no monte: soltar um dedo não encerra o arraste da pilha —
    // o dedo que ficou continua movendo.
    if (arraste.tipo === 'pilha' && Object.keys(ponteirosAtivos).length > 0) {
      var resto = ponteirosAtivos[Object.keys(ponteirosAtivos)[0]];
      if (resto) { arraste.ultimoX = resto.x; arraste.ultimoY = resto.y; }
      cancelarZoom();
      return;
    }
    var moveu = arraste.moveu;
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
    // No arraste de pilha ou de seleção, a velocidade já foi aplicada
    // a cada movimento.
    arraste.cartas.forEach(function (c) { c.el.classList.remove('arrastando'); });
    if (moveu && snapshotAntesArraste) {
      pilhaDesfazer.push(snapshotAntesArraste);
      if (pilhaDesfazer.length > LIMITE_DESFAZER) pilhaDesfazer.shift();
      atualizarBotaoDesfazer();
      contarMovimento();
      somBater();
    }
    snapshotAntesArraste = null;
    arraste = null;
    cancelarZoom();
  }
  window.addEventListener('pointerup', fimArraste);
  window.addEventListener('pointercancel', fimArraste);

  // ---- Virar a carta ----
  // Flip com elevação: a classe .virando sobe a carta enquanto gira.
  function virarCartaEl(el) {
    if (cartaPorId(parseInt(el.dataset.id, 10))) salvarDesfazer();
    el.classList.add('virando');
    el.classList.toggle('verso');
    setTimeout(function () { el.classList.remove('virando'); }, 500);
    contarMovimento();
    somVirar();
  }
  // Duplo clique (mouse) vira a carta.
  mesa.addEventListener('dblclick', function (e) {
    var el = e.target.closest ? e.target.closest('.carta') : null;
    if (!el) return;
    virarCartaEl(el);
  });
  // Toque duplo (toque/caneta) vira a carta. O mouse usa o dblclick acima,
  // para um duplo clique não virar duas vezes.
  var ultimoToque = { tempo: 0, id: -1 };
  mesa.addEventListener('pointerup', function (e) {
    if (e.pointerType === 'mouse') return;
    if (Object.keys(ponteirosAtivos).length > 1) return; // dois dedos: sem virar
    var el = e.target.closest ? e.target.closest('.carta') : null;
    // Um toque simples (sem arrastar) conta para o toque duplo — por isso
    // só ignora quando houve arraste de verdade.
    if (!el || (arraste && arraste.moveu)) return;
    var agora = Date.now();
    if (agora - ultimoToque.tempo < 320 && ultimoToque.id === el.dataset.id) {
      virarCartaEl(el);
      ultimoToque.tempo = 0;
    } else {
      ultimoToque = { tempo: agora, id: el.dataset.id };
    }
  });

  // Esc ou clique no vazio limpa a seleção (o clique no vazio já limpa
  // no pointerdown da mesa; o Esc cobre o teclado).
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      limparSelecao();
      cancelarZoom();
    }
  });

  // ---- Embaralhar: espalha as cartas pela mesa, viradas para cima ----
  // Com margens nas bordas e numa área menor que a tela, para sempre sobrar
  // espaço livre na mesa — antes as cartas cobriam a tela inteira.
  document.getElementById('btn-embaralhar').addEventListener('click', function () {
    salvarDesfazer();
    limparSelecao();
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
    contarMovimento();
    somDeslizar();
  });

  // ---- Recolher: as cartas voltam para o monte no centro, viradas para baixo ----
  document.getElementById('btn-recolher').addEventListener('click', function () {
    if (recolhendo) return;
    salvarDesfazer();
    limparSelecao();
    contarMovimento();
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
