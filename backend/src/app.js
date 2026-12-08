const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const pool = require('./config/db');
const errorHandler = require('./middleware/errorHandler');

const app = express();

app.set('trust proxy', 1);

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(',') : false }));
app.use(express.json());

app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads'), { index: false, maxAge: '7d' }));

const limiteGlobale = rateLimit({ windowMs: 15 * 60 * 1000, limit: 3000, standardHeaders: true, legacyHeaders: false });
const messageTrop = { message: 'Trop de tentatives. Réessayez dans quelques minutes.' };
const limiteConnexion = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 30, skipSuccessfulRequests: true,
  standardHeaders: true, legacyHeaders: false, message: messageTrop,
});
const limiteInscription = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 30,
  standardHeaders: true, legacyHeaders: false, message: messageTrop,
});

app.use('/api', limiteGlobale);
app.use('/api/auth/login', limiteConnexion);
app.use('/api/auth/register', limiteInscription);

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', db: 'ok' });
  } catch (err) {
    res.status(500).json({ status: 'error', db: 'down' });
  }
});

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'OK', message: 'API Carla Beauty opérationnelle' });
});
app.use('/api/auth', require('./routes/auth'));
app.use('/api/profil', require('./routes/profil'));
app.use('/api/services', require('./routes/services'));
app.use('/api/rendez-vous', require('./routes/rendezVous'));
app.use('/api/admin', require('./routes/admin'));

app.use(errorHandler);

module.exports = app;