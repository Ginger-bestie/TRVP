const express = require('express');
const path = require('node:path');
const { transaction } = require('./db');
const { HttpError, fail, id, string, dateTime, exitCode, protocolStatus, period } = require('./validation');

const resources = {
  equipment: {
    table: 'equipment', key: 'idEquipment',
    fields: ['Eq_name', 'Devs', 'Equipment_type'],
    validate: body => [string(body.Eq_name, 'Название'), string(body.Devs, 'Производитель'), string(body.Equipment_type, 'Тип', 100)]
  },
  employees: {
    table: 'employees', key: 'idemployees',
    fields: ['FIO', 'phone', 'cipher'],
    validate: body => [string(body.FIO, 'ФИО'), string(body.phone, 'Телефон', 50), string(body.cipher, 'Шифр отдела', 100)]
  },
  'test-types': {
    table: 'total_tests', key: 'idtotal_tests',
    fields: ['name', 'equip_type'],
    validate: body => [string(body.name, 'Название теста', 45), string(body.equip_type, 'Тип оборудования', 45)]
  }
};
const protocolSelect = `
SELECT p.idProtocole, p.idEquipment, p.idEmployee, p.test_date, p.protocol_status,
       e.Eq_name, e.Equipment_type, em.FIO,
       (SELECT COUNT(*) FROM test_list t WHERE t.idpprotocole = p.idProtocole) AS tests_count,
       (SELECT COUNT(*) FROM test_list t WHERE t.idpprotocole = p.idProtocole AND t.exit_code = 1) AS successful_tests
FROM protocole p JOIN equipment e ON e.idEquipment = p.idEquipment
JOIN employees em ON em.idemployees = p.idEmployee`;

