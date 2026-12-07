const router = require('express').Router();
const auth = require('../middleware/auth');
const pool = require('../config/db');

router.get('/', auth, async (req, res, next) => {
  try {
        const { rows } = await pool.query(
          'SELECT id, nom, duree_min AS "dureeMin", prix FROM services WHERE actif ORDER BY id'
        );
    res.json({ services: rows });
  } catch (err) {
    next(err);
  }
});

module.exports = router;