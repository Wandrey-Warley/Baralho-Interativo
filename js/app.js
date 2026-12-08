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
// Etapa 3 (Memória e Blackjack): Memória — grade de 24 cartas (12 pares de
// mesmo valor, um de naipe vermelho e um de naipe preto), +10 por par,
// 1 movimento por tentativa, vitória aos 12 pares. Blackjack contra o
// computador — Ás vale 11 ou 1, dealer compra até 17, natural +15,
// vitória +10, empate +5, 1 movimento por rodada. Trocar de modo reinicia
// a mesa daquele modo e zera placar e Desfazer; voltar ao Livre restaura o
// baralho empilhado no centro. As regras puras dos dois jogos operam só
// sobre dados e são expostas em window.__baralhoMemTest e
// window.__baralhoBJTest para o harness de teste.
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

  // HTML interno de uma carta (frente + verso). Usado tanto pelas cartas
  // do modo Livre quanto pelas da Paciência.
  function htmlCartaInner(carta) {
    return '<div class="carta-inner">' +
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
  }

  function criarCartaEl(carta) {
    var el = document.createElement('div');
    el.className = 'carta verso'; // começa virada para baixo, como um monte de verdade
    el.dataset.id = carta.id;
    el.innerHTML = htmlCartaInner(carta);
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

  // Colisão suspensa durante o arraste: guarda a máscara original de cada
  // corpo e zera (não colide com nada). Sem isso, a carta arrastada puxada
  // pela mola atravessa o monte empurrando as outras como um arado — e
  // arrastar a carta do topo espalhava o baralho pela mesa. A colisão
  // volta no fim do arraste (ver restaurarColisao, em fimArraste).
  var colisaoSuspensa = [];
  function suspenderColisao(corpo) {
    for (var i = 0; i < colisaoSuspensa.length; i++) {
      if (colisaoSuspensa[i].corpo === corpo) return;
    }
    colisaoSuspensa.push({ corpo: corpo, mascara: corpo.collisionFilter.mask });
    corpo.collisionFilter.mask = 0;
  }
  function restaurarColisao() {
    colisaoSuspensa.forEach(function (item) {
      item.corpo.collisionFilter.mask = item.mascara;
    });
    colisaoSuspensa.length = 0;
  }

  // Volta as cartas arrastadas exatamente para onde estavam antes do
  // arraste (posição, ângulo, pilha e grupo), usando o snapshot tirado
  // no pointerdown. Usado quando o gesto foi só um clique, sem movimento
  // (ver fimArraste): sem isso, a carta ficaria sobreposta ao monte com
  // a colisão ligada e o motor a separaria, espalhando o monte.
  function restaurarArrasteSemMovimento(arraste) {
    if (!snapshotAntesArraste) return;
    var porId = {};
    snapshotAntesArraste.cartas.forEach(function (s) { porId[s.id] = s; });
    arraste.cartas.forEach(function (carta) {
      var s = porId[carta.id];
      if (!s) return;
      carta.pileId = s.pileId;
      carta.noMonte = s.noMonte;
      carta.corpo.collisionFilter.group = s.grupo;
      if (s.pileId && !pilhas[s.pileId]) pilhas[s.pileId] = { grupo: s.grupo };
      Body.setPosition(carta.corpo, { x: s.x, y: s.y });
      Body.setAngle(carta.corpo, s.angulo);
      Body.setVelocity(carta.corpo, { x: 0, y: 0 });
      Body.setAngularVelocity(carta.corpo, 0);
    });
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

  // ---- Modo de jogo ----
  // Livre: física do Matter.js. Paciência, Memória e Blackjack: tabuleiros
  // próprios, sem física (ver as seções de cada jogo, antes do loop
  // principal). Trocar de modo reinicia a mesa daquele modo e zera placar
  // e Desfazer; voltar ao Livre restaura o baralho empilhado no centro.
  var modoAtual = 'livre';
  var dicaEl = document.querySelector('.dica');
  var DICA_LIVRE = dicaEl ? dicaEl.innerHTML : '';
  var DICA_PACIENCIA = 'Arraste as cartas para as colunas ou fundações &bull; Duplo clique envia para a fundação &bull; Clique no monte para virar uma carta &bull; Só o Rei abre uma coluna vazia';
  var DICA_MEMORIA = 'Encontre os 12 pares: mesmo valor, um de naipe vermelho e um de naipe preto &bull; Clique para virar uma carta &bull; Par encontrado vale +10 pontos';
  var DICA_BLACKJACK = 'Chegue o mais perto de 21 sem estourar &bull; Ás vale 11 ou 1 &bull; O dealer compra até 17 &bull; Vitória +10, empate +5, blackjack natural +15';
  function switchMode(modo) {
    if (modo === modoAtual) return true;
    if (modo !== 'livre' && modo !== 'paciencia' && modo !== 'memoria' && modo !== 'blackjack') return false;
    pilhaDesfazer.length = 0;
    atualizarBotaoDesfazer();
    pontos = 0;
    movimentos = 0;
    atualizarPlacar();
    modoAtual = modo;
    Array.prototype.forEach.call(document.querySelectorAll('.modo'), function (btn) {
      var ativo = btn.dataset.modo === modo;
      btn.classList.toggle('ativo', ativo);
      btn.setAttribute('aria-pressed', ativo ? 'true' : 'false');
    });
    var btnEmb = document.getElementById('btn-embaralhar');
    var btnRec = document.getElementById('btn-recolher');
    var livre = modo === 'livre';
    mesa.style.display = livre ? '' : 'none';
    pacienciaEl.hidden = modo !== 'paciencia';
    memoriaEl.hidden = modo !== 'memoria';
    bjEl.hidden = modo !== 'blackjack';
    if (btnEmb) btnEmb.disabled = !livre;
    if (btnRec) btnRec.disabled = !livre;
    if (dicaEl) {
      dicaEl.innerHTML = modo === 'paciencia' ? DICA_PACIENCIA :
        modo === 'memoria' ? DICA_MEMORIA :
        modo === 'blackjack' ? DICA_BLACKJACK : DICA_LIVRE;
    }
    if (modo === 'paciencia') novoJogoSol();
    else if (modo === 'memoria') novoJogoMem();
    else if (modo === 'blackjack') novaRodadaBJ();
    else resetarLivre();
    return true;
  }

  // Volta o modo Livre ao estado inicial: as 52 cartas empilhadas no
  // centro, viradas para baixo, compartilhando o grupo de colisão do monte.
  function resetarLivre() {
    recolhendo = false;
    limparSelecao();
    var c = centroMesa();
    var grupoMonte = Body.nextGroup(true);
    pilhas = { monte: { grupo: grupoMonte } };
    cartas.forEach(function (carta, i) {
      var d = deslocamentoNaPilha(i);
      carta.noMonte = true;
      carta.pileId = 'monte';
      carta.corpo.collisionFilter.group = grupoMonte;
      carta.z = i + 1;
      Body.setPosition(carta.corpo, { x: c.x + d.x, y: c.y + d.y });
      Body.setAngle(carta.corpo, d.angulo);
      Body.setVelocity(carta.corpo, { x: 0, y: 0 });
      Body.setAngularVelocity(carta.corpo, 0);
      carta.el.classList.add('verso');
      carta.el.classList.remove('arrastando', 'selecionada');
    });
    topZ = cartas.length + 1;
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
    pilhaDesfazer.push({ modo: 'livre', dados: tirarSnapshot() });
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
    var item = pilhaDesfazer.pop();
    if (item && item.modo === 'paciencia') restaurarSol(item.dados);
    else if (item && item.dados) restaurarSnapshot(item.dados);
    else if (item) restaurarSnapshot(item); // compat: snapshot direto (etapa 1)
    atualizarBotaoDesfazer();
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
    // Arpejo de vitória — usado pela Paciência ao fechar as 4 fundações.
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
    // Ignora a própria carta arrastada (ela está por cima, no mesmo ponto):
    // o segundo dedo quase sempre cai sobre ela, e não sobre o monte.
    var achados = Query.point(corpos(), p).filter(function (b) {
      return b.cartaRef !== arraste.cartas[0];
    });
    if (!achados.length) return;
    achados.sort(function (a, b) { return b.cartaRef.z - a.cartaRef.z; });
    var segunda = achados[0].cartaRef;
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
    completa.forEach(function (c) { trazerParaFrente(c); c.el.classList.add('arrastando'); suspenderColisao(c.corpo); });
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
        suspenderColisao(c.corpo);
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
      pilha.forEach(function (c) { trazerParaFrente(c); c.el.classList.add('arrastando'); suspenderColisao(c.corpo); });
    } else {
      // Arraste de uma carta só: ela sai da pilha e volta a colidir
      // normalmente; a mola entre o ponteiro e a carta dá inércia ao soltar.
      // Guarda a pilha de origem: se um segundo dedo tocar o monte, o
      // arraste vira arraste da pilha toda (ver tentarConverterDoisDedos).
      // A colisão fica suspensa durante o arraste: sem isso a carta
      // arrastada empurra o monte e espalha o baralho.
      var pilhaOrigemId = carta.pileId;
      if (pilha) destacarDaPilha(carta);
      suspenderColisao(carta.corpo);
      trazerParaFrente(carta);
      carta.el.classList.add('arrastando');
      var restricao = Constraint.create({
        pointA: { x: p.x, y: p.y },
        bodyB: carta.corpo,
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
    // A colisão volta agora (antes de soltar/empilhar), para a carta
    // solta voltar a colidir normalmente com as outras.
    restaurarColisao();
    if (arraste.tipo === 'carta' && arraste.restricao) {
      Composite.remove(world, arraste.restricao);
    }
    if (!moveu) {
      // Clique (ou duplo clique) sem arrastar: a carta volta exatamente
      // para onde estava, sem empilhar nada e sem inércia.
      restaurarArrasteSemMovimento(arraste);
    } else if (arraste.tipo === 'carta' && arraste.restricao) {
      var carta = arraste.cartas[0];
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
      pilhaDesfazer.push({ modo: 'livre', dados: snapshotAntesArraste });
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
  // BUG CORRIGIDO (QA 08/12/2026): antes, as cartas voltavam com colisão
  // normal (grupo 0) e travavam num "engarrafamento" ao redor do centro —
  // o monte nunca se formava e o Recolher nunca terminava. Agora, ao clicar
  // em Recolher, todas já entram no grupo de colisão do monte (negativo):
  // elas não colidem entre si no caminho e deslizam até o centro.
  document.getElementById('btn-recolher').addEventListener('click', function () {
    if (recolhendo) return;
    salvarDesfazer();
    limparSelecao();
    contarMovimento();
    var grupoMonte = Body.nextGroup(true);
    pilhas = { monte: { grupo: grupoMonte } };
    cartas.forEach(function (carta) {
      carta.noMonte = true;
      carta.pileId = 'monte';
      carta.corpo.collisionFilter.group = grupoMonte;
    });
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

  // ---- Paciência (Klondike) — etapa 2 ----
  // Tabuleiro próprio, sem física: o estado é um modelo puro (pilhas de
  // {id, faceUp}) e o render posiciona os elementos .sol-carta. O modo
  // Livre não é tocado: ao voltar para ele, o monte é remontado no centro
  // (ver resetarLivre). As regras puras (podeSobreTableau, podeNaFundacao,
  // verificarVitoriaSol, criarEstadoSol, reciclarMonteSol) operam só sobre
  // dados e são expostas em window.__baralhoSolTest para o harness de teste.
  var pacienciaEl = document.getElementById('paciencia');
  var solArea = document.getElementById('sol-area');
  var solVitoriaEl = document.getElementById('sol-vitoria');

  var solEls = {}; // id -> elemento .sol-carta
  var solPos = {}; // id -> {x, y} (posição base atual, usada no arraste)
  var solEstado = null; // { tableau: [7][{id,faceUp}], foundations: [4][...], stock: [], waste: [] }
  var solVenceu = false;
  var solArraste = null; // { cards, origem, pointerId, startX, startY, moveu }
  var solZonas = { estoque: null, descarte: null, fundacoes: [], tableau: [] };

  // A=1 ... K=13.
  function rankCarta(carta) { return VALORES.indexOf(carta.valor) + 1; }

  // Pode a primeira carta da sequência arrastada ir sobre o topo do
  // tableau? Sequência decrescente alternando as cores; coluna vazia só
  // aceita Rei.
  function podeSobreTableau(primeira, alvoTopo) {
    if (!alvoTopo) return rankCarta(primeira) === 13;
    return primeira.naipe.cor !== alvoTopo.naipe.cor &&
      rankCarta(primeira) === rankCarta(alvoTopo) - 1;
  }
  // Pode uma carta ir para a fundação? Vazia só aceita Ás; depois, mesmo
  // naipe em ordem crescente. A fundação é uma pilha de {id, faceUp}.
  function podeNaFundacao(carta, fundacao) {
    if (!fundacao.length) return rankCarta(carta) === 1;
    var topo = cartaPorId(fundacao[fundacao.length - 1].id);
    return carta.naipe.nome === topo.naipe.nome &&
      rankCarta(carta) === rankCarta(topo) + 1;
  }
  function verificarVitoriaSol(estado) {
    return estado.foundations.every(function (f) { return f.length === 13; });
  }

  function embaralharIds() {
    var ids = [];
    for (var i = 0; i < 52; i++) ids.push(i);
    for (var i = ids.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = ids[i]; ids[i] = ids[j]; ids[j] = t;
    }
    return ids;
  }
  // Distribuição inicial: coluna 1 com 1 carta ... coluna 7 com 7 (28);
  // só a última de cada coluna virada para cima; o resto (24) no monte.
  function criarEstadoSol(ordemIds) {
    var estado = { tableau: [], foundations: [[], [], [], []], stock: [], waste: [] };
    var k = 0;
    for (var i = 0; i < 7; i++) {
      var col = [];
      for (var j = 0; j <= i; j++) col.push({ id: ordemIds[k++], faceUp: j === i });
      estado.tableau.push(col);
    }
    for (; k < 52; k++) estado.stock.push({ id: ordemIds[k], faceUp: false });
    return estado;
  }
  // Reciclar o monte: o descarte volta para o monte, invertido — a carta
  // que estava no topo do descarte fica embaixo, e a primeira virada volta
  // a ser a primeira a sair.
  function reciclarMonteSol(estado) {
    estado.stock = estado.waste.slice().reverse();
    estado.stock.forEach(function (c) { c.faceUp = false; });
    estado.waste = [];
  }

  // ---- Layout do tabuleiro ----
  // 7 colunas cabem em qualquer tela: a largura da carta é calculada da
  // largura da janela. Linha de cima: monte, descarte, 4 fundações
  // (alinhadas às colunas 4–7). O rodapé reserva 54px embaixo.
  function layoutSol() {
    var w = window.innerWidth;
    var h = window.innerHeight;
    var topoY = alturaTopo();
    var gap = w < 640 ? 6 : 8;
    var pad = 10;
    var cw = Math.floor((w - pad * 2 - 6 * gap) / 7);
    cw = Math.max(34, Math.min(96, cw));
    var ch = Math.round(cw * 1.4);
    var totalW = 7 * cw + 6 * gap;
    var x0 = Math.round((w - totalW) / 2);
    var topY = topoY + 10;
    var tabY = topY + ch + 14;
    var areaH = Math.max(120, h - tabY - 54 - 8);
    return {
      cw: cw, ch: ch, gap: gap, x0: x0, topY: topY, tabY: tabY, areaH: areaH,
      colX: function (i) { return x0 + i * (cw + gap); },
      fundX: function (i) { return x0 + (3 + i) * (cw + gap); },
      stockX: x0,
      wasteX: x0 + (cw + gap)
    };
  }

  function posicionarZona(zona, x, y, w, h) {
    if (!zona) return;
    zona.style.left = x + 'px';
    zona.style.top = y + 'px';
    zona.style.width = w + 'px';
    zona.style.height = h + 'px';
  }

  function posicionarSolCarta(id, x, y, z, faceUp) {
    var el = solEls[id];
    if (!el) return;
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.zIndex = z;
    el.style.transform = '';
    el.classList.remove('arrastando', 'sol-estoque');
    if (faceUp) el.classList.remove('verso'); else el.classList.add('verso');
    solPos[id] = { x: x, y: y };
  }

  // Renderiza o estado inteiro: zonas e cartas. É o que faz a carta
  // "voltar ao lugar" quando o destino é inválido — basta re-renderizar.
  function renderSol() {
    if (!solEstado) return;
    var L = layoutSol();
    pacienciaEl.style.setProperty('--sw', L.cw + 'px');
    pacienciaEl.style.setProperty('--sh', L.ch + 'px');
    posicionarZona(solZonas.estoque, L.stockX, L.topY, L.cw, L.ch);
    posicionarZona(solZonas.descarte, L.wasteX, L.topY, L.cw, L.ch);
    for (var f = 0; f < 4; f++) posicionarZona(solZonas.fundacoes[f], L.fundX(f), L.topY, L.cw, L.ch);
    for (var c = 0; c < 7; c++) posicionarZona(solZonas.tableau[c], L.colX(c), L.tabY, L.cw, L.areaH);
    if (solZonas.estoque) solZonas.estoque.classList.toggle('vazio', solEstado.stock.length === 0);

    solEstado.stock.forEach(function (entry, i) {
      posicionarSolCarta(entry.id, L.stockX, L.topY, 10 + i, false);
      solEls[entry.id].classList.add('sol-estoque'); // não intercepta o clique na zona
    });
    solEstado.waste.forEach(function (entry, i) {
      posicionarSolCarta(entry.id, L.wasteX, L.topY, 20 + i, true);
    });
    for (var f2 = 0; f2 < 4; f2++) {
      solEstado.foundations[f2].forEach(function (entry, i) {
        posicionarSolCarta(entry.id, L.fundX(f2), L.topY, 30 + i, true);
      });
    }
    // Colunas: cartas viradas para baixo com deslocamento pequeno, viradas
    // para cima com deslocamento maior; se a coluna não cabe na altura
    // disponível, os deslocamentos são comprimidos.
    var offDownBase = Math.max(6, Math.round(L.ch * 0.06));
    var offUpBase = Math.max(16, Math.round(L.ch * 0.20));
    for (var c2 = 0; c2 < 7; c2++) {
      var col = solEstado.tableau[c2];
      var nDown = 0, nUp = 0;
      col.forEach(function (entry) { if (entry.faceUp) nUp++; else nDown++; });
      var preciso = L.ch + nDown * offDownBase + Math.max(0, nUp - 1) * offUpBase;
      var escala = 1;
      if (preciso > L.areaH && preciso > L.ch) {
        escala = Math.max(0.25, (L.areaH - L.ch) / (preciso - L.ch));
      }
      var offDown = Math.max(4, offDownBase * escala);
      var offUp = Math.max(4, offUpBase * escala);
      var y = L.tabY;
      col.forEach(function (entry, j) {
        posicionarSolCarta(entry.id, L.colX(c2), y, 100 + c2 * 20 + j, entry.faceUp);
        if (j < col.length - 1) y += entry.faceUp ? offUp : offDown;
      });
    }
  }

  // ---- Desfazer na Paciência ----
  function salvarDesfazerSol() {
    pilhaDesfazer.push({
      modo: 'paciencia',
      dados: JSON.parse(JSON.stringify({
        estado: solEstado, pontos: pontos, movimentos: movimentos, venceu: solVenceu
      }))
    });
    if (pilhaDesfazer.length > LIMITE_DESFAZER) pilhaDesfazer.shift();
    atualizarBotaoDesfazer();
  }
  function restaurarSol(dados) {
    solEstado = dados.estado;
    pontos = dados.pontos;
    movimentos = dados.movimentos;
    solVenceu = dados.venceu;
    atualizarPlacar();
    if (solVenceu) mostrarVitoriaSol(); else esconderVitoriaSol();
    renderSol();
  }

  // ---- Jogadas ----
  function aplicarMovimentoSol(origem, destino) {
    salvarDesfazerSol();
    var movidas;
    if (origem.tipo === 'tableau') {
      movidas = solEstado.tableau[origem.col].splice(origem.idx);
    } else { // descarte: só a carta de cima
      movidas = [solEstado.waste.pop()];
    }
    if (destino.tipo === 'tableau') {
      var dest = solEstado.tableau[destino.col];
      movidas.forEach(function (m) { m.faceUp = true; dest.push(m); });
    } else {
      movidas.forEach(function (m) {
        m.faceUp = true;
        solEstado.foundations[destino.idx].push(m);
      });
      pontos += 10; // carta enviada à fundação
    }
    // A carta de cima da coluna de origem vira automaticamente (+5).
    if (origem.tipo === 'tableau') {
      var colOrig = solEstado.tableau[origem.col];
      if (colOrig.length) {
        var topo = colOrig[colOrig.length - 1];
        if (!topo.faceUp) {
          topo.faceUp = true;
          pontos += 5;
          somVirar();
        }
      }
    }
    contarMovimento();
    somBater();
    if (!solVenceu && verificarVitoriaSol(solEstado)) {
      solVenceu = true;
      pontos += 100; // vitória
      atualizarPlacar();
      mostrarVitoriaSol();
      somVitoria();
    }
    atualizarPlacar();
    renderSol();
  }

  // Clicar no monte vira 1 carta para o descarte; com o monte vazio,
  // recolhe o descarte de volta (-15).
  function comprarDoMonte() {
    if (modoAtual !== 'paciencia' || !solEstado || solVenceu) return;
    if (!solEstado.stock.length && !solEstado.waste.length) return;
    salvarDesfazerSol();
    if (solEstado.stock.length) {
      var c = solEstado.stock.pop();
      c.faceUp = true;
      solEstado.waste.push(c);
      somVirar();
    } else {
      reciclarMonteSol(solEstado);
      pontos -= 15;
      somVirar();
    }
    contarMovimento();
    atualizarPlacar();
    renderSol();
  }

  // Duplo clique: tenta enviar a carta de cima para uma fundação válida.
  function tentarFundacaoAutomatica(origem) {
    var carta;
    if (origem.tipo === 'tableau') {
      var col = solEstado.tableau[origem.col];
      if (origem.idx !== col.length - 1) return false; // só a de cima
      carta = cartaPorId(col[col.length - 1].id);
    } else if (origem.tipo === 'waste') {
      if (!solEstado.waste.length) return false;
      carta = cartaPorId(solEstado.waste[solEstado.waste.length - 1].id);
    } else return false;
    for (var i = 0; i < 4; i++) {
      if (podeNaFundacao(carta, solEstado.foundations[i])) {
        aplicarMovimentoSol(origem, { tipo: 'fundacao', idx: i });
        return true;
      }
    }
    return false;
  }

  function mostrarVitoriaSol() { if (solVitoriaEl) solVitoriaEl.hidden = false; }
  function esconderVitoriaSol() { if (solVitoriaEl) solVitoriaEl.hidden = true; }

  function novoJogoSol() {
    pilhaDesfazer.length = 0;
    atualizarBotaoDesfazer();
    pontos = 0;
    movimentos = 0;
    atualizarPlacar();
    solEstado = criarEstadoSol(embaralharIds());
    solVenceu = false;
    esconderVitoriaSol();
    renderSol();
  }

  // ---- Localizar uma carta no estado ----
  function localizarSol(id) {
    for (var c = 0; c < 7; c++) {
      var col = solEstado.tableau[c];
      for (var j = 0; j < col.length; j++) {
        if (col[j].id === id) return { tipo: 'tableau', col: c, idx: j };
      }
    }
    if (solEstado.waste.length && solEstado.waste[solEstado.waste.length - 1].id === id) {
      return { tipo: 'waste' };
    }
    for (var f = 0; f < 4; f++) {
      var fun = solEstado.foundations[f];
      for (var k = 0; k < fun.length; k++) {
        if (fun[k].id === id) return { tipo: 'fundacao', idx: f };
      }
    }
    for (var s = 0; s < solEstado.stock.length; s++) {
      if (solEstado.stock[s].id === id) return { tipo: 'stock' };
    }
    return null;
  }

  // ---- Alvo da soltura e validação ----
  function solAlvoEm(x, y) {
    var L = layoutSol();
    for (var i = 0; i < 4; i++) {
      var fx = L.fundX(i);
      if (x >= fx - 4 && x <= fx + L.cw + 4 && y >= L.topY - 4 && y <= L.topY + L.ch + 4) {
        return { tipo: 'fundacao', idx: i };
      }
    }
    if (y >= L.tabY - 6) {
      for (var c = 0; c < 7; c++) {
        var cx = L.colX(c);
        if (x >= cx - 4 && x <= cx + L.cw + 4) return { tipo: 'tableau', col: c };
      }
    }
    return null;
  }
  function solMovimentoValido(arr, destino) {
    var primeira = cartaPorId(arr.cards[0].id);
    if (destino.tipo === 'fundacao') {
      if (arr.cards.length !== 1) return false; // sequência não vai para a fundação
      return podeNaFundacao(primeira, solEstado.foundations[destino.idx]);
    }
    // Soltar de volta na mesma coluna é um não-movimento.
    if (arr.origem.tipo === 'tableau' && arr.origem.col === destino.col) return false;
    var col = solEstado.tableau[destino.col];
    var topo = col.length ? cartaPorId(col[col.length - 1].id) : null;
    return podeSobreTableau(primeira, topo);
  }
  function destacarAlvoSol(x, y) {
    limparDestaqueSol();
    if (!solArraste) return;
    var destino = solAlvoEm(x, y);
    if (!destino || !solMovimentoValido(solArraste, destino)) return;
    var zona = destino.tipo === 'fundacao'
      ? solZonas.fundacoes[destino.idx]
      : solZonas.tableau[destino.col];
    if (zona) zona.classList.add('alvo');
  }
  function limparDestaqueSol() {
    solZonas.fundacoes.concat(solZonas.tableau).forEach(function (z) {
      if (z) z.classList.remove('alvo');
    });
  }

  // ---- Arraste na Paciência (mouse e toque) ----
  solArea.addEventListener('pointerdown', function (e) {
    if (modoAtual !== 'paciencia' || !solEstado || solVenceu) return;
    var el = e.target.closest ? e.target.closest('.sol-carta') : null;
    if (!el) return;
    var id = parseInt(el.dataset.id, 10);
    var loc = localizarSol(id);
    if (!loc) return;
    var seq = null;
    if (loc.tipo === 'tableau') {
      var col = solEstado.tableau[loc.col];
      if (!col[loc.idx].faceUp) return; // virada para baixo: não arrasta
      seq = col.slice(loc.idx); // a carta e as viradas para cima sobre ela
    } else if (loc.tipo === 'waste') {
      seq = [solEstado.waste[solEstado.waste.length - 1]];
    } else {
      return; // fundação e monte não arrastam
    }
    e.preventDefault();
    ctxAudio(); // libera o áudio no primeiro gesto do usuário
    var cards = seq.map(function (entry) {
      return { id: entry.id, el: solEls[entry.id] };
    });
    cards.forEach(function (cd, i) {
      cd.el.style.zIndex = 900 + i;
      cd.el.classList.add('arrastando');
    });
    solArraste = {
      cards: cards, origem: loc,
      pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, moveu: false
    };
  });

  window.addEventListener('pointermove', function (e) {
    if (!solArraste || e.pointerId !== solArraste.pointerId) return;
    var dx = e.clientX - solArraste.startX;
    var dy = e.clientY - solArraste.startY;
    if (Math.abs(dx) + Math.abs(dy) > 6) solArraste.moveu = true;
    solArraste.cards.forEach(function (cd) {
      cd.el.style.transform = 'translate(' + dx + 'px, ' + dy + 'px)';
    });
    if (solArraste.moveu) {
      tocarDeslizarComLimite();
      destacarAlvoSol(e.clientX, e.clientY);
    }
  });

  function fimArrasteSol(e) {
    if (!solArraste) return;
    if (e && e.pointerId !== undefined && e.pointerId !== solArraste.pointerId) return;
    var arr = solArraste;
    solArraste = null;
    limparDestaqueSol();
    if (!arr.moveu) { renderSol(); return; } // só um toque: nada muda
    var destino = solAlvoEm(e.clientX, e.clientY);
    if (destino && solMovimentoValido(arr, destino)) {
      aplicarMovimentoSol(arr.origem, destino);
    } else {
      renderSol(); // destino inválido: a carta volta ao lugar
    }
  }
  window.addEventListener('pointerup', fimArrasteSol);
  window.addEventListener('pointercancel', function (e) {
    if (!solArraste) return;
    solArraste = null;
    limparDestaqueSol();
    renderSol();
  });

  // Duplo clique (mouse) envia a carta de cima para a fundação.
  solArea.addEventListener('dblclick', function (e) {
    var el = e.target.closest ? e.target.closest('.sol-carta') : null;
    if (!el) return;
    var origem = localizarSol(parseInt(el.dataset.id, 10));
    if (origem) tentarFundacaoAutomatica(origem);
  });
  // Toque duplo (toque/caneta) faz o mesmo. O mouse usa o dblclick acima.
  var ultimoToqueSol = { tempo: 0, id: -1 };
  solArea.addEventListener('pointerup', function (e) {
    if (e.pointerType === 'mouse') return;
    if (solArraste && solArraste.moveu) return;
    var el = e.target.closest ? e.target.closest('.sol-carta') : null;
    if (!el) return;
    var id = parseInt(el.dataset.id, 10);
    var agora = Date.now();
    if (agora - ultimoToqueSol.tempo < 320 && ultimoToqueSol.id === id) {
      var origem = localizarSol(id);
      if (origem) tentarFundacaoAutomatica(origem);
      ultimoToqueSol.tempo = 0;
    } else {
      ultimoToqueSol = { tempo: agora, id: id };
    }
  });

  // ---- Montagem do tabuleiro (uma só vez) ----
  function criarSolEl(carta) {
    var el = document.createElement('div');
    el.className = 'sol-carta verso';
    el.dataset.id = carta.id;
    el.innerHTML = htmlCartaInner(carta);
    solArea.appendChild(el);
    return el;
  }
  function criarZonaSol(classe) {
    var z = document.createElement('div');
    z.className = classe;
    solArea.appendChild(z);
    return z;
  }
  function montarSolTabuleiro() {
    solZonas.estoque = criarZonaSol('sol-zona');
    solZonas.estoque.innerHTML = '<span class="sol-icone-reciclar">\u21bb</span>';
    solZonas.estoque.addEventListener('click', comprarDoMonte);
    solZonas.descarte = criarZonaSol('sol-zona');
    for (var i = 0; i < 4; i++) {
      var zf = criarZonaSol('sol-zona');
      zf.innerHTML = '<span class="sol-zona-rotulo">A</span>';
      solZonas.fundacoes.push(zf);
    }
    for (var c = 0; c < 7; c++) solZonas.tableau.push(criarZonaSol('sol-zona'));
  }
  cartas.forEach(function (carta) { solEls[carta.id] = criarSolEl(carta); });
  montarSolTabuleiro();
  var btnNovoJogo = document.getElementById('btn-novo-jogo');
  if (btnNovoJogo) btnNovoJogo.addEventListener('click', novoJogoSol);
  var btnJogarNovamente = document.getElementById('btn-jogar-novamente');
  if (btnJogarNovamente) btnJogarNovamente.addEventListener('click', novoJogoSol);

  // Exposto para o harness de teste da lógica (Node): as funções puras
  // operam só sobre dados e não dependem do DOM.
  if (typeof window !== 'undefined') {
    window.__baralhoSolTest = {
      criarEstadoSol: criarEstadoSol,
      podeSobreTableau: podeSobreTableau,
      podeNaFundacao: podeNaFundacao,
      verificarVitoriaSol: verificarVitoriaSol,
      reciclarMonteSol: reciclarMonteSol,
      rankCarta: rankCarta,
      cartaDados: function (id) { return cartaPorId(id); }
    };
  }

  // ---- Memória — etapa 3 ----
  // Grade de 24 cartas (12 pares), sem física. O par é o mesmo valor, um
  // de naipe vermelho e um de naipe preto (ex.: 7♥ com 7♠). Cada valor de
  // A a Q aparece exatamente duas vezes, então "mesmo valor" é o par.
  // +10 pontos por par encontrado, 1 movimento por tentativa (par de
  // cartas viradas); sem par, as duas viram de volta após ~800ms.
  var memoriaEl = document.getElementById('memoria');
  var memArea = document.getElementById('mem-area');
  var memVitoriaEl = document.getElementById('mem-vitoria');
  var memPontosVitoriaEl = document.getElementById('mem-pontos-vitoria');

  // Áreas de Memória e Blackjack: a barra superior fixa cobre o início da
  // área, então o preenchimento superior é calculado da altura real dela
  // (o rodapé reserva 66px embaixo).
  function ajustarAreaJogo(el) {
    if (!el) return;
    el.style.paddingTop = (alturaTopo() + 12) + 'px';
    el.style.paddingBottom = '66px';
  }

  var memPosicoes = []; // 24 elementos .mem-carta, um por posição da grade
  var memEstado = null; // { cartas: [{id, valor, naipe, virada, encontrada}], viradas: [idx], pares, travado, venceu }
  var MEM_VALORES = VALORES.slice(0, 12); // A..Q (12 valores)

  // Os 12 pares: para cada valor, uma carta vermelha e uma preta, alternando
  // os naipes para variar (♥/♠ nos valores pares, ♦/♣ nos ímpares).
  function criarBaralhoMemoria() {
    var lista = [];
    MEM_VALORES.forEach(function (valor, i) {
      var vermelho = (i % 2 === 0) ? NAIPES[1] : NAIPES[2]; // ♥ ou ♦
      var preto = (i % 2 === 0) ? NAIPES[0] : NAIPES[3];    // ♠ ou ♣
      lista.push({ valor: valor, naipe: vermelho });
      lista.push({ valor: valor, naipe: preto });
    });
    return lista;
  }
  // id no baralho de 52: índice do naipe * 13 + índice do valor.
  function idDaCartaMemoria(carta) {
    return NAIPES.indexOf(carta.naipe) * 13 + VALORES.indexOf(carta.valor);
  }
  function saoParMemoria(a, b) {
    return a.id !== b.id && a.valor === b.valor;
  }

  function montarMemTabuleiro() {
    if (!memArea) return;
    for (var i = 0; i < 24; i++) {
      var el = document.createElement('div');
      el.className = 'mem-carta verso';
      el.dataset.pos = i;
      memArea.appendChild(el);
      memPosicoes.push(el);
    }
  }

  function renderMem() {
    if (!memEstado) return;
    memEstado.cartas.forEach(function (carta, i) {
      var el = memPosicoes[i];
      if (!el) return;
      el.innerHTML = htmlCartaInner(carta);
      el.dataset.id = carta.id;
      el.classList.toggle('verso', !carta.virada);
      el.classList.toggle('encontrada', carta.encontrada);
    });
  }

  function novoJogoMem() {
    pilhaDesfazer.length = 0;
    atualizarBotaoDesfazer();
    pontos = 0;
    movimentos = 0;
    atualizarPlacar();
    var baralho = criarBaralhoMemoria().map(function (c) {
      return {
        id: idDaCartaMemoria(c), valor: c.valor, naipe: c.naipe,
        virada: false, encontrada: false
      };
    });
    // Embaralha as posições a cada novo jogo.
    for (var i = baralho.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = baralho[i]; baralho[i] = baralho[j]; baralho[j] = t;
    }
    memEstado = { cartas: baralho, viradas: [], pares: 0, travado: false, venceu: false };
    if (memVitoriaEl) memVitoriaEl.hidden = true;
    ajustarAreaJogo(memArea);
    renderMem();
  }

  if (memArea) memArea.addEventListener('click', function (e) {
    if (modoAtual !== 'memoria' || !memEstado || memEstado.venceu || memEstado.travado) return;
    var el = e.target.closest ? e.target.closest('.mem-carta') : null;
    if (!el) return;
    var idx = parseInt(el.dataset.pos, 10);
    if (isNaN(idx)) return;
    var carta = memEstado.cartas[idx];
    if (!carta || carta.virada || carta.encontrada) return;
    ctxAudio(); // libera o áudio no primeiro gesto do usuário
    carta.virada = true;
    somVirar();
    renderMem();
    memEstado.viradas.push(idx);
    if (memEstado.viradas.length < 2) return;
    contarMovimento(); // 1 movimento por tentativa (par de cartas viradas)
    var i1 = memEstado.viradas[0], i2 = memEstado.viradas[1];
    var c1 = memEstado.cartas[i1], c2 = memEstado.cartas[i2];
    memEstado.viradas = [];
    if (saoParMemoria(c1, c2)) {
      c1.encontrada = true;
      c2.encontrada = true;
      memEstado.pares++;
      pontos += 10;
      atualizarPlacar();
      somBater();
      renderMem();
      if (memEstado.pares === 12) {
        memEstado.venceu = true;
        if (memPontosVitoriaEl) memPontosVitoriaEl.textContent = String(pontos);
        if (memVitoriaEl) memVitoriaEl.hidden = false;
        somVitoria();
      }
    } else {
      // Sem par: trava os cliques e vira as duas de volta após ~800ms.
      memEstado.travado = true;
      setTimeout(function () {
        c1.virada = false;
        c2.virada = false;
        memEstado.travado = false;
        renderMem();
      }, 800);
    }
  });

  montarMemTabuleiro();
  var btnMemNovo = document.getElementById('btn-mem-novo');
  if (btnMemNovo) btnMemNovo.addEventListener('click', novoJogoMem);
  var btnMemJogarNovamente = document.getElementById('btn-mem-jogar-novamente');
  if (btnMemJogarNovamente) btnMemJogarNovamente.addEventListener('click', novoJogoMem);

  // Exposto para o harness de teste da lógica (Node).
  if (typeof window !== 'undefined') {
    window.__baralhoMemTest = {
      criarBaralhoMemoria: criarBaralhoMemoria,
      saoParMemoria: saoParMemoria,
      idDaCartaMemoria: idDaCartaMemoria,
      novoJogo: novoJogoMem,
      estado: function () { return memEstado; }
    };
  }

  // ---- Blackjack — etapa 3 ----
  // Contra o computador, sem física. Ás vale 11 ou 1 (o melhor para a mão),
  // J/Q/K valem 10. A 2ª carta do dealer fica virada para baixo até o
  // jogador parar. O dealer compra até 17. 1 movimento por rodada (contado
  // ao distribuir). Vitória +10, empate +5, derrota 0, blackjack natural
  // (21 com as 2 primeiras cartas) +15. Os pontos acumulam entre rodadas;
  // trocar de modo zera o placar (ver switchMode).
  var bjEl = document.getElementById('blackjack');
  var bjArea = document.getElementById('bj-area');
  var bjCartasJogadorEl = document.getElementById('bj-cartas-jogador');
  var bjCartasDealerEl = document.getElementById('bj-cartas-dealer');
  var bjSomaJogadorEl = document.getElementById('bj-soma-jogador');
  var bjSomaDealerEl = document.getElementById('bj-soma-dealer');
  var bjResultadoEl = document.getElementById('bj-resultado');
  var btnBjPedir = document.getElementById('btn-bj-pedir');
  var btnBjParar = document.getElementById('btn-bj-parar');
  var btnBjNova = document.getElementById('btn-bj-nova');

  var bjEstado = null; // { baralho: [ids], jogador: [ids], dealer: [ids], dealerOculta: bool, fase: 'jogando'|'fim' }

  function valorCartaBJ(carta) {
    if (carta.valor === 'A') return 11;
    if (carta.valor === 'J' || carta.valor === 'Q' || carta.valor === 'K') return 10;
    return parseInt(carta.valor, 10);
  }
  // Soma da mão com Ás valendo 11 ou 1: soma tudo com 11 e, enquanto
  // estourar e houver Ás valendo 11, converte um Ás para 1 (-10).
  function valorMaoBJ(cartasMao) {
    var soma = 0, ases = 0;
    cartasMao.forEach(function (c) {
      soma += valorCartaBJ(c);
      if (c.valor === 'A') ases++;
    });
    while (soma > 21 && ases > 0) { soma -= 10; ases--; }
    return soma;
  }
  function resultadoBlackjack(somaJogador, somaDealer) {
    if (somaJogador > 21) return 'derrota';
    if (somaDealer > 21) return 'vitoria';
    if (somaJogador > somaDealer) return 'vitoria';
    if (somaJogador < somaDealer) return 'derrota';
    return 'empate';
  }
  function dealerDeveComprar(somaDealer) { return somaDealer < 17; }

  function renderMaoBJ(container, ids, ocultaSegunda) {
    if (!container) return;
    container.innerHTML = '';
    ids.forEach(function (id, i) {
      var carta = cartaPorId(id);
      var el = document.createElement('div');
      el.className = 'bj-carta' + ((ocultaSegunda && i === 1) ? ' verso' : '');
      el.dataset.id = id;
      el.innerHTML = htmlCartaInner(carta);
      container.appendChild(el);
    });
  }

  function renderBJ() {
    if (!bjEstado) return;
    renderMaoBJ(bjCartasJogadorEl, bjEstado.jogador, false);
    renderMaoBJ(bjCartasDealerEl, bjEstado.dealer, bjEstado.dealerOculta);
    var somaJ = valorMaoBJ(bjEstado.jogador.map(cartaPorId));
    if (bjSomaJogadorEl) bjSomaJogadorEl.textContent = String(somaJ);
    if (bjSomaDealerEl) {
      if (bjEstado.dealerOculta && bjEstado.dealer.length > 1) {
        // Só a 1ª carta do dealer está visível: mostra o valor dela + "?".
        bjSomaDealerEl.textContent = valorCartaBJ(cartaPorId(bjEstado.dealer[0])) + ' + ?';
      } else {
        bjSomaDealerEl.textContent = String(valorMaoBJ(bjEstado.dealer.map(cartaPorId)));
      }
    }
    var emJogo = bjEstado.fase === 'jogando';
    if (btnBjPedir) btnBjPedir.disabled = !emJogo;
    if (btnBjParar) btnBjParar.disabled = !emJogo;
  }

  function finalizarRodadaBJ(resultado, texto, natural) {
    bjEstado.fase = 'fim';
    if (resultado === 'vitoria') {
      pontos += natural ? 15 : 10;
      somVitoria();
    } else if (resultado === 'empate') {
      pontos += 5;
    }
    atualizarPlacar();
    if (bjResultadoEl) bjResultadoEl.textContent = texto;
  }

  function novaRodadaBJ() {
    // A "Nova rodada" não zera o placar: os pontos acumulam entre rodadas.
    var baralho = embaralharIds();
    bjEstado = {
      baralho: baralho,
      jogador: [baralho.pop(), baralho.pop()],
      dealer: [baralho.pop(), baralho.pop()],
      dealerOculta: true,
      fase: 'jogando'
    };
    if (bjResultadoEl) bjResultadoEl.textContent = '';
    contarMovimento(); // 1 movimento por rodada
    ajustarAreaJogo(bjArea);
    // Blackjack natural: 21 com as 2 primeiras cartas.
    var somaJ = valorMaoBJ(bjEstado.jogador.map(cartaPorId));
    var somaD = valorMaoBJ(bjEstado.dealer.map(cartaPorId));
    if (somaJ === 21 || somaD === 21) {
      bjEstado.dealerOculta = false;
      if (somaJ === 21 && somaD === 21) {
        finalizarRodadaBJ('empate', 'Empate — blackjack dos dois lados! +5 pontos', false);
      } else if (somaJ === 21) {
        finalizarRodadaBJ('vitoria', 'Blackjack! 21 com as duas primeiras cartas. +15 pontos', true);
      } else {
        finalizarRodadaBJ('derrota', 'O dealer fez blackjack. Você perdeu.', false);
      }
    }
    renderBJ();
  }

  function pedirCartaBJ() {
    if (!bjEstado || bjEstado.fase !== 'jogando') return;
    ctxAudio();
    bjEstado.jogador.push(bjEstado.baralho.pop());
    somVirar();
    var somaJ = valorMaoBJ(bjEstado.jogador.map(cartaPorId));
    if (somaJ > 21) {
      bjEstado.dealerOculta = false;
      finalizarRodadaBJ('derrota', 'Você estourou com ' + somaJ + '. Você perdeu.', false);
      renderBJ();
    } else if (somaJ === 21) {
      pararBJ(); // 21: não há mais o que pedir — para automaticamente
    } else {
      renderBJ();
    }
  }

  function pararBJ() {
    if (!bjEstado || bjEstado.fase !== 'jogando') return;
    ctxAudio();
    bjEstado.dealerOculta = false;
    var somaD = valorMaoBJ(bjEstado.dealer.map(cartaPorId));
    while (dealerDeveComprar(somaD)) {
      bjEstado.dealer.push(bjEstado.baralho.pop());
      somaD = valorMaoBJ(bjEstado.dealer.map(cartaPorId));
    }
    var somaJ = valorMaoBJ(bjEstado.jogador.map(cartaPorId));
    var resultado = resultadoBlackjack(somaJ, somaD);
    var texto;
    if (resultado === 'vitoria') {
      texto = somaD > 21
        ? 'O dealer estourou com ' + somaD + '. Você venceu! +10 pontos'
        : 'Você venceu! ' + somaJ + ' contra ' + somaD + '. +10 pontos';
    } else if (resultado === 'empate') {
      texto = 'Empate com ' + somaJ + '. +5 pontos';
    } else {
      texto = 'O dealer venceu com ' + somaD + ' contra ' + somaJ + '. Você perdeu.';
    }
    finalizarRodadaBJ(resultado, texto, false);
    renderBJ();
  }

  if (btnBjPedir) btnBjPedir.addEventListener('click', pedirCartaBJ);
  if (btnBjParar) btnBjParar.addEventListener('click', pararBJ);
  if (btnBjNova) btnBjNova.addEventListener('click', novaRodadaBJ);

  // Exposto para o harness de teste da lógica (Node).
  if (typeof window !== 'undefined') {
    window.__baralhoBJTest = {
      valorCartaBJ: valorCartaBJ,
      valorMaoBJ: valorMaoBJ,
      resultadoBlackjack: resultadoBlackjack,
      dealerDeveComprar: dealerDeveComprar,
      novaRodada: novaRodadaBJ,
      pedir: pedirCartaBJ,
      parar: pararBJ,
      estado: function () { return bjEstado; }
    };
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
    resizeTimer = setTimeout(function () {
      construirParedes();
      if (modoAtual === 'paciencia') renderSol();
      else if (modoAtual === 'memoria') ajustarAreaJogo(memArea);
      else if (modoAtual === 'blackjack') ajustarAreaJogo(bjArea);
    }, 150);
  });
})();