async function query(db, sql, params = []) {
  const [rows] = await db.execute(sql, params);
  return rows;
}
async function one(db, sql, params, label = 'Запись') {
  const rows = await query(db, sql, params);
  if (!rows.length) throw new HttpError(404, label + ' не найдена');
  return rows[0];
}
function route(handler) {
  return async (req, res, next) => {
    try { await handler(req, res); } catch (error) { next(error); }
  };
}
async function syncEquipment(connection, equipmentId) {
  const latest = await query(connection, `
    SELECT test_date, protocol_status FROM protocole
    WHERE idEquipment = ? AND protocol_status IN (1, 2, 3) AND test_date IS NOT NULL
    ORDER BY test_date DESC, idProtocole DESC LIMIT 1`, [equipmentId]);
  await query(connection, 'UPDATE equipment SET last_test = ?, eq_state = ? WHERE idEquipment = ?',
    latest.length ? [latest[0].test_date.slice(0, 10), String(latest[0].protocol_status), equipmentId] : [null, null, equipmentId]);
}
async function getProtocol(db, protocolId) {
  const protocol = await one(db, protocolSelect + ' WHERE p.idProtocole = ?', [protocolId], 'Запись протокола');
  protocol.tests = await query(db, 'SELECT idtest_list, idpprotocole, exit_code, test_name, test_result, idTtotal_tests FROM test_list WHERE idpprotocole = ? ORDER BY idtest_list', [protocolId]);
  return protocol;
}
async function validateTests(connection, tests, equipmentType) {
  if (!Array.isArray(tests) || tests.length > 200) fail('Некорректный список тестов');
  const result = [];
  const used = new Set();
  for (const test of tests) {
    if (!test || typeof test !== 'object' || Array.isArray(test)) fail('Некорректная запись теста');
    const testId = id(test.idTtotal_tests, 'Код теста');
    if (used.has(testId)) fail('Один тест нельзя выбрать дважды в одном протоколе');
    used.add(testId);
    const catalog = await one(connection, 'SELECT name, equip_type FROM total_tests WHERE idtotal_tests = ?', [testId], 'Запись теста');
    if (!equipmentType || catalog.equip_type.toLowerCase() !== equipmentType.toLowerCase()) fail('Тест не относится к выбранному типу оборудования');
    result.push([exitCode(test.exit_code), catalog.name, string(test.test_result, 'Результат теста', 10000, false), testId]);
  }
  return result;
}
async function insertTests(connection, protocolId, tests) {
  for (const test of tests) {
    await query(connection, 'INSERT INTO test_list (idpprotocole, exit_code, test_name, test_result, idTtotal_tests) VALUES (?, ?, ?, ?, ?)', [protocolId, ...test]);
  }
}
async function protocolInput(connection, body) {
  const equipmentId = id(body.idEquipment, 'Оборудование');
  const employeeId = id(body.idEmployee, 'Сотрудник');
  const date = dateTime(body.test_date);
  const equipment = await one(connection, 'SELECT idEquipment, Equipment_type FROM equipment WHERE idEquipment = ? FOR UPDATE', [equipmentId], 'Запись оборудования');
  await one(connection, 'SELECT idemployees FROM employees WHERE idemployees = ?', [employeeId], 'Запись сотрудника');
  return { equipmentId, employeeId, date, tests: await validateTests(connection, body.tests || [], equipment.Equipment_type) };
}
function createApp(pool) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (['POST', 'PUT', 'DELETE'].includes(req.method) && req.get('origin') && req.get('origin') !== req.protocol + '://' + req.get('host')) {
      return next(new HttpError(403, 'Запрос с другого источника запрещён'));
    }
    next();
  });

  app.get('/api/health', route(async (req, res) => {
    await query(pool, 'SELECT 1');
    res.json({ connected: true });
  }));

  for (const [name, spec] of Object.entries(resources)) {
    const url = '/api/' + name;
    app.get(url, route(async (req, res) => {
      res.json(await query(pool, `SELECT * FROM ${spec.table} ORDER BY ${spec.key}`));
    }));
    app.get(url + '/:id', route(async (req, res) => {
      res.json(await one(pool, `SELECT * FROM ${spec.table} WHERE ${spec.key} = ?`, [id(req.params.id)]));
    }));
    app.post(url, route(async (req, res) => {
      const values = spec.validate(req.body || {});
      const result = await query(pool, `INSERT INTO ${spec.table} (${spec.fields.join(', ')}) VALUES (${values.map(() => '?').join(', ')})`, values);
      res.status(201).location(url + '/' + result.insertId).json({ id: result.insertId });
    }));
    app.put(url + '/:id', route(async (req, res) => {
      const rowId = id(req.params.id);
      const values = spec.validate(req.body || {});
      await transaction(pool, async connection => {
        const old = await one(connection, `SELECT * FROM ${spec.table} WHERE ${spec.key} = ? FOR UPDATE`, [rowId]);
        if (name === 'equipment' && old.Equipment_type !== values[2]) {
          const linked = await query(connection, 'SELECT 1 FROM protocole WHERE idEquipment = ? LIMIT 1', [rowId]);
          if (linked.length) throw new HttpError(409, 'Нельзя изменить тип оборудования, для которого уже есть протоколы');
        }
        if (name === 'test-types' && old.equip_type !== values[1]) {
          const linked = await query(connection, 'SELECT 1 FROM test_list WHERE idTtotal_tests = ? LIMIT 1', [rowId]);
          if (linked.length) throw new HttpError(409, 'Нельзя изменить тип теста, который уже входит в протокол');
        }
        await query(connection, `UPDATE ${spec.table} SET ${spec.fields.map(field => field + ' = ?').join(', ')} WHERE ${spec.key} = ?`, [...values, rowId]);
      });
      res.json({ id: rowId });
    }));
    app.delete(url + '/:id', route(async (req, res) => {
      const rowId = id(req.params.id);
      await transaction(pool, async connection => {
        await one(connection, `SELECT * FROM ${spec.table} WHERE ${spec.key} = ? FOR UPDATE`, [rowId]);
        const references = {
          equipment: ['protocole', 'idEquipment'],
          employees: ['protocole', 'idEmployee'],
          'test-types': ['test_list', 'idTtotal_tests']
        };
        const [referenceTable, referenceField] = references[name];
        const linked = await query(connection, `SELECT 1 FROM ${referenceTable} WHERE ${referenceField} = ? LIMIT 1`, [rowId]);
        if (linked.length) throw new HttpError(409, 'Запись используется в протоколах. Сначала измените или удалите связанные протоколы.');
        if (name === 'equipment') {
          const reports = await query(connection, 'SELECT 1 FROM equipment_test_reports WHERE equipment_id = ? LIMIT 1', [rowId]);
          if (reports.length) throw new HttpError(409, 'Оборудование входит в сохранённый отчёт курсовой. Удаление запрещено для сохранения истории.');
        }
        await query(connection, `DELETE FROM ${spec.table} WHERE ${spec.key} = ?`, [rowId]);
      });
      res.status(204).end();
    }));
  }

  app.get('/api/protocols', route(async (req, res) => {
    res.json(await query(pool, protocolSelect + ' ORDER BY p.test_date DESC, p.idProtocole DESC'));
  }));
  app.get('/api/protocols/:id', route(async (req, res) => {
    res.json(await getProtocol(pool, id(req.params.id)));
  }));
  app.post('/api/protocols', route(async (req, res) => {
    const protocolId = await transaction(pool, async connection => {
      const input = await protocolInput(connection, req.body || {});
      const result = await query(connection, 'INSERT INTO protocole (idEquipment, idEmployee, test_date, protocol_status) VALUES (?, ?, ?, NULL)', [input.equipmentId, input.employeeId, input.date]);
      await insertTests(connection, result.insertId, input.tests);
      return result.insertId;
    });
    res.status(201).location('/api/protocols/' + protocolId).json({ id: protocolId });
  }));
  app.put('/api/protocols/:id', route(async (req, res) => {
    const protocolId = id(req.params.id);
    await transaction(pool, async connection => {
      const previous = await one(connection, 'SELECT * FROM protocole WHERE idProtocole = ? FOR UPDATE', [protocolId], 'Запись протокола');
      const input = await protocolInput(connection, req.body || {});
      await query(connection, 'UPDATE protocole SET idEquipment = ?, idEmployee = ?, test_date = ?, protocol_status = NULL WHERE idProtocole = ?', [input.equipmentId, input.employeeId, input.date, protocolId]);
      await query(connection, 'DELETE FROM test_list WHERE idpprotocole = ?', [protocolId]);
      await insertTests(connection, protocolId, input.tests);
      if ([1, 2, 3].includes(Number(previous.protocol_status))) await syncEquipment(connection, previous.idEquipment);
    });
    res.json({ id: protocolId });
  }));
  app.post('/api/protocols/:id/finalize', route(async (req, res) => {
    const protocolId = id(req.params.id);
    const status = await transaction(pool, async connection => {
      const protocol = await one(connection, 'SELECT * FROM protocole WHERE idProtocole = ? FOR UPDATE', [protocolId], 'Запись протокола');
      await one(connection, 'SELECT idEquipment FROM equipment WHERE idEquipment = ? FOR UPDATE', [protocol.idEquipment], 'Запись оборудования');
      const tests = await query(connection, 'SELECT exit_code FROM test_list WHERE idpprotocole = ?', [protocolId]);
      if (!protocol.test_date) fail('Укажите дату тестирования перед расчётом статуса');
      const result = protocolStatus(tests);
      await query(connection, 'UPDATE protocole SET protocol_status = ? WHERE idProtocole = ?', [result, protocolId]);
      await syncEquipment(connection, protocol.idEquipment);
      return result;
    });
    res.json({ id: protocolId, protocol_status: status });
  }));
  app.delete('/api/protocols/:id', route(async (req, res) => {
    const protocolId = id(req.params.id);
    await transaction(pool, async connection => {
      const previous = await one(connection, 'SELECT idEquipment, protocol_status FROM protocole WHERE idProtocole = ? FOR UPDATE', [protocolId], 'Запись протокола');
      await one(connection, 'SELECT idEquipment FROM equipment WHERE idEquipment = ? FOR UPDATE', [previous.idEquipment], 'Запись оборудования');
      await query(connection, 'DELETE FROM test_list WHERE idpprotocole = ?', [protocolId]);
      await query(connection, 'DELETE FROM protocole WHERE idProtocole = ?', [protocolId]);
      if ([1, 2, 3].includes(Number(previous.protocol_status))) await syncEquipment(connection, previous.idEquipment);
    });
    res.status(204).end();
  }));

  app.get('/api/reports/monthly', route(async (req, res) => {
    const bounds = period(req.query.period);
    const equipment = await query(pool, `
      SELECT e.idEquipment, e.Eq_name, e.Equipment_type, COUNT(t.idtest_list) AS tests_count,
        COALESCE(SUM(t.exit_code = 1), 0) AS successful_tests,
        COALESCE(SUM(t.exit_code = 0), 0) AS failed_tests,
        MAX(p.test_date) AS last_test_date
      FROM equipment e JOIN protocole p ON p.idEquipment = e.idEquipment
      LEFT JOIN test_list t ON t.idpprotocole = p.idProtocole
      WHERE p.test_date >= ? AND p.test_date < ?
      GROUP BY e.idEquipment, e.Eq_name, e.Equipment_type
      ORDER BY tests_count DESC, e.Eq_name`, bounds);
    const protocols = await query(pool, protocolSelect + ' WHERE p.test_date >= ? AND p.test_date < ? ORDER BY p.test_date DESC', bounds);
    res.json({ period: req.query.period, equipment, protocols });
  }));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Такого маршрута нет' }));
  app.use(express.static(path.join(__dirname, '../public')));
  app.use((err, req, res, next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Некорректный JSON' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Слишком большой запрос' });
    if (err.code === 'ER_ROW_IS_REFERENCED_2' || err.code === 'ER_NO_REFERENCED_ROW_2') return res.status(409).json({ error: 'Запись связана с другими данными. Сначала удалите или измените связанные записи.' });
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Запись с такими данными уже существует' });
    if (['ECONNREFUSED', 'ER_ACCESS_DENIED_ERROR', 'ER_BAD_DB_ERROR', 'PROTOCOL_CONNECTION_LOST'].includes(err.code)) return res.status(503).json({ error: 'Нет подключения к MySQL. Проверьте сервер и настройки .env.' });
    console.error(err.code || err.name, err.message);
    res.status(500).json({ error: 'Ошибка сервера. Проверьте журнал Node.js и структуру базы данных.' });
  });

  return app;
}
module.exports = { createApp };
