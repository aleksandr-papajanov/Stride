const dateInput = document.querySelector('#date');
const status = document.querySelector('#status');
const retry = document.querySelector('#retry');
const forms = [...document.querySelectorAll('form')];
const labels = Object.fromEntries(forms.map((form) => [form.dataset.kind, {
  add: form.querySelector('[type=submit]').textContent,
  empty: form.dataset.empty,
  unit: form.dataset.unit,
}]));
const { api, page } = document.body.dataset;
const fullDate = new Intl.DateTimeFormat('ru', { dateStyle: 'full' });
const shortDate = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'numeric' });
const number = new Intl.NumberFormat('ru');
let entries = [];
let day = dateKey(new Date());
let busy = false;
let loaded = false;

async function request(path = '', options) {
  const response = await fetch(api + path, options);
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    throw new Error(data?.error ?? 'Не удалось связаться с дневником. Попробуй ещё раз.');
  }
  return data;
}

function updateControls() {
  for (const form of forms) {
    for (const control of form.elements) control.disabled = busy || !loaded;
  }
  for (const control of document.querySelectorAll('li button')) control.disabled = busy;
  dateInput.disabled = busy;
  retry.disabled = busy;
}

async function loadEntries() {
  busy = true;
  status.textContent = 'Загружаю записи…';
  updateControls();
  try {
    entries = await request();
    loaded = true;
    status.textContent = '';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    busy = false;
    retry.hidden = loaded;
    render();
  }
}

async function mutate(method, id, item) {
  return request('/' + id, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Forma-Request': '1' },
    body: item ? JSON.stringify(item) : undefined,
  });
}

function dateKey(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

function dateObject(value) {
  return new Date(value + 'T12:00:00');
}

function setDay(value) {
  if (busy || !value || !Number.isFinite(dateObject(value).getTime())) return;
  day = value;
  status.textContent = '';
  forms.forEach(resetForm);
  render();
}

function sum(items) {
  return items.reduce((total, item) => total + item.amount, 0);
}

function element(tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
}

function button(value, action) {
  const node = element('button', value);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function resetForm(form) {
  form.reset();
  delete form.dataset.editId;
  delete form.dataset.newId;
  form.querySelector('[type=submit]').textContent = labels[form.dataset.kind].add;
  form.querySelector('.cancel').hidden = true;
}

function edit(item) {
  const form = forms.find((candidate) => candidate.dataset.kind === item.kind);
  form.dataset.editId = item.id;
  form.elements.namedItem('name').value = item.name;
  form.elements.namedItem('amount').value = item.amount;
  form.querySelector('[type=submit]').textContent = 'Сохранить';
  form.querySelector('.cancel').hidden = false;
  form.elements.namedItem('name').focus();
}

function renderList(kind, items) {
  const list = document.querySelector('#' + kind + '-list');
  if (!items.length) {
    const empty = element('li', labels[kind].empty);
    empty.className = 'empty';
    list.replaceChildren(empty);
    return;
  }
  list.replaceChildren(...items.map((item) => {
    const row = element('li', '');
    row.append(
      element('span', item.name),
      element('small', number.format(item.amount) + ' ' + labels[kind].unit),
      button('Изменить', () => edit(item)),
      button('Удалить', async () => {
        if (busy) return;
        if (!window.confirm('Удалить запись «' + item.name + '»?')) return;
        busy = true;
        updateControls();
        try {
          await mutate('DELETE', item.id);
          entries = entries.filter((entry) => entry.id !== item.id);
          status.textContent = 'Запись удалена.';
          const form = forms.find((candidate) => candidate.dataset.editId === item.id);
          if (form) resetForm(form);
        } catch (error) {
          status.textContent = error.message;
        } finally {
          busy = false;
          render();
        }
      }),
    );
    return row;
  }));
}

function renderWeek() {
  const workoutsPage = page === 'workouts';
  const unit = workoutsPage ? 'мин' : 'ккал';
  const week = Array.from({ length: 7 }, (_, index) => {
    const date = dateObject(day);
    date.setDate(date.getDate() - 6 + index);
    const value = dateKey(date);
    const items = entries.filter((entry) => entry.day === value);
    return {
      date, value,
      amount: sum(items.filter((entry) => entry.kind === (workoutsPage ? 'workout' : 'food'))),
      workouts: items.filter((entry) => entry.kind === 'workout').length,
    };
  });
  const max = Math.max(1, ...week.map((item) => item.amount));
  document.querySelector('#week').replaceChildren(...week.map((item) => {
    const tile = button('', () => setDay(item.value));
    tile.setAttribute('aria-current', String(item.value === day));
    tile.setAttribute('aria-label', fullDate.format(item.date) + ', ' + item.amount + ' ' + unit);
    const track = element('span', '');
    track.className = 'track';
    const bar = element('span', '');
    bar.className = 'bar';
    bar.style.height = (100 * item.amount / max) + '%';
    track.append(bar);
    tile.append(track, element('span', shortDate.format(item.date)), element('span', number.format(item.amount)));
    return tile;
  }));
  const count = week.reduce((total, item) => total + item.workouts, 0);
  const total = number.format(week.reduce((sum, item) => sum + item.amount, 0));
  const amountLabel = total + (workoutsPage ? ' мин тренировок' : ' ккал из еды');
  document.querySelector('#week-summary').textContent = page === 'nutrition'
    ? amountLabel
    : amountLabel + ' · Тренировки за 7 дней — ' + number.format(count);
}

function updateStat(id, value) {
  const node = document.getElementById(id);
  if (node) node.textContent = number.format(value);
}

function render() {
  dateInput.value = day;
  document.querySelector('#day-label').textContent = fullDate.format(dateObject(day));
  const food = entries.filter((item) => item.day === day && item.kind === 'food');
  const workouts = entries.filter((item) => item.day === day && item.kind === 'workout');
  updateStat('calories', sum(food));
  updateStat('workouts', workouts.length);
  updateStat('minutes', sum(workouts));
  if (labels.food) renderList('food', food);
  if (labels.workout) renderList('workout', workouts);
  renderWeek();
  updateControls();
}

for (const form of forms) {
  form.querySelector('.cancel').addEventListener('click', () => resetForm(form));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy || !loaded) return;
    const data = new FormData(form);
    const name = data.get('name').trim();
    if (!name) {
      status.textContent = 'Введите название.';
      form.elements.namedItem('name').focus();
      return;
    }
    const editId = form.dataset.editId;
    const id = editId ?? (form.dataset.newId ??= crypto.randomUUID());
    const item = {
      kind: form.dataset.kind,
      day,
      name,
      amount: Number(data.get('amount')),
    };
    busy = true;
    updateControls();
    try {
      const saved = await mutate(editId ? 'PUT' : 'POST', id, item);
      entries = editId ? entries.map((entry) => entry.id === id ? saved : entry) : [...entries, saved];
      status.textContent = editId ? 'Запись обновлена.' : 'Запись добавлена.';
      resetForm(form);
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      render();
    }
  });
}

dateInput.addEventListener('change', () => setDay(dateInput.value));
document.querySelector('#today').addEventListener('click', () => setDay(dateKey(new Date())));
retry.addEventListener('click', loadEntries);
render();
loadEntries();
