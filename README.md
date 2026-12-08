# Baralho Interativo

Um baralho completo com as 52 cartas sobre uma mesa virtual, com física de verdade. Arraste as cartas, jogue-as pela mesa, embaralhe e recolha — tudo com inércia, rotação e quique nas bordas.

## O que tem

- **52 cartas** (A, 2–10, J, Q, K de ♠ ♥ ♦ ♣), desenhadas só com CSS — sem imagens. A frente mostra valor e naipe (vermelho para ♥ ♦, preto para ♠ ♣); o verso tem padrão no verde-água do portfólio.
- **Física com Matter.js**: gravidade zero (vista de cima da mesa), atrito, restituição leve e paredes nas bordas da tela. As cartas deslizam, giram e quicam ao serem arrastadas e soltas, com inércia.
- **Começa empilhado**: as 52 cartas começam no monte no centro da mesa, viradas para baixo, com a mesa livre ao redor para mexer.
- **Arrastar uma carta**: clique (ou toque) e arraste qualquer carta individualmente. A carta arrastada vai para frente.
- **Empilhar**: solte uma carta sobre outra (com mais da metade sobreposta) e ela encaixa em cima, alinhada, fazendo parte daquela pilha. Arrastar a carta de cima move só ela; arrastar uma carta de baixo (pela borda que aparece) move a pilha toda junta.
- **Ctrl + arrastar**: move o **baralho todo** junto — todas as cartas que ainda estão no monte se movem juntas, mantendo a posição relativa entre elas.
- **Duplo clique** (ou toque duplo) vira a carta — frente e verso.
- **Botão "Embaralhar"**: espalha as cartas pela mesa com impulso, viradas para cima, com margens nas bordas para sempre sobrar espaço livre.
- **Botão "Recolher"**: todas as cartas voltam para o monte no centro, viradas para baixo.
- **Seletor de modos**: Livre (padrão ao abrir), Paciência, Memória e Blackjack — todos funcionais. Trocar de modo reinicia a mesa daquele modo e zera o placar e o Desfazer; voltar ao Livre restaura o baralho empilhado no centro.
- **Paciência (Klondike)**: 7 colunas (1 a 7 cartas, só a última virada para cima), 4 fundações por naipe (A→K), monte e descarte. Construção no tableau em sequência decrescente alternando as cores; só o Rei abre uma coluna vazia. Clicar no monte vira 1 carta para o descarte; com o monte vazio, clicar nele recolhe o descarte (-15 pontos). Arraste a carta (ou a sequência virada para cima sobre ela) e solte no destino válido — destino inválido devolve a carta ao lugar; a zona válida se destaca em verde enquanto arrasta. Duplo clique (ou toque duplo) envia a carta de cima para uma fundação válida. Ao sair a carta de cima, a de baixo vira sozinha (+5 pontos). Carta na fundação vale +10 pontos; vitória (4 fundações no Rei) mostra o banner "Você venceu!", toca o arpejo e soma +100 pontos. Desfazer funciona na Paciência (snapshot do estado antes de cada jogada). Cartas menores que no modo Livre para caberem 7 colunas no celular.
- **Memória**: grade com 24 cartas (12 pares), todas viradas para baixo, com as posições embaralhadas a cada novo jogo — 6 colunas no computador, 4 no celular. O par é o **mesmo valor, um de naipe vermelho e um de naipe preto** (ex.: 7♥ com 7♠). Clique (ou toque) vira 1 carta; ao virar a 2ª, se for par as duas ficam viradas para cima com brilho dourado e valem +10 pontos; se não for par, as duas viram de volta após ~800ms. Cada tentativa (par de cartas viradas) conta 1 movimento. Ao encontrar os 12 pares, o banner "Você venceu!" mostra os pontos, toca o arpejo e oferece "Jogar novamente". O botão "Novo jogo" reinicia a Memória (e zera o placar).
- **Blackjack**: contra o computador. Jogador e dealer recebem 2 cartas cada; a 2ª carta do dealer fica virada para baixo até o jogador parar. Botões "Pedir carta", "Parar" e "Nova rodada". Ás vale 11 ou 1 (o melhor para a mão), J/Q/K valem 10, demais valem o número; a soma de cada mão aparece na tela (a do dealer mostra só a carta visível + "?" enquanto a 2ª carta está escondida). Após o jogador parar, o dealer compra cartas até chegar a 17 ou mais. Jogador estoura (>21) perde; dealer estoura, jogador vence; soma maior vence; empate empata — o resultado aparece na tela. Pontos: vitória +10, empate +5, derrota 0; blackjack natural (21 com as 2 primeiras cartas) vale +15 e o arpejo de vitória toca quando o jogador vence. Cada rodada conta 1 movimento; os pontos acumulam entre rodadas (a "Nova rodada" não zera o placar — só trocar de modo zera).
- **Placar**: "Pontos" e "Movimentos" no topo. No modo Livre, cada arraste que move uma carta, cada embaralhar/recolher e cada virada conta 1 movimento; os pontos ficam em 0. Na Paciência, cada jogada válida conta 1 movimento; pontos: +10 por carta na fundação, +5 por carta virada no tableau, -15 ao reciclar o monte, +100 na vitória. Na Memória, 1 movimento por tentativa e +10 por par encontrado. No Blackjack, 1 movimento por rodada; pontos: +10 vitória, +5 empate, 0 derrota, +15 blackjack natural.
- **Botão "Desfazer"**: desfaz a última ação no modo Livre (arraste, embaralhar, recolher, virada ou empilhar) e na Paciência (jogada, virada do monte ou reciclagem), com pilha de até 30 snapshots. Na Memória e no Blackjack não há Desfazer: a Memória tem o botão "Novo jogo" e o Blackjack, a "Nova rodada".
- **Seleção múltipla**: Shift + clique seleciona/desseleciona cartas (borda amarela); arrastar uma carta selecionada move todas as selecionadas juntas. Esc ou clique no vazio limpa a seleção.
- **Zoom na carta**: segurar uma carta parada por ~450ms (mouse ou toque) mostra a carta ampliada no centro da tela; ao soltar, some. Não dispara ao começar a arrastar.
- **Sons sintetizados (WebAudio, sem arquivos)**: deslizar, carta batendo na mesa ao soltar, clique ao virar e arpejo de vitória (tocado ao vencer a Paciência, a Memória e o Blackjack). Botão "Som: on/off" no topo para mutar.
- **Mesa de feltro**: botão "Mesa: Papel / Feltro" alterna entre o papel de parede do portfólio e um feltro verde de cassino (gradiente + textura sutil em CSS).
- **Flip mais suave**: a carta "sobe" um pouco enquanto gira.
- **Verso mais trabalhado**: moldura interna dupla e os 4 naipes no centro, mantendo o verde-água do portfólio (#3bc5b2 / #2aa79a).
- **Dois dedos no celular**: dois toques simultâneos sobre o monte (ou uma pilha) movem a pilha toda junta, como o Ctrl + arrastar no computador.
- **Fundo**: o mesmo papel de parede do site do portfólio, com gradiente de fallback caso a imagem não carregue.
- **Responsivo**: funciona no computador (mouse) e no celular (toque).

## Tecnologias

- HTML
- CSS
- JavaScript
- [Matter.js](https://cdnjs.cloudflare.com/ajax/libs/matter-js/0.19.0/matter.min.js) (via CDN)

## Como abrir

### Localmente

Abra o arquivo `index.html` direto no navegador, ou sirva a pasta com um servidor local:

```bash
python3 -m http.server
```

Depois abra http://localhost:8000 no navegador.

### No GitHub Pages

Ative o GitHub Pages nas configurações do repositório (**Settings > Pages**, branch `main`, pasta `/root`). O site fica em:

https://wandrey-warley.github.io/Baralho-Interativo/

## Estrutura

```
index.html      # página do baralho
css/style.css   # visual das cartas, da mesa e dos botões
js/app.js       # física (Matter.js), arraste, monte, embaralhar e recolher (Livre); regras, tabuleiro e arraste da Paciência; grade e pares da Memória; mãos, dealer e placar do Blackjack
```
