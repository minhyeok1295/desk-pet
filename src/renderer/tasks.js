// Tasks window: full list — add, rename, delete, reorder, set current, mark done, completed today.
// Plain data edits go straight to the shared store. Marking a task done is a game action
// (bond, treat, the dog's reaction), so the overlay runs it.
(() => {
  const $ = id => document.getElementById(id);
  let S = DD.normalize(window.desk.getState());
  DD.sync.mark(S);
  const save = () => DD.sync.commit(S);

  let editing = 0; // id of the task being renamed

  const timeOf = ms => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

  function render() {
    const openTasks = S.tasks.filter(t => !t.d);
    const done = S.tasks.filter(t => t.d).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
    $('openCount').textContent = openTasks.length ? `· ${openTasks.length}` : '';
    $('doneCount').textContent = done.length ? `· ${done.length}` : '';
    $('list').innerHTML = openTasks.length
      ? openTasks.map(t => `<li data-id="${t.id}">
          <span class="drag" draggable="true" title="Drag to reorder" aria-hidden="true">⋮⋮</span>
          ${editing === t.id
            ? `<input type="text" class="editing" maxlength="80" value="${DD.esc(t.t)}" aria-label="Task name">`
            : `<button class="pick" data-pick="${t.id}" aria-pressed="${t.id === S.cur}" title="Make this your current task (Alt+↑/↓ to reorder)">${DD.esc(t.t)}</button>
               <button class="edit" data-edit="${t.id}" aria-label="Rename" title="Rename">✎</button>
               <button class="ok" data-ok="${t.id}">Done</button>`}
          <button class="del" data-del="${t.id}" aria-label="Delete" title="Delete">×</button></li>`).join('')
      : '<li class="empty">Nothing to do. Add a task above.</li>';
    $('doneList').innerHTML = done.length
      ? done.map(t => `<li class="done" data-id="${t.id}">
          <button class="pick" disabled>${DD.esc(t.t)}</button>
          <span class="when">${t.doneAt ? timeOf(t.doneAt) : ''}</span>
          <button class="del" data-del="${t.id}" aria-label="Delete" title="Delete">×</button></li>`).join('')
      : '<li class="empty">Nothing finished yet today.</li>';
    const inp = $('list').querySelector('input.editing');
    if (inp && document.activeElement !== inp) { inp.focus(); inp.select(); }
  }

  function startEdit(id) { editing = id; render(); }
  function finishEdit(keep) {
    const inp = $('list').querySelector('input.editing');
    const t = S.tasks.find(x => x.id === editing);
    const id = editing;
    editing = 0;
    if (keep && t && inp && inp.value.trim()) t.t = inp.value.trim();
    save(); render();
    const b = $('list').querySelector(`[data-pick="${id}"]`);
    if (b) b.focus();
  }

  // Move task `id` next to task `targetId` (before it, or after it if `after`)
  function moveTask(id, targetId, after) {
    if (id === targetId) return;
    const i = S.tasks.findIndex(t => t.id === id);
    if (i < 0) return;
    const [t] = S.tasks.splice(i, 1);
    const j = S.tasks.findIndex(x => x.id === targetId);
    if (j < 0) { S.tasks.splice(i, 0, t); return; }
    S.tasks.splice(after ? j + 1 : j, 0, t);
    save(); render();
  }
  // Alt+↑/↓: swap with the neighbouring unfinished task
  function nudgeTask(id, dir) {
    const openTasks = S.tasks.filter(t => !t.d);
    const k = openTasks.findIndex(t => t.id === id);
    const other = openTasks[k + dir];
    if (!other) return;
    moveTask(id, other.id, dir > 0);
    const b = $('list').querySelector(`[data-pick="${id}"]`);
    if (b) b.focus();
  }
  function addTask(text) {
    const v = String(text || '').trim();
    if (!v) return;
    S.tasks.push({ id: S.next++, t: v, d: false });
    save(); render();
  }
  function deleteTask(id) {
    S.tasks = S.tasks.filter(t => t.id !== id);
    if (S.cur === id) S.cur = 0;
    if (editing === id) editing = 0;
    save(); render();
  }
  function pickTask(id) { S.cur = S.cur === id ? 0 : id; save(); render(); }
  const completeTask = id => window.desk.act('completeTask', id); // the overlay runs the game logic

  $('addForm').addEventListener('submit', e => {
    e.preventDefault();
    addTask($('addInput').value);
    $('addInput').value = '';
  });
  document.body.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.ok) completeTask(+b.dataset.ok);
    else if (b.dataset.del) deleteTask(+b.dataset.del);
    else if (b.dataset.pick) pickTask(+b.dataset.pick);
    else if (b.dataset.edit) startEdit(+b.dataset.edit);
  });
  $('list').addEventListener('keydown', e => {
    if (e.target.matches('input.editing')) {
      if (e.key === 'Enter') { e.preventDefault(); finishEdit(true); }
      if (e.key === 'Escape') finishEdit(false);
      return;
    }
    const pick = e.target.closest('[data-pick]');
    if (pick && e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      nudgeTask(+pick.dataset.pick, e.key === 'ArrowUp' ? -1 : 1);
    }
  });
  $('list').addEventListener('focusout', e => { if (e.target.matches('input.editing') && editing) finishEdit(true); });

  // Drag ⋮⋮ to reorder
  let dragId = 0;
  const clearDrop = () => $('list').querySelectorAll('.drop-before, .drop-after, .dragging').forEach(li => li.classList.remove('drop-before', 'drop-after', 'dragging'));
  $('list').addEventListener('dragstart', e => {
    const li = e.target.closest('li[data-id]');
    if (!li || !e.target.classList.contains('drag')) { e.preventDefault(); return; }
    dragId = +li.dataset.id;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(dragId));
    e.dataTransfer.setDragImage(li, 12, 16);
    li.classList.add('dragging');
  });
  const dropTarget = e => {
    const li = e.target.closest('li[data-id]');
    if (!dragId || !li || +li.dataset.id === dragId) return null;
    const r = li.getBoundingClientRect();
    return { li, id: +li.dataset.id, after: e.clientY > r.top + r.height / 2 };
  };
  $('list').addEventListener('dragover', e => {
    const d = dropTarget(e);
    if (!d) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    $('list').querySelectorAll('.drop-before, .drop-after').forEach(li => li.classList.remove('drop-before', 'drop-after'));
    d.li.classList.add(d.after ? 'drop-after' : 'drop-before');
  });
  $('list').addEventListener('drop', e => {
    const d = dropTarget(e);
    e.preventDefault();
    const id = dragId;
    dragId = 0; clearDrop();
    if (d) moveTask(id, d.id, d.after);
  });
  $('list').addEventListener('dragend', () => { dragId = 0; clearDrop(); });

  // Changes from the overlay or the other window. Keep a rename in progress.
  DD.sync.listen(() => S, keys => {
    if (!keys.some(k => k === 'tasks' || k === 'cur')) return;
    if (editing && !S.tasks.some(t => t.id === editing && !t.d)) editing = 0;
    if (editing) {
      const inp = $('list').querySelector('input.editing');
      const draft = inp ? inp.value : null;
      render();
      const again = $('list').querySelector('input.editing');
      if (again && draft != null) again.value = draft;
    } else render();
  });

  render();
  setTimeout(() => $('addInput').focus(), 0);

  // For the smoke test (not used normally)
  DD.__test = { get S() { return S; }, addTask, deleteTask, pickTask, moveTask, nudgeTask, startEdit, finishEdit, completeTask };
})();
