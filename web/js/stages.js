// Both the Home menu and the quick switcher use the actual Home library tiles.
import { $, $$, html, icons, on, state } from './core.js';
import { sound, tileVideo } from './feel.js';

const symbols = { movies: 'film', shows: 'tv', music: 'music', books: 'book', audiobooks: 'book', comics: 'comic' };
const number = n => String(n).padStart(2, '0');

export function stageMenu(list, tiles) {
  return html`<section class="hf-stage libs-wrap" aria-label="Stage Select">
    <header><h2>Stage Select</h2><span class="hf-user"><b>P1</b> ${state.profile?.name}</span></header>
    <div class="hf-board">
      <div class="hf-options" role="group" aria-label="Choose a library">
        ${list.map((l, i) => html`<button data-stage="${i}" data-id-lib="${l.id}" aria-pressed="false">
          <small>${number(i + 1)}</small><i>${icons[symbols[l.kind]] || icons.film}</i>
          <strong>${l.name}</strong><span aria-hidden="true">»</span>
        </button>`)}
      </div>
      <div class="hf-preview">
        <div class="hf-meter" aria-hidden="true"><b></b><i></i><span>${number(list.length)}</span></div>
        <div class="hf-frame">${tiles}</div>
        <a class="hf-enter"><span></span><b aria-hidden="true">»</b></a>
      </div>
    </div>
  </section>`;
}

export function wireStage(root) {
  if (!root) return;
  const choices = $$('[data-stage]', root);
  const tiles = $$('.tile-slab', root);
  const confirm = $('.hf-enter', root);
  const panel = $('.hf-options', root);
  let active = -1;
  function select(index, preview = true) {
    const changed = active !== index;
    if (changed) {
      if (active >= 0) tileVideo($('.lib-tile', tiles[active]), false);
      active = index;
      choices.forEach((button, i) => {
        button.setAttribute('aria-pressed', String(i === index));
        tiles[i].hidden = i !== index;
      });
      const link = $('.lib-tile', tiles[index]);
      confirm.href = link.getAttribute('href');
      $('span', confirm).textContent = 'Enter ' + $('strong', choices[index]).textContent;
      $('.hf-meter b', root).textContent = number(index + 1);
      root.style.setProperty('--fill', ((index + 1) / choices.length * 100) + '%');
      if (preview && document.activeElement !== choices[index]) sound('move');
    }
    if (preview) tileVideo($('.lib-tile', tiles[index]), true);
  }
  const initial = choices.findIndex(b => location.hash === '#/library/' + b.dataset.idLib);
  select(Math.max(0, initial), false);
  panel.addEventListener('focusin', e => {
    const b = e.target.closest('[data-stage]');
    if (b) select(+b.dataset.stage);
  });
  panel.addEventListener('pointerover', e => {
    const b = e.target.closest('[data-stage]');
    if (b && e.pointerType === 'mouse' && !b.contains(e.relatedTarget)) select(+b.dataset.stage);
  });
  panel.addEventListener('click', e => {
    const b = e.target.closest('[data-stage]');
    if (!b) return;
    select(+b.dataset.stage);
    if (e.detail === 0) confirm.click();
  });
  root.addEventListener('keydown', e => {
    const b = e.target.closest('[data-stage]');
    if (b && ['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
      const i = +b.dataset.stage;
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? choices.length - 1 : i + (e.key === 'ArrowDown' ? 1 : -1);
      if (!choices[next] && !root.closest('dialog')) return;
      e.preventDefault();
      choices[(next + choices.length) % choices.length].focus();
    } else if (b && e.key === 'ArrowRight') {
      e.preventDefault();
      confirm.focus();
    } else if (!b && e.key === 'ArrowLeft') {
      e.preventDefault();
      choices[active].focus();
    }
  });
  function stop() { tileVideo($('.lib-tile', tiles[active]), false); }
  panel.addEventListener('pointerleave', stop);
  panel.addEventListener('focusout', stop);
  // Focus and activation sounds follow the global navigation sound pack.
}

export function openStages(menu) {
  if ($('.hf-switcher')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'hf-switcher';
  dialog.setAttribute('aria-label', 'Stage Select');
  dialog.innerHTML = String(html`<button class="hf-close" aria-label="Close Stage Select">×</button>${menu}`);
  document.body.append(dialog);
  wireStage($('.hf-stage', dialog));
  function close() {
    dialog.close();
    dialog.remove();
    removeEventListener('hashchange', close);
  }
  dialog.addEventListener('click', e => {
    if (e.target === dialog || e.target.closest('a,.hf-close')) close();
  });
  dialog.addEventListener('keydown', e => {
    if (e.key === 'Escape' || e.key === 'GoBack') { e.preventDefault(); close(); }
    if (e.key.startsWith('Arrow')) {
      if (!e.defaultPrevented && e.key === 'ArrowUp') $('.hf-close', dialog).focus();
      if (!e.defaultPrevented && e.key === 'ArrowDown') $('[aria-pressed="true"]', dialog).focus();
      e.preventDefault();
      e.stopPropagation();
    }
  });
  dialog.addEventListener('cancel', close);
  addEventListener('hashchange', close);
  dialog.showModal();
  $('[aria-pressed="true"]', dialog).focus();
}

on('look', () => $('.hf-switcher .hf-close')?.click());
