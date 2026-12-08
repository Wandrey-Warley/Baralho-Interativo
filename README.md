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
- **Seletor de modos**: Livre (ativo), Paciência, Memória e Blackjack — os jogos estão marcados como "(em breve)" e chegam nas próximas etapas; a estrutura de troca de modo (`switchMode`) já existe.
- **Placar**: "Pontos: 0" e "Movimentos: 0" no topo. No modo Livre, cada arraste que move uma carta, cada embaralhar/recolher e cada virada conta 1 movimento; os pontos ficam em 0 por enquanto.
- **Botão "Desfazer"**: desfaz a última ação no modo Livre (arraste, embaralhar, recolher, virada ou empilhar), com pilha de até 30 snapshots do estado das 52 cartas.
- **Seleção múltipla**: Shift + clique seleciona/desseleciona cartas (borda amarela); arrastar uma carta selecionada move todas as selecionadas juntas. Esc ou clique no vazio limpa a seleção.
- **Zoom na carta**: segurar uma carta parada por ~450ms (mouse ou toque) mostra a carta ampliada no centro da tela; ao soltar, some. Não dispara ao começar a arrastar.
- **Sons sintetizados (WebAudio, sem arquivos)**: deslizar, carta batendo na mesa ao soltar, clique ao virar e arpejo de vitória (reservado para os jogos). Botão "Som: on/off" no topo para mutar.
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
js/app.js       # física (Matter.js), arraste, monte, embaralhar e recolher
```
