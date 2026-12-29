try { process.loadEnvFile(); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const { createPool } = require('./db');
const { createApp } = require('./app');
const pool = createPool();
const port = Number(process.env.PORT || 3000);

createApp(pool).listen(port, '127.0.0.1', () => {
  console.log('ТРВП-010: http://localhost:' + port);
  pool.query('SELECT DATABASE() AS db').then(([rows]) => console.log('MySQL: ' + rows[0].db))
    .catch(error => console.error('MySQL: ' + error.code + '. Проверьте .env и запущен ли MySQL Server.'));
});
