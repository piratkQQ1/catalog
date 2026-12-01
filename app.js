const BASE = 'https://dummyjson.com/products';
const LIMIT = 10;

const $ = (id) => document.getElementById(id);

let shown = [];     // товары на экране
let offset = 0;
let total = 0;
let paging = true;  // false во время поиска или фильтра
let repeat = null;  // функция для кнопки «Повторить»

// ===== запросы =====

async function getJson(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) throw new Error('статус ' + res.status);
  return { status: res.status, data: await res.json() };
}

// ===== хранилище =====

function load(key) {
  return JSON.parse(localStorage.getItem(key) || '[]');
}

function save(key, list) {
  localStorage.setItem(key, JSON.stringify(list));
}

function switchFavorite(item) {
  const favs = load('fav');
  const rest = favs.filter((f) => f.id !== item.id);
  save('fav', rest.length === favs.length ? [...favs, item] : rest);
}

// ===== вывод =====

function message(text, canRepeat) {
  const box = $('message');
  box.textContent = text;
  if (canRepeat) {
    const btn = document.createElement('button');
    btn.textContent = 'Повторить';
    btn.addEventListener('click', repeat);
    box.append(' ', btn);
  }
}

function makeRow(item) {
  const li = document.createElement('li');
  li.dataset.id = item.id;

  if (item.thumbnail) {
    const img = document.createElement('img');
    img.src = item.thumbnail;
    img.alt = '';
    li.append(img);
  }

  const info = document.createElement('div');
  info.className = 'info';
  const name = document.createElement('b');
  name.textContent = item.title;
  const meta = document.createElement('span');
  meta.textContent = `${item.category} · $${item.price} · рейтинг ${item.rating ?? '—'}`;
  info.append(name, meta);

  const star = document.createElement('button');
  star.className = 'star';
  star.dataset.star = item.id;
  star.textContent = 'В избранное';
  star.classList.toggle('on', load('fav').some((f) => f.id === item.id));

  li.append(info, star);
  return li;
}

function draw() {
  let items = $('fav-only').checked ? load('fav') : shown;
  const [key, dir] = $('order').value.split(':');
  if (key) {
    items = [...items].sort((a, b) => ((a[key] ?? 0) - (b[key] ?? 0)) * dir);
  }
  $('goods').replaceChildren(...items.map(makeRow));
  if (!items.length) message('Ничего не найдено');
  else if ($('message').textContent === 'Ничего не найдено') message('');
  $('more').hidden = !paging || offset >= total || $('fav-only').checked;
}

// ===== загрузка =====

async function show(task) {
  repeat = () => show(task);
  message('Загрузка...');
  try {
    await task();
    message('');
    draw();
  } catch (e) {
    message('Ошибка загрузки: ' + e.message, true);
  }
}

function firstPage() {
  return show(async () => {
    const { data } = await getJson(`${BASE}?limit=${LIMIT}&skip=0`);
    paging = true;
    shown = [...load('mine'), ...data.products];
    offset = data.products.length;
    total = data.total;
  });
}

function nextPage() {
  return show(async () => {
    const { data } = await getJson(`${BASE}?limit=${LIMIT}&skip=${offset}`);
    shown = shown.concat(data.products);
    offset += data.products.length;
  });
}

function find(text) {
  return show(async () => {
    const { data } = await getJson(`${BASE}/search?q=${encodeURIComponent(text)}`);
    paging = false;
    shown = data.products;
  });
}

function byCategory(cat) {
  return show(async () => {
    const { data } = await getJson(`${BASE}/category/${encodeURIComponent(cat)}`);
    paging = false;
    shown = data.products;
  });
}

async function categories() {
  const { data } = await getJson(`${BASE}/category-list`);
  for (const c of data) {
    $('cat-filter').append(new Option(c, c));
    $('new-cat').append(new Option(c, c));
  }
}

// ===== карточка товара =====

async function openDetails(id) {
  const box = $('details-content');
  $('details').showModal();
  // свои товары есть только в localStorage
  let item = load('mine').find((m) => m.id === id);
  if (!item) {
    box.textContent = 'Загрузка...';
    try {
      item = (await getJson(`${BASE}/${id}`)).data;
    } catch (e) {
      box.textContent = 'Не получилось загрузить: ' + e.message;
      return;
    }
  }
  const h = document.createElement('h3');
  h.textContent = item.title;
  const lines = [
    'Описание: ' + (item.description || '—'),
    'Бренд: ' + (item.brand || '—'),
    'Остаток: ' + (item.stock ?? '—'),
    'Цена: $' + item.price,
    'Рейтинг: ' + (item.rating ?? '—'),
  ].map((t) => {
    const p = document.createElement('p');
    p.textContent = t;
    return p;
  });
  box.replaceChildren(h, ...lines);
}

// ===== форма =====

function check(form) {
  const errors = {
    title: form.title.value.trim().length < 3 ? 'Минимум 3 символа' : '',
    price: Number(form.price.value) > 0 ? '' : 'Цена должна быть больше 0',
    description: form.description.value.trim().length < 10 ? 'Минимум 10 символов' : '',
  };
  for (const field in errors) $(field + '-error').textContent = errors[field];
  return Object.values(errors).every((e) => !e);
}

async function createItem(event) {
  event.preventDefault();
  const form = event.target;
  if (!check(form)) return;

  $('save').disabled = true;
  try {
    const { status, data } = await getJson(`${BASE}/add`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: form.title.value.trim(),
        price: Number(form.price.value),
        category: form.category.value,
        description: form.description.value.trim(),
      }),
    });
    if (status !== 201) throw new Error('статус ' + status);
    const item = { ...data, id: Date.now() };
    save('mine', [item, ...load('mine')]);
    shown.unshift(item);
    draw();
    form.reset();
    $('save-info').textContent = 'Сохранено (201)';
  } catch (e) {
    $('save-info').textContent = 'Ошибка: ' + e.message;
  }
  $('save').disabled = false;
}

// ===== обработчики =====

$('find-form').addEventListener('submit', (e) => {
  e.preventDefault();
  $('cat-filter').value = '';
  const text = $('query').value.trim();
  text ? find(text) : firstPage();
});

$('cat-filter').addEventListener('change', () => {
  $('query').value = '';
  const cat = $('cat-filter').value;
  cat ? byCategory(cat) : firstPage();
});

$('order').addEventListener('change', draw);
$('fav-only').addEventListener('change', draw);
$('more').addEventListener('click', nextPage);

$('clear').addEventListener('click', () => {
  $('query').value = '';
  $('cat-filter').value = '';
  $('order').value = '';
  $('fav-only').checked = false;
  firstPage();
});

// делегирование: один обработчик на весь список
$('goods').addEventListener('click', (e) => {
  const star = e.target.closest('[data-star]');
  if (star) {
    const id = Number(star.dataset.star);
    const item = [...shown, ...load('fav')].find((x) => x.id === id);
    if (item) switchFavorite(item);
    draw();
    return;
  }
  const row = e.target.closest('li');
  if (row) openDetails(Number(row.dataset.id));
});

// закрытие: крестик, фон (клик по самому dialog), Esc закрывает dialog сам
$('details-close').addEventListener('click', () => $('details').close());
$('details').addEventListener('click', (e) => {
  if (e.target === $('details')) $('details').close();
});

$('new-item').addEventListener('submit', createItem);

categories().catch((e) => message('Категории не загрузились: ' + e.message));
firstPage();
