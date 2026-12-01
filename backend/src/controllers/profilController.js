const bcrypt = require('bcrypt');
const fs = require('fs');
const path = require('path');
const pool = require('../config/db');
const { ErreurMetier } = require('../services/slotEngine');
const { DOSSIER_PHOTOS } = require('../middleware/upload');

const normalizePhone = (p) => String(p).replace(/[\s.\-()]/g, '');

const publicUser = (u) => ({
  id: u.id,
  fullName: u.nom_complet,
  phone: u.telephone,
  role: u.role,
  photoUrl: u.photo_url,
});

const supprimerFichier = (urlOuChemin) =>
  urlOuChemin
    ? fs.promises.unlink(path.join(DOSSIER_PHOTOS, path.basename(urlOuChemin))).catch(() => {})
    : Promise.resolve();

// Type réel d'après les premiers octets du fichier
function typeReel(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

exports.voir = async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT * FROM utilisateurs WHERE id = $1', [req.user.id]);
    if (!rows[0]) throw new ErreurMetier('Utilisateur introuvable.', 404);
    res.json({ user: publicUser(rows[0]) });
  } catch (err) {
    next(err);
  }
};

exports.modifier = async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      'UPDATE utilisateurs SET nom_complet = $2, telephone = $3 WHERE id = $1 RETURNING *',
      [req.user.id, req.body.fullName.trim(), normalizePhone(req.body.phone)]
    );
    res.json({ user: publicUser(rows[0]) });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ message: 'Ce numéro est déjà utilisé.' });
    }
    next(err);
  }
};

exports.changerMotDePasse = async (req, res, next) => {
  try {
    const { ancienMotDePasse, nouveauMotDePasse } = req.body;
    const { rows } = await pool.query('SELECT * FROM utilisateurs WHERE id = $1', [req.user.id]);
    const user = rows[0];
    if (!user || !(await bcrypt.compare(ancienMotDePasse, user.mot_de_passe_hash))) {
      throw new ErreurMetier('Ancien mot de passe incorrect.', 401);
    }
    if (ancienMotDePasse === nouveauMotDePasse) {
      throw new ErreurMetier("Le nouveau mot de passe doit être différent de l'ancien.");
    }
    const hash = await bcrypt.hash(nouveauMotDePasse, 10);
    await pool.query('UPDATE utilisateurs SET mot_de_passe_hash = $2 WHERE id = $1', [
      req.user.id,
      hash,
    ]);
    res.json({ message: 'Mot de passe modifié.' });
  } catch (err) {
    next(err);
  }
};

exports.changerPhoto = async (req, res, next) => {
  const fichier = req.file;
  try {
    if (!fichier) throw new ErreurMetier('Aucune image reçue (champ « photo » attendu).');

    const fh = await fs.promises.open(fichier.path, 'r');
    let debut;
    try {
      ({ buffer: debut } = await fh.read(Buffer.alloc(12), 0, 12, 0));
    } finally {
      await fh.close();
    }
    if (typeReel(debut) !== fichier.mimetype) {
      throw new ErreurMetier("Le fichier n'est pas une image valide (JPEG, PNG ou WebP).");
    }

    const { rows: avant } = await pool.query('SELECT photo_url FROM utilisateurs WHERE id = $1', [
      req.user.id,
    ]);
    const { rows } = await pool.query(
      'UPDATE utilisateurs SET photo_url = $2 WHERE id = $1 RETURNING *',
      [req.user.id, `/uploads/photos/${fichier.filename}`]
    );
    await supprimerFichier(avant[0]?.photo_url);
    res.json({ user: publicUser(rows[0]) });
  } catch (err) {
    if (fichier) await supprimerFichier(fichier.path);
    next(err);
  }
};

exports.supprimerPhoto = async (req, res, next) => {
  try {
    const { rows: avant } = await pool.query('SELECT photo_url FROM utilisateurs WHERE id = $1', [
      req.user.id,
    ]);
    const { rows } = await pool.query(
      'UPDATE utilisateurs SET photo_url = NULL WHERE id = $1 RETURNING *',
      [req.user.id]
    );
    await supprimerFichier(avant[0]?.photo_url);
    res.json({ user: publicUser(rows[0]) });
  } catch (err) {
    next(err);
  }
};