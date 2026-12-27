/** Who made this pre-roll, in the corner the Studio chose (also used by the Studio's own preview). */
export function showCredit(el, credit) {
  el.hidden = !credit?.text;
  el.className = `credit at-${credit?.place || 'br'} size-${credit?.size || 'm'}`;
  el.textContent = credit?.text || '';
}
