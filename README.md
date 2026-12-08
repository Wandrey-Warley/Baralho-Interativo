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
