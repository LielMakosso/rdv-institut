const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');

const normalizePhone = (p) => String(p).replace(/[\s.\-()]/g, '');

const signToken = (user) =>
  jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });

const publicUser = (u) => ({
  id: u.id,
  fullName: u.nom_complet,
  phone: u.telephone,
  role: u.role,
  photoUrl: u.photo_url,
});

exports.register = async (req, res, next) => {
  try {
    const { fullName, phone, password } = req.body;
    const hash = await bcrypt.hash(password, 10);
    const { rows } = await pool.query(
      `INSERT INTO utilisateurs (nom_complet, telephone, mot_de_passe_hash)
       VALUES ($1, $2, $3) RETURNING *`,
      [fullName.trim(), normalizePhone(phone), hash]
    );
    res.status(201).json({ token: signToken(rows[0]), user: publicUser(rows[0]) });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ message: 'Ce numéro est déjà utilisé.' });
    }
    next(err);
  }
};

exports.login = async (req, res, next) => {
  try {
    const { phone, password } = req.body;
    const { rows } = await pool.query(
      'SELECT * FROM utilisateurs WHERE telephone = $1',
      [normalizePhone(phone)]
    );
    const user = rows[0];
    const ok = user && (await bcrypt.compare(password, user.mot_de_passe_hash));
    if (!ok) {
      return res.status(401).json({ message: 'Numéro ou mot de passe incorrect.' });
    }
    res.json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    next(err);
  }
};

exports.me = async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM utilisateurs WHERE id = $1',
      [req.user.id]
    );
    if (!rows[0]) return res.status(404).json({ message: 'Utilisateur introuvable.' });
    res.json({ user: publicUser(rows[0]) });
  } catch (err) {
    next(err);
  }
};