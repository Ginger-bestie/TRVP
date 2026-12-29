class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function fail(message) { throw new HttpError(400, message); }
function id(value, label = 'Код') {
  if (!/^\d+$/.test(String(value)) || !Number.isSafeInteger(Number(value)) || Number(value) < 1 || Number(value) > 2147483647) {
    fail(label + ': требуется положительное целое число');
  }
  return Number(value);
}
function string(value, label, max = 255, required = true) {
  if (value == null || value === '') {
    if (required) fail('Заполните поле «' + label + '»');
    return '';
  }
  if (typeof value !== 'string') fail('Некорректное поле «' + label + '»');
  const result = value.trim();
  if ((!result && required) || result.length > max) fail('Проверьте длину поля «' + label + '»');
  return result;
}
function dateTime(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/.test(value)) fail('Укажите дату и время тестирования');
  const normalized = value.replace('T', ' ') + (value.length === 16 ? ':00' : '');
  const parsed = new Date(normalized.replace(' ', 'T') + 'Z');
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 19).replace('T', ' ') !== normalized || normalized.slice(0, 4) < '1000') {
    fail('Некорректная дата тестирования');
  }
  return normalized;
}
function exitCode(value) {
  if (!['0', '1'].includes(String(value))) fail('Код завершения должен быть 0 или 1');
  return Number(value);
}
function protocolStatus(tests) {
  if (!tests.length) fail('Для расчёта статуса добавьте хотя бы один тест');
  const passed = tests.filter(test => exitCode(test.exit_code) === 1).length;
  return passed === tests.length ? 1 : passed * 5 >= tests.length * 4 ? 2 : 3;
}
function period(value) {
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value) || Number(value.slice(0, 4)) < 1000 || value === '9999-12') fail('Укажите период в формате ГГГГ-ММ');
  const [year, month] = value.split('-').map(Number);
  return [value + '-01', month === 12 ? (year + 1) + '-01-01' : year + '-' + String(month + 1).padStart(2, '0') + '-01'];
}
module.exports = { HttpError, fail, id, string, dateTime, exitCode, protocolStatus, period };
