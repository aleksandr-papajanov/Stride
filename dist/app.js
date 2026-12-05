const key = 'forma-journal-v1';
const dateInput = document.querySelector('#date');
const status = document.querySelector('#status');
const forms = [...document.querySelectorAll('form')];
const labels = {
  food: { add: 'Добавить еду', empty: 'Пока нет записей о еде', unit: 'ккал' },
  workout: { add: 'Добавить тренировку', empty: 'Пока нет тренировок', unit: 'мин' },
};
const fullDate = new Intl.DateTimeFormat('ru', { dateStyle: 'full' });
const shortDate = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'numeric' });
const number = new Intl.NumberFormat('ru');
let entries = readEntries();
let day = dateKey(new Date());

function readEntries() {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '[]');
    if (!Array.isArray(saved)) throw new Error('Invalid journal');
    return saved;
  } catch {
    status.textContent = 'Не удалось прочитать сохранённые записи.';
    return [];
  }
}

function save(next, message) {
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    status.textContent = 'Не удалось сохранить запись. Проверьте настройки браузера.';
    return false;
  }
  entries = next;
  status.textContent = message;
  render();
  return true;
}

function dateKey(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

function dateObject(value) {
  return new Date(value + 'T12:00:00');
}

function setDay(value) {
  if (!value || !Number.isFinite(dateObject(value).getTime())) return;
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
      button('Удалить', () => {
        if (!window.confirm('Удалить запись «' + item.name + '»?')) return;
        if (save(entries.filter((entry) => entry.id !== item.id), 'Запись удалена.')) {
          const form = forms.find((candidate) => candidate.dataset.editId === item.id);
          if (form) resetForm(form);
        }
      }),
    );
    return row;
  }));
}

function renderWeek() {
  const week = Array.from({ length: 7 }, (_, index) => {
    const date = dateObject(day);
    date.setDate(date.getDate() - 6 + index);
    const value = dateKey(date);
    const items = entries.filter((entry) => entry.day === value);
    return {
      date, value,
      calories: sum(items.filter((entry) => entry.kind === 'food')),
      workouts: items.filter((entry) => entry.kind === 'workout').length,
    };
  });
  const max = Math.max(1, ...week.map((item) => item.calories));
  document.querySelector('#week').replaceChildren(...week.map((item) => {
    const tile = button('', () => setDay(item.value));
    tile.setAttribute('aria-current', String(item.value === day));
    tile.setAttribute('aria-label', fullDate.format(item.date) + ', ' + item.calories + ' ккал');
    const track = element('span', '');
    track.className = 'track';
    const bar = element('span', '');
    bar.className = 'bar';
    bar.style.height = (100 * item.calories / max) + '%';
    track.append(bar);
    tile.append(track, element('span', shortDate.format(item.date)), element('span', number.format(item.calories)));
    return tile;
  }));
  const count = week.reduce((total, item) => total + item.workouts, 0);
  document.querySelector('#week-summary').textContent =
    number.format(week.reduce((total, item) => total + item.calories, 0)) +
    ' ккал из еды · Тренировки за 7 дней — ' + number.format(count);
}

function render() {
  dateInput.value = day;
  document.querySelector('#day-label').textContent = fullDate.format(dateObject(day));
  const food = entries.filter((item) => item.day === day && item.kind === 'food');
  const workouts = entries.filter((item) => item.day === day && item.kind === 'workout');
  document.querySelector('#calories').textContent = number.format(sum(food));
  document.querySelector('#workouts').textContent = number.format(workouts.length);
  document.querySelector('#minutes').textContent = number.format(sum(workouts));
  renderList('food', food);
  renderList('workout', workouts);
  renderWeek();
}

for (const form of forms) {
  form.querySelector('.cancel').addEventListener('click', () => resetForm(form));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const name = data.get('name').trim();
    if (!name) {
      status.textContent = 'Введите название.';
      form.elements.namedItem('name').focus();
      return;
    }
    const editId = form.dataset.editId;
    const item = {
      id: editId ?? crypto.randomUUID(),
      kind: form.dataset.kind,
      day,
      name,
      amount: Number(data.get('amount')),
    };
    const next = editId ? entries.map((entry) => entry.id === editId ? item : entry) : [...entries, item];
    if (save(next, editId ? 'Запись обновлена.' : 'Запись добавлена.')) resetForm(form);
  });
}

dateInput.addEventListener('change', () => setDay(dateInput.value));
document.querySelector('#today').addEventListener('click', () => setDay(dateKey(new Date())));
window.addEventListener('storage', (event) => {
  if (event.key !== key && event.key !== null) return;
  entries = readEntries();
  forms.forEach(resetForm);
  render();
});
render();
