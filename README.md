# GoalFC

Futebol de botão online, 1 contra 1, visto de cima. Cada jogador controla um botão com a mesma velocidade do adversário; quem posiciona e chuta melhor vence. A bola quica nas paredes para fazer tabelas, e o chute tem três níveis de força.

## Status

Etapa 2: modo online. Cada jogador joga no próprio aparelho (PC ou celular), numa sala criada por código ou link. O modo local do protótipo continua disponível no menu.

## Como jogar online

1. Um jogador toca em **Criar sala online**. Aparece um código de 4 letras e um link.
2. O outro abre o link, ou digita o código e toca em **Entrar**.
3. Contagem de 3 segundos e a partida começa. Quem criou a sala é o Azul.

| Aparelho | Mover | Chutar |
| --- | --- | --- |
| PC | WASD | Mouse: aponte para onde quer chutar, segure o clique para carregar e solte para chutar. As setas também funcionam (segure para mirar e carregar, solte para chutar; duas juntas miram na diagonal) |
| Celular | Joystick: encoste o polegar em qualquer lugar da metade esquerda | Botão CHUTE (segure para carregar). A mira é a direção do joystick; sem joystick, vai na direção da bola |

Enquanto o chute carrega aparece uma seta mostrando para onde a bola vai. Ela fica forte quando a bola está ao alcance; fraca, ainda não dá para chutar. Se você soltar um instante antes de encostar na bola, o chute ainda sai. Dá para entrar no gol para salvar uma bola em cima da linha.

Se a conexão de alguém cair, a partida pausa e espera até 30 segundos. Quem volta (mesmo recarregando a página) retoma no mesmo lado; se não voltar, o outro vence por W.O. No fim, os dois tocam em **Revanche** para jogar de novo.

### Modo local

No menu, **Jogar local** abre o protótipo com os dois no mesmo teclado:

| Jogador | Mover | Mirar e chutar |
| --- | --- | --- |
| Azul (esquerda) | WASD | T F G H |
| Vermelho (direita) | I J K L | Setas ou mouse |

Segure a mira para carregar (o anel e a seta mudam de amarelo para laranja e vermelho) e solte perto da bola. A partida termina com 5 gols ou 3 minutos; empate no fim do tempo vira **gol de ouro**. Aperte **R** para jogar de novo.

## Rodando no seu computador

```bash
npm install
npm run dev
```

O `npm run dev` sobe o Vite e o servidor de salas juntos. Abra o endereço que aparecer (normalmente http://localhost:5173) em duas abas para testar.

Para jogar com o celular na mesma rede Wi-Fi, abra no celular o endereço **Network** que o Vite mostra (algo como `http://192.168.0.10:5173`).

Para sentir como o jogo fica com ping alto, rode com atraso artificial (em milissegundos, em cada sentido):

```bash
SIMULATED_LATENCY_MS=60 npm run dev
```

Outros comandos:

- `npm test`: testes do servidor de salas e do protocolo
- `npm run typecheck`: checagem de tipos
- `npm run build` e depois `npm start`: versão de produção em http://localhost:3000

## Publicando na internet

O jogo é um único processo Node que serve as páginas e o WebSocket na mesma porta (`PORT`, padrão 3000). Qualquer serviço que rode Node ou Docker e aceite WebSocket serve. Rode **uma instância só**: as salas ficam na memória do processo.

**Render (tem plano gratuito):** o arquivo `render.yaml` já descreve o serviço. Entre em https://render.com/deploy?repo=https://github.com/erosamancio/goalfc, faça login com o GitHub, dê acesso ao repositório e confirme. Ou crie um *Web Service* à mão, com
- Build command: `npm ci && npm run build`
- Start command: `npm start`

No plano gratuito o serviço dorme depois de 15 minutos sem uso e leva uns 30 segundos para acordar no primeiro acesso.

**Railway ou Fly.io:** os dois detectam o `Dockerfile` da raiz. No Fly, `fly launch` e depois `fly deploy`, deixando 1 máquina.

**Cliente e servidor em lugares diferentes** (por exemplo, páginas no Netlify e servidor no Render): gere o cliente com `VITE_SERVER_URL=https://seu-servidor.onrender.com npm run build` e publique a pasta `dist`.

O endereço `/health` responde `{"ok":true,"rooms":N}`, útil para monitoramento.

## Como o online funciona

- **Servidor autoritativo** (`src/server/`): só o servidor roda a partida de verdade, com o mesmo código de `src/game/` a 60 ticks por segundo. Os clientes mandam só as entradas (direção e chute) e recebem o estado 30 vezes por segundo. Ninguém consegue trapacear mexendo no próprio navegador.
- **Predição no cliente** (`src/client/online.ts`): para o controle responder na hora, o cliente aplica as próprias entradas imediatamente numa cópia da partida. Quando chega o estado do servidor, ele refaz por cima as entradas que o servidor ainda não confirmou. Pequenas diferenças são suavizadas na tela em vez de dar tranco.
- **Salas** (`src/server/room.ts`): código de 4 caracteres sem letras confusas (sem O/0, I/1). Cada jogador recebe um token guardado na aba, que permite voltar para o mesmo lugar depois de uma queda. Sala vazia por 1 minuto é apagada.
- **Protocolo** (`src/shared/protocol.ts`): mensagens JSON, todas validadas no servidor.

## Estrutura

- `src/game/`: regras e física, sem dependência do navegador. Passo fixo de 60 Hz, usado igual pelo servidor e pelo cliente.
- `src/server/`: servidor HTTP + WebSocket, lobby e salas.
- `src/shared/`: protocolo entre cliente e servidor.
- `src/client/`: menu, modo local, modo online, teclado, toque, desenho no canvas e sons.

Os ajustes de jogo (velocidade, força dos chutes, atrito da bola, tempo de partida) ficam em `src/game/constants.ts`. Os tempos das salas (contagem, espera por reconexão) ficam em `ROOM_TIMINGS`, em `src/server/room.ts`.

## Próximas etapas

1. ~~Protótipo local~~
2. ~~Modo online: servidor Node com WebSocket rodando a física, salas com código~~
3. Regras de partida completas e reinício
4. Acabamento: menus, efeitos e sons
5. Celular: ~~controles de toque~~, instalar como app (PWA)
