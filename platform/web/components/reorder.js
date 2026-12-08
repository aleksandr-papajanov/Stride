function sortableRow(element) {
  return element?.closest('[data-sort-key]');
}

export function nudgeListRow(event, direction, commit) {
  const handle = event.currentTarget;
  const row = sortableRow(handle);
  const rows = [...row.parentElement.querySelectorAll(':scope > [data-sort-key]')];
  const target = rows[rows.indexOf(row) + direction];
  if (target) Promise.resolve(commit(row.dataset.sortKey, target.dataset.sortKey))
    .then(() => requestAnimationFrame(() => handle.focus({ preventScroll: true })));
}

export function startListDrag(event, commit) {
  if (!event.isPrimary || event.button !== 0) return;
  const handle = event.currentTarget;
  const source = sortableRow(handle);
  if (!source) return;
  const list = source.parentElement;
  const scrollsInside = list.scrollHeight > list.clientHeight && /auto|scroll/.test(getComputedStyle(list).overflowY);
  const scroller = scrollsInside ? list : document.scrollingElement;
  const { pointerId, clientY: startY } = event;
  let target = null;
  let point = null;
  let frame = 0;
  handle.setPointerCapture(pointerId);

  function updateTarget() {
    const row = sortableRow(document.elementFromPoint(point.clientX, point.clientY));
    target?.removeAttribute('data-sort-target');
    target = row?.parentElement === list && row !== source ? row : null;
    if (target) {
      const follows = source.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING;
      target.dataset.sortTarget = follows ? 'after' : 'before';
    }
  }

  function scrollAtEdge() {
    const bounds = scrollsInside ? list.getBoundingClientRect() : { top: 0, bottom: innerHeight };
    const top = Math.max(bounds.top, 0);
    const bottom = Math.min(bounds.bottom, innerHeight);
    const edge = Math.min(42, (bottom - top) / 3);
    const y = point.clientY;
    const scrollTop = scroller.scrollTop;
    if (y < top + edge && y >= top - edge) scroller.scrollTop -= 8;
    else if (y > bottom - edge && y <= bottom + edge) scroller.scrollTop += 8;
    if (scroller.scrollTop !== scrollTop) updateTarget();
    frame = requestAnimationFrame(scrollAtEdge);
  }

  function move(pointer) {
    if (pointer.pointerId !== pointerId || (!point && Math.abs(pointer.clientY - startY) < 4)) return;
    point = pointer;
    source.toggleAttribute('data-sorting', true);
    updateTarget();
    if (!frame) frame = requestAnimationFrame(scrollAtEdge);
  }

  function finish(pointer) {
    if (pointer.pointerId !== pointerId) return;
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', finish);
    handle.removeEventListener('lostpointercapture', finish);
    cancelAnimationFrame(frame);
    source.removeAttribute('data-sorting');
    target?.removeAttribute('data-sort-target');
    if (pointer.type === 'pointerup' && target) commit(source.dataset.sortKey, target.dataset.sortKey);
  }

  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', finish);
  handle.addEventListener('lostpointercapture', finish);
}
