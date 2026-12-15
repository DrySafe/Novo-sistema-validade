import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createRefreshReminder, registerLotRefresh } from '../js/refreshReminder.js';

function setup() {
  const { window } = new JSDOM('<input id="search">', { pretendToBeVisual: true });
  const doc = window.document;
  let now = 0, nextId = 0, reads = 0, blocked = false;
  const timers = new Map();
  const clock = {
    setTimeout(fn, ms) {
      timers.set(++nextId, { fn, at: now + ms });
      return nextId;
    },
    clearTimeout(id) { timers.delete(id); }
  };
  const reminder = createRefreshReminder(doc, () => !blocked, () => reads++, clock);
  reminder.reset();
  return {
    doc, reminder, reads: () => reads,
    block(value) { blocked = value; },
    advance(ms) {
      now += ms;
      for (const [id, timer] of timers) {
        if (timer.at <= now) {
          timers.delete(id);
          timer.fn();
        }
      }
    },
    notice: () => doc.querySelector('.refresh-reminder')
  };
}

test('dez minutos sem consulta automática, fechar e aguardar outros dez minutos', () => {
  const { doc, advance, notice, reads, reminder } = setup();
  const input = doc.querySelector('input');
  input.focus();
  advance(599999);
  assert.equal(notice(), null);
  advance(1);
  assert.equal(doc.activeElement, input);
  assert.equal(reads(), 0);
  notice().lastElementChild.click();
  assert.equal(notice(), null);
  advance(599999);
  assert.equal(notice(), null);
  advance(1);
  assert.equal(reads(), 0);
  notice().querySelector('button').click();
  assert.equal(reads(), 1);
  assert.equal(notice(), null);
  reminder.stop();
  advance(600000);
  assert.equal(notice(), null);
});

test('aviso espera a operação terminar e atualiza somente pelo botão do lote', () => {
  const { doc, advance, block, notice, reads } = setup();
  block(true);
  advance(600000);
  assert.equal(notice(), null);
  block(false);
  advance(10000);
  assert.ok(notice());
  const lot = doc.createElement('dialog');
  lot.className = 'vs-lot-dialog';
  lot.open = true;
  doc.body.append(lot);
  let updates = 0;
  registerLotRefresh(lot, () => updates++);
  assert.equal(notice().parentNode, lot);
  assert.equal(updates, 0);
  notice().querySelector('button').click();
  assert.equal(updates, 1);
  assert.equal(reads(), 0);
  advance(600000);
  lot.open = false;
  lot.dispatchEvent(new doc.defaultView.Event('close'));
  assert.equal(notice().parentNode, doc.body);
  assert.equal(updates, 1);
});
