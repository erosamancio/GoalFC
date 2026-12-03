# GoalFC

Futebol de botão online, 1 contra 1, visto de cima. Cada jogador controla um botão com a mesma velocidade do adversário; quem posiciona e chuta melhor vence. A bola quica nas paredes para fazer tabelas, e o chute tem três níveis de força.

## Status

Etapa 1: protótipo local. Os dois jogadores dividem o mesmo teclado no mesmo computador.

| Jogador | Mover | Chutar |
| --- | --- | --- |
| Azul (esquerda) | WASD | Espaço |
| Vermelho (direita) | Setas | Enter |

Segure o botão de chute para carregar (o anel muda de amarelo para laranja e vermelho) e solte perto da bola. O chute sai na direção do botão para a bola. A partida termina com 5 gols ou 3 minutos. Aperte **R** para jogar de novo.

## Rodando

```bash
npm install
npm run dev
```

Abra o endereço que o Vite mostrar (normalmente http://localhost:5173).

## Estrutura

- `src/game/`: regras e física, sem dependência do navegador. Roda em passo fixo de 60 Hz e é determinística, para o servidor usar o mesmo código na etapa online.
- `src/client/`: teclado, desenho no canvas e sons.

Os ajustes de jogo (velocidade, força dos chutes, atrito da bola, tempo de partida) ficam em `src/game/constants.ts`.

## Próximas etapas

1. ~~Protótipo local~~
2. Modo online: servidor Node com WebSocket rodando a física, salas com código
3. Regras de partida completas e reinício
4. Acabamento: menus, efeitos e sons
5. Celular: controles de toque
