const $ = selector => document.querySelector(selector);
const content = $('#content');
const editor = $('#editor');
const editorForm = $('#editor-form');
const confirmDialog = $('#confirm-dialog');
const pages = {
  equipment: { title: 'Оборудование', section: 'Реестр', description: 'Просмотр и управление единицами оборудования', add: 'Добавить оборудование', singular: 'оборудование', key: 'idEquipment',
    fields: [['Eq_name', 'Название оборудования', 255], ['Devs','Производитель',255], ['Equipment_type','Тип оборудования',100]] },
  protocols: { title: 'Протоколы', section: 'Испытания', description: 'Результаты проведённых тестов и расчёт состояния оборудования', add: 'Создать протокол', singular: 'протокол', key: 'idProtocole' },
  employees: { title: 'Сотрудники', section: 'Справочник', description: 'Сотрудники, проводящие тестирование оборудования', add: 'Добавить сотрудника', singular: 'сотрудника', key: 'idemployees',
    fields: [['FIO','ФИО сотрудника',255], ['phone','Телефон',50], ['cipher','Шифр отдела',100]] },
  'test-types': { title: 'Справочник тестов', section: 'Справочник', description: 'Допустимые тесты для каждого типа оборудования', add: 'Добавить тест', singular: 'тест', key: 'idtotal_tests',
    fields: [['name','Название теста',45], ['equip_type','Тип оборудования',45]] },
  reports: { title: 'Отчёты', section: 'Аналитика', description: 'Сводные результаты тестирования за выбранный месяц' }
};
let page = 'equipment';
let rows = [];
let loadingVersion = 0;
let editId = null;
let editPage = null;
let formTests = [];
let catalog = [];
let equipmentOptions = [];
let employeeOptions = [];
let reportData = null;
const nowLocal = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
let reportPeriod = nowLocal().slice(0, 7);
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const value = data => data == null || data === '' ? '—' : esc(data);
const dateLabel = data => data ? esc(String(data).slice(0, 10).split('-').reverse().join('.') + (String(data).length > 10 ? ' ' + String(data).slice(11, 16) : '')) : '—';
const statusText = data => ({1:'Исправно',2:'С замечаниями',3:'Неисправно'}[Number(data)] || 'Не рассчитан');
const badge = (data, equipment = false) => {
  const n = Number(data);
  const known = [1,2,3].includes(n);
  const label = known ? statusText(n) : (equipment ? (data && Number(data) !== 0 ? String(data) : 'Нет результата') : 'Не рассчитан');
  return '<span class="badge ' + ({1:'ok',2:'warn',3:'bad'}[n] || 'neutral') + '">' + esc(label) + '</span>';
};
async function api(url, method = 'GET', data) {
  const response = await fetch('/api' + url, {
    method,
    headers: data === undefined ? {} : { 'Content-Type': 'application/json' },
    ...(data === undefined ? {} : { body: JSON.stringify(data) })
  });
  if (response.status === 204) return null;
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Ошибка HTTP ' + response.status);
  return result;
}
function feedback(message, error = false) {
  const box = $('#feedback');
  box.hidden = !message;
  box.className = error ? 'error' : '';
  box.textContent = message || '';
}
function setConnection(connected) {
  $('#connection-dot').className = 'dot ' + (connected ? 'ok' : 'error');
  $('#connection-text').textContent = connected ? 'MySQL подключена' : 'Нет связи с MySQL';
}
function metric(label, number, tone = '') {
  return '<article class="metric ' + tone + '"><small>' + esc(label) + '</small><strong>' + esc(number) + '</strong></article>';
}
function showMetrics() {
  const metrics = $('#metrics');
  if (page === 'equipment') {
    metrics.innerHTML = metric('Единиц оборудования', rows.length) + metric('Исправно', rows.filter(x => Number(x.eq_state) === 1).length, 'green') + metric('С замечаниями', rows.filter(x => Number(x.eq_state) === 2).length, 'amber') + metric('Неисправно', rows.filter(x => Number(x.eq_state) === 3).length, 'red');
  } else if (page === 'protocols') {
    metrics.innerHTML = metric('Всего протоколов', rows.length) + metric('Результат рассчитан', rows.filter(x => [1,2,3].includes(Number(x.protocol_status))).length, 'green') + metric('Ожидают расчёта', rows.filter(x => ![1,2,3].includes(Number(x.protocol_status))).length, 'amber') + metric('Проведено тестов', rows.reduce((a,x) => a + Number(x.tests_count), 0));
  } else metrics.innerHTML = '';
}
function table(headers, body, empty = 'Нет записей') {
  return '<div class="table-wrap"><table><thead><tr>' + headers.map(h => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' +
    (body.length ? body.join('') : '<tr><td colspan="' + headers.length + '" class="empty"><strong>' + esc(empty) + '</strong></td></tr>') + '</tbody></table></div>';
}
const cells = (...values) => '<tr>' + values.map(v => '<td>' + v + '</td>').join('') + '</tr>';
function action(text, name, id, type = '') {
  return '<button type="button" class="action ' + type + '" data-action="' + name + '" data-id="' + esc(id) + '">' + esc(text) + '</button>';
}
function actions(row) {
  const id = row[pages[page].key];
  return '<div class="actions">' + (page === 'protocols' ? action('Открыть','view',id) + (![1,2,3].includes(Number(row.protocol_status)) ? action('Рассчитать','finalize',id,'finalize') : '') : '') +
    action('Изменить','edit',id) + action('Удалить','delete',id,'delete') + '</div>';
}
function renderTable() {
  const search = ($('#search')?.value || '').trim().toLowerCase();
  const filter = $('#status-filter')?.value || '';
  const shown = rows.filter(row => {
    const status = page === 'equipment' ? row.eq_state : row.protocol_status;
    return Object.values(row).some(x => String(x ?? '').toLowerCase().includes(search)) && (!filter || (filter === 'pending' ? ![1,2,3].includes(Number(status)) : String(status) === filter));
  });
  let headers, body;
  if (page === 'equipment') {
    headers = ['Код','Название','Производитель','Тип','Последнее тестирование','Состояние','Действия'];
    body = shown.map(x => cells(value(x.idEquipment), '<span class="cell-main">' + value(x.Eq_name) + '</span>', value(x.Devs), value(x.Equipment_type), dateLabel(x.last_test).slice(0,10), badge(x.eq_state,true), actions(x)));
  } else if (page === 'protocols') {
    headers = ['№','Оборудование','Сотрудник','Дата','Тесты (успешные / все)','Статус','Действия'];
    body = shown.map(x => cells(value(x.idProtocole), '<span class="cell-main">' + value(x.Eq_name) + '</span>', value(x.FIO), dateLabel(x.test_date), value(x.successful_tests) + ' / ' + value(x.tests_count), badge(x.protocol_status), actions(x)));
  } else if (page === 'employees') {
    headers = ['Код','ФИО','Телефон','Шифр отдела','Действия'];
    body = shown.map(x => cells(value(x.idemployees), '<span class="cell-main">' + value(x.FIO) + '</span>', value(x.phone), value(x.cipher), actions(x)));
  } else {
    headers = ['Код','Название теста','Тип оборудования','Действия'];
    body = shown.map(x => cells(value(x.idtotal_tests), '<span class="cell-main">' + value(x.name) + '</span>', value(x.equip_type), actions(x)));
  }
  $('#table-area').innerHTML = table(headers, body, search || filter ? 'По заданным условиям ничего не найдено' : 'Записей пока нет');
  $('#table-count').textContent = 'Показано ' + shown.length + ' из ' + rows.length;
}
function renderList() {
  content.innerHTML = '<div class="toolbar"><input id="search" class="search" type="search" placeholder="Поиск по записям…" aria-label="Поиск">' +
    (['equipment','protocols'].includes(page) ? '<select id="status-filter" aria-label="Фильтр по состоянию"><option value="">Все статусы</option><option value="1">Исправно</option><option value="2">С замечаниями</option><option value="3">Неисправно</option><option value="pending">' + (page === 'protocols' ? 'Не рассчитан' : 'Нет результата') + '</option></select>' : '') +
    '<button class="secondary" data-action="refresh">Обновить</button></div><div id="table-area"></div><footer class="table-footer" id="table-count"></footer>';
  $('#search').addEventListener('input', renderTable);
  $('#status-filter')?.addEventListener('change', renderTable);
  renderTable();
}
async function load(clearMessage = true) {
  const version = ++loadingVersion;
  if (clearMessage) feedback('');
  content.innerHTML = '<div class="loading">Загрузка данных…</div>';
  $('#metrics').innerHTML = '';
  try {
    if (page === 'reports') {
      const result = await api('/reports/monthly?period=' + encodeURIComponent(reportPeriod));
      if (version !== loadingVersion) return;
      reportData = result;
      renderReport();
    } else {
      const data = await api('/' + page);
      if (version !== loadingVersion) return;
      rows = data;
      showMetrics();
      renderList();
    }
    setConnection(true);
  } catch (error) {
    if (version !== loadingVersion) return;
    feedback(error.message, true);
    content.innerHTML = '<div class="empty"><strong>Не удалось загрузить данные</strong><p>Проверьте подключение к базе данных.</p><button class="secondary" data-action="refresh">Повторить</button></div>';
    api('/health').then(() => setConnection(true)).catch(() => setConnection(false));
  }
}
function navigate(next) {
  page = next;
  document.querySelectorAll('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.page === page));
  const spec = pages[page];
  $('#page-title').textContent = spec.title;
  $('#section-name').textContent = spec.section;
  $('#page-description').textContent = spec.description;
  $('#add-button').hidden = !spec.add;
  $('#add-button').textContent = '＋ ' + (spec.add || '');
  load();
}
function renderReport() {
  const data = reportData;
  const count = data.equipment.reduce((sum, item) => sum + Number(item.tests_count), 0);
  const passed = data.equipment.reduce((sum, item) => sum + Number(item.successful_tests), 0);
  $('#metrics').innerHTML = metric('Протоколов за период',data.protocols.length) + metric('Всего тестов',count) + metric('Успешные',passed,'green') + metric('Неуспешные',data.equipment.reduce((sum,item) => sum + Number(item.failed_tests),0),'red');
  content.innerHTML = '<form class="toolbar" id="report-form"><label for="report-period">Отчётный месяц</label><input id="report-period" type="month" value="' + esc(reportPeriod) + '" required min="1000-01" max="9999-11"><button class="primary">Сформировать</button></form>' +
    '<section class="report-block"><h2>Сводка по оборудованию</h2>' + table(['Код','Оборудование','Тип','Тестов','Успешных','Неуспешных','Последнее испытание'],
    data.equipment.map(x => cells(value(x.idEquipment),value(x.Eq_name),value(x.Equipment_type),value(x.tests_count),value(x.successful_tests),value(x.failed_tests),dateLabel(x.last_test_date))), 'За выбранный месяц данных нет') + '</section>' +
    '<section class="report-block"><h2>Протоколы за период</h2>' + table(['№','Оборудование','Сотрудник','Дата','Статус'],data.protocols.map(x => cells(value(x.idProtocole),value(x.Eq_name),value(x.FIO),dateLabel(x.test_date),badge(x.protocol_status))), 'За выбранный месяц протоколов нет') + '</section>';
  $('#report-form').addEventListener('submit', event => { event.preventDefault(); reportPeriod = $('#report-period').value; load(); });
}
function inputField(key,label,max, current) {
  return '<label class="field full">' + esc(label) + '<input name="' + key + '" required maxlength="' + max + '" value="' + esc(current) + '"></label>';
}
function option(id, label, selected) {
  return '<option value="' + esc(id) + '"' + (String(id) === String(selected) ? ' selected' : '') + '>' + esc(label) + '</option>';
}
function dialogError(message) {
  $('#dialog-error').hidden = !message;
  $('#dialog-error').textContent = message || '';
}
function openDialog(title, html, readOnly = false) {
  $('#dialog-title').textContent = title;
  $('#dialog-fields').innerHTML = html;
  $('#save-button').hidden = readOnly;
  $('#save-button').disabled = false;
  $('#cancel-dialog').textContent = readOnly ? 'Закрыть' : 'Отмена';
  dialogError('');
  if (!editor.open) editor.showModal();
}
async function edit(rowId = null) {
  const targetPage = page;
  editId = rowId;
  editPage = targetPage;
  try {
    const record = rowId == null ? {} : await api('/' + targetPage + '/' + rowId);
    if (targetPage !== page) return;
    const spec = pages[targetPage];
    const title = rowId == null ? spec.add : 'Изменить ' + spec.singular;
    if (targetPage !== 'protocols') {
      openDialog(title, '<div class="form-grid">' + spec.fields.map(field => inputField(...field, record[field[0]])).join('') + '</div>');
      return;
    }
    [equipmentOptions, employeeOptions, catalog] = await Promise.all([api('/equipment'), api('/employees'), api('/test-types')]);
    if (targetPage !== page) return;
    formTests = (record.tests || []).map(x => ({ idTtotal_tests:x.idTtotal_tests, test_name:x.test_name, exit_code:x.exit_code == null ? '' : String(x.exit_code), test_result:x.test_result || '' }));
    openDialog(title, '<div class="form-grid"><label class="field full">Оборудование<select name="idEquipment" required><option value="">Выберите оборудование</option>' +
      equipmentOptions.map(x => option(x.idEquipment,x.Eq_name + ' · ' + x.Equipment_type,record.idEquipment)).join('') + '</select></label>' +
      '<label class="field full">Сотрудник<select name="idEmployee" required><option value="">Выберите сотрудника</option>' + employeeOptions.map(x => option(x.idemployees,x.FIO,record.idEmployee)).join('') +
      '</select></label><label class="field full">Дата и время испытания<input type="datetime-local" name="test_date" required value="' + esc(record.test_date ? String(record.test_date).replace(' ','T').slice(0,16) : nowLocal()) + '"></label></div>' +
      '<section class="test-section"><h3>Список тестов</h3><p class="hint">Доступные тесты зависят от типа выбранного оборудования. Статус рассчитывается после сохранения протокола. Если в старом протоколе тест не связан со справочником, для редактирования уберите его и добавьте соответствующий тест из справочника.</p><div class="test-picker"><select id="test-picker" aria-label="Выбрать тест"></select><button type="button" id="add-test" class="secondary">Добавить</button></div><div id="test-cards"></div></section>');
    const equipmentSelect = editorForm.elements.idEquipment;
    let previousEquipment = equipmentSelect.value;
    equipmentSelect.addEventListener('change', () => {
      if (formTests.length && !window.confirm('При смене оборудования текущий список тестов будет очищен. Продолжить?')) { equipmentSelect.value = previousEquipment; return; }
      formTests = []; previousEquipment = equipmentSelect.value; renderTests();
    });
    $('#add-test').addEventListener('click', () => {
      const choice = catalog.find(x => String(x.idtotal_tests) === $('#test-picker').value);
      if (!choice) return;
      formTests.push({idTtotal_tests:choice.idtotal_tests,test_name:choice.name,exit_code:'1',test_result:''});
      renderTests();
    });
    renderTests();
  } catch (error) {
    feedback(error.message,true);
  }
}
function renderTests() {
  const equipment = equipmentOptions.find(x => String(x.idEquipment) === editorForm.elements.idEquipment.value);
  const allowed = equipment ? catalog.filter(x => String(x.equip_type).toLowerCase() === String(equipment.Equipment_type).toLowerCase() && !formTests.some(t => String(t.idTtotal_tests) === String(x.idtotal_tests))) : [];
  $('#test-picker').innerHTML = '<option value="">' + (allowed.length ? 'Выберите тест' : 'Нет доступных тестов') + '</option>' + allowed.map(x => option(x.idtotal_tests,x.name,'')).join('');
  $('#add-test').disabled = !allowed.length;
  $('#test-cards').innerHTML = formTests.length ? formTests.map((test,i) => '<article class="test-card"><div class="test-card-header"><strong>' + esc(test.test_name) + (test.idTtotal_tests == null ? ' (нет связи со справочником)' : '') + '</strong><button type="button" class="action delete" data-remove-test="' + i + '">Убрать</button></div><div class="form-grid"><label class="field">Код завершения<select data-test-index="' + i + '" data-test-field="exit_code">' + option('','Выберите код',test.exit_code) + option('1','1 — успешный',test.exit_code) + option('0','0 — неуспешный',test.exit_code) + '</select></label><label class="field">Примечание<textarea rows="2" maxlength="10000" data-test-index="' + i + '" data-test-field="test_result">' + esc(test.test_result) + '</textarea></label></div></article>').join('') : '<div class="empty">Тесты не добавлены</div>';
  $('#test-cards').querySelectorAll('[data-test-field]').forEach(node => node.addEventListener('input', () => { formTests[Number(node.dataset.testIndex)][node.dataset.testField] = node.value; }));
  $('#test-cards').querySelectorAll('[data-remove-test]').forEach(node => node.addEventListener('click', () => { formTests.splice(Number(node.dataset.removeTest),1); renderTests(); }));
}
async function viewProtocol(id) {
  try {
    const p = await api('/protocols/' + id);
    if (page !== 'protocols') return;
    openDialog('Протокол № ' + p.idProtocole, '<div class="detail-grid"><div><small>Оборудование</small>' + value(p.Eq_name) + '</div><div><small>Сотрудник</small>' + value(p.FIO) + '</div><div><small>Дата</small>' + dateLabel(p.test_date) + '</div><div><small>Статус</small>' + badge(p.protocol_status) + '</div></div>' +
      table(['Тест','Код','Примечание'],p.tests.map(t => cells(value(t.test_name),t.exit_code == null ? 'Не указан' : Number(t.exit_code) === 1 ? '<span class="badge ok">1 — успешный</span>' : '<span class="badge bad">0 — неуспешный</span>',value(t.test_result))), 'Тесты пока не добавлены'), true);
  } catch (error) { feedback(error.message,true); }
}
async function removeRecord(id) {
  const currentPage = page;
  $('#confirm-text').textContent = currentPage === 'protocols' ? 'Протокол и все входящие в него тесты будут удалены. Продолжить?' : 'Удалить выбранную запись? Связанные данные могут препятствовать удалению.';
  confirmDialog.returnValue = 'cancel';
  confirmDialog.showModal();
  const choice = await new Promise(resolve => confirmDialog.addEventListener('close', () => resolve(confirmDialog.returnValue),{once:true}));
  if (choice !== 'delete') return;
  try { await api('/' + currentPage + '/' + id, 'DELETE'); if (page === currentPage) { feedback('Запись удалена'); await load(false); } }
  catch (error) { feedback(error.message,true); }
}
async function finalize(id) {
  try { const result = await api('/protocols/' + id + '/finalize','POST'); if (page === 'protocols') { feedback('Статус рассчитан: ' + statusText(result.protocol_status)); await load(false); } }
  catch (error) { feedback(error.message,true); }
}
editorForm.addEventListener('submit', async event => {
  event.preventDefault();
  if ($('#save-button').hidden || $('#save-button').disabled) return;
  const data = Object.fromEntries(new FormData(editorForm));
  if (editPage === 'protocols') data.tests = formTests;
  const updateId = editId;
  const currentPage = editPage;
  $('#save-button').disabled = true;
  try {
    await api('/' + currentPage + (updateId == null ? '' : '/' + updateId),updateId == null ? 'POST' : 'PUT',data);
    editor.close();
    if (page === currentPage) { feedback(updateId == null ? 'Запись добавлена' : 'Изменения сохранены'); await load(false); }
  } catch (error) { dialogError(error.message); }
  finally { $('#save-button').disabled = false; }
});
$('#cancel-dialog').addEventListener('click', () => editor.close());
$('#close-dialog').addEventListener('click', () => editor.close());
$('#add-button').addEventListener('click', () => edit());
function navigateFromHash() {
  const name = window.location.hash.slice(1);
  const next = Object.hasOwn(pages, name) ? name : 'equipment';
  if (name !== next) window.history.replaceState(null, '', '#' + next);
  if (editor.open) editor.close();
  if (confirmDialog.open) {
    confirmDialog.returnValue = 'cancel';
    confirmDialog.close();
  }
  navigate(next);
}
document.querySelectorAll('.nav-item').forEach(button => button.addEventListener('click', () => {
  const hash = '#' + button.dataset.page;
  if (window.location.hash === hash) navigateFromHash();
  else window.location.hash = hash;
}));
window.addEventListener('hashchange', navigateFromHash);
content.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const id = button.dataset.id;
  switch (button.dataset.action) {
    case 'edit': edit(id); break;
    case 'delete': removeRecord(id); break;
    case 'view': viewProtocol(id); break;
    case 'finalize': finalize(id); break;
    case 'refresh': load(); break;
  }
});
navigateFromHash();
