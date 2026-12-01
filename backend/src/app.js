const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const pool = require('./config/db');
const errorHandler = require('./middleware/errorHandler');
const path = require('path');

const app = express();

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads'), { index: false, maxAge: '7d' }));

app.use('/api/rendez-vous', require('./routes/rendezVous'));

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', db: 'ok' });
  } catch (err) {
    res.status(500).json({ status: 'error', db: 'down' });
  }
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/profil', require('./routes/profil'));
app.use('/api/services', require('./routes/services'));
app.use('/api/admin', require('./routes/admin'));

app.use(errorHandler);

module.exports = app;