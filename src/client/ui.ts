import { normalizeRoomCode, ROOM_CODE_LENGTH } from '../shared/protocol';

const panel = (): HTMLElement => {
  const element = document.querySelector<HTMLElement>('#panel');
  if (!element) throw new Error('#panel não encontrado');
  return element;
};

const button = (label: string, onClick: () => void, kind: 'primary' | 'secondary' | 'link' = 'primary'): HTMLButtonElement => {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = `btn ${kind}`;
  element.textContent = label;
  element.addEventListener('click', onClick);
  return element;
};

const text = (tag: string, content: string, className = ''): HTMLElement => {
  const element = document.createElement(tag);
  element.textContent = content;
  if (className) element.className = className;
  return element;
};

const show = (...children: Node[]): void => {
  const root = panel();
  root.replaceChildren(...children);
  root.classList.remove('bottom');
  root.hidden = false;
};

export const hidePanel = (): void => {
  panel().hidden = true;
};

export type MenuActions = {
  create: () => void;
  join: (code: string) => void;
  local: () => void;
};

export const showMenu = (actions: MenuActions, notice = ''): void => {
  const input = document.createElement('input');
  input.className = 'code-input';
  input.placeholder = 'CÓDIGO';
  input.maxLength = ROOM_CODE_LENGTH;
  input.autocapitalize = 'characters';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.addEventListener('input', () => {
    input.value = normalizeRoomCode(input.value);
  });

  const submitJoin = (): void => {
    const code = normalizeRoomCode(input.value);
    if (code.length === ROOM_CODE_LENGTH) actions.join(code);
    else input.focus();
  };
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') submitJoin();
  });

  const joinRow = document.createElement('div');
  joinRow.className = 'row';
  joinRow.append(input, button('Entrar', submitJoin, 'secondary'));

  show(
    text('h1', 'GoalFC'),
    text('p', 'Futebol de botão 1 contra 1', 'muted'),
    ...(notice ? [text('p', notice, 'notice')] : []),
    button('Criar sala online', actions.create),
    text('p', 'ou entre com o código do amigo', 'muted small'),
    joinRow,
    button('Jogar local (mesmo teclado)', actions.local, 'link'),
  );
};

export const showWaiting = (code: string, link: string, onCancel: () => void): void => {
  const copy = button('Copiar link', () => {
    void navigator.clipboard?.writeText(link).then(() => {
      copy.textContent = 'Link copiado!';
    });
  }, 'secondary');

  const share = navigator.share
    ? [button('Compartilhar', () => void navigator.share({ title: 'GoalFC', text: `Bora jogar GoalFC? Sala ${code}`, url: link }).catch(() => {}))]
    : [];

  show(
    text('p', 'Sala criada. Mande o código ou o link:', 'muted'),
    text('div', code, 'room-code'),
    text('p', link, 'room-link'),
    ...share,
    copy,
    text('p', 'Esperando o adversário entrar…', 'muted small pulse'),
    button('Cancelar', onCancel, 'link'),
  );
};

export type EndActions = { rematch: () => void; exit: () => void };

export const showEnd = (status: string, canRematch: boolean, votedRematch: boolean, actions: EndActions): void => {
  const rematch = button(votedRematch ? 'Esperando o adversário…' : 'Revanche', actions.rematch);
  rematch.disabled = votedRematch;
  show(...(status ? [text('p', status, 'muted')] : []), ...(canRematch ? [rematch] : []), button('Sair', actions.exit, 'link'));
  panel().classList.add('bottom');
};

export const showMessage = (message: string, action?: { label: string; onClick: () => void }): void => {
  show(text('p', message), ...(action ? [button(action.label, action.onClick, 'link')] : []));
};

