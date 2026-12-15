const TEN_MINUTES = 10 * 60 * 1000;
const lots = new WeakMap();

export function registerLotRefresh(dialog, refresh) {
  lots.set(dialog, refresh);
  const doc = dialog.ownerDocument;
  doc.dispatchEvent(new doc.defaultView.Event('lotopened'));
}

// O temporizador só exibe o aviso. A consulta depende do clique.
export function createRefreshReminder(doc, canRefresh, refresh, clock = window) {
  const notice = doc.createElement('div');
  notice.className = 'refresh-reminder';
  notice.setAttribute('role', 'group');
  notice.setAttribute('aria-label', 'Atualização de dados');
  const message = doc.createElement('span');
  message.setAttribute('role', 'status');
  const update = doc.createElement('button');
  const close = doc.createElement('button');
  update.type = close.type = 'button';
  update.textContent = 'Atualizar';
  close.textContent = '×';
  close.title = 'Fechar sem atualizar';
  close.setAttribute('aria-label', close.title);
  notice.append(message, update, close);

  let timer;
  let due = false;
  function stop() {
    clock.clearTimeout(timer);
    notice.remove();
    due = false;
    doc.removeEventListener('visibilitychange', show);
    doc.removeEventListener('close', show, true);
    doc.removeEventListener('lotopened', show);
  }
  function reset() {
    stop();
    timer = clock.setTimeout(() => {
      due = true;
      doc.addEventListener('visibilitychange', show);
      doc.addEventListener('close', show, true);
      doc.addEventListener('lotopened', show);
      show();
    }, TEN_MINUTES);
  }
  function show() {
    if (!due) return;
    clock.clearTimeout(timer);
    const lot = doc.querySelector('dialog.vs-lot-dialog[open]');
    if (doc.hidden || !canRefresh() || doc.querySelector('dialog[open]:not(.vs-lot-dialog), .modal.active') ||
        (lot && !lots.has(lot))) {
      notice.remove();
      if (!doc.hidden) timer = clock.setTimeout(show, 10000);
      return;
    }
    const host = lot || doc.body;
    if (notice.parentNode !== host) {
      host.append(notice);
      message.textContent = 'Atualizar dados?';
    }
  }
  close.onclick = reset;
  update.onclick = () => {
    const host = notice.parentNode;
    if (!due || !host || !canRefresh()) return;
    const run = host === doc.body ? refresh : lots.get(host);
    if (!run) return;
    reset();
    run();
  };
  return { reset, stop };
}
