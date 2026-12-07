const pool = require('../config/db');
const { ErreurMetier } = require('../services/slotEngine');
const rdvModele = require('../models/rendezVousModel');

const DECALAGE_H = Number(process.env.DECALAGE_UTC_HEURES ?? 1);
const aujourdhui = () =>
  new Date(Date.now() + DECALAGE_H * 3600 * 1000).toISOString().slice(0, 10);
const hhmm = (t) => String(t).slice(0, 5);
const toMin = (t) => {
  const [h, m] = String(t).split(':');
  return Number(h) * 60 + Number(m);
};

/* ================= Paramètres ================= */
const formaterParametres = (p) => ({
  heureOuverture: hhmm(p.heure_ouverture),
  heureFermeture: hhmm(p.heure_fermeture),
  pasCreneauMin: p.pas_creneau_min,
  margeMin: p.marge_min,
  quotaDefaut: p.quota_defaut,
  joursOuvres: p.jours_ouvres,
  emailAdmin: p.email_admin,
});

// Nombre max de rendez-vous qui tiennent dans la journée avec le service le plus court
async function capaciteEstimee(p) {
  const { rows } = await pool.query('SELECT MIN(duree_min) AS court FROM services WHERE actif');
  const court = rows[0].court;
  if (!court) return null;
  const amplitude = toMin(hhmm(p.heure_fermeture)) - toMin(hhmm(p.heure_ouverture));
  return Math.max(0, Math.floor((amplitude + p.marge_min) / (court + p.marge_min)));
}

async function reponseParametres(p) {
  const capacite = await capaciteEstimee(p);
  const reponse = { parametres: formaterParametres(p), capaciteEstimee: capacite };
  if (capacite !== null && p.quota_defaut > capacite) {
    reponse.avertissement =
      `Le quota (${p.quota_defaut}) dépasse ce que les horaires permettent : environ ${capacite} ` +
      'rendez-vous par jour avec le service le plus court. Le quota ne pourra jamais être atteint.';
  }
  return reponse;
}

async function lireParametres() {
  const { rows } = await pool.query('SELECT * FROM parametres WHERE id = 1');
  if (!rows[0]) {
    throw new ErreurMetier("Les paramètres de l'institut ne sont pas définis dans la base de données.", 500);
  }
  return rows[0];
}

exports.voirParametres = async (req, res, next) => {
  try {
    res.json(await reponseParametres(await lireParametres()));
  } catch (err) {
    next(err);
  }
};

exports.modifierParametres = async (req, res, next) => {
  try {
    const { heureOuverture, heureFermeture, pasCreneauMin, margeMin, quotaDefaut } = req.body;
    if (toMin(heureOuverture) >= toMin(heureFermeture)) {
      throw new ErreurMetier("L'heure d'ouverture doit être avant l'heure de fermeture.");
    }
    const jours = [...new Set(req.body.joursOuvres)].sort();
    const email = req.body.emailAdmin ? String(req.body.emailAdmin).trim() : null;

    const { rows } = await pool.query(
      `UPDATE parametres
          SET heure_ouverture = $1::time, heure_fermeture = $2::time,
              pas_creneau_min = $3, marge_min = $4, quota_defaut = $5,
              jours_ouvres = $6::int[], email_admin = $7
        WHERE id = 1
        RETURNING *`,
      [heureOuverture, heureFermeture, pasCreneauMin, margeMin, quotaDefaut, jours, email]
    );
    res.json(await reponseParametres(rows[0]));
  } catch (err) {
    next(err);
  }
};

/* ================= Jours fermés / quotas spécifiques ================= */
exports.listerJours = async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT j.date_jour::text AS date, j.quota, j.ferme,
              (SELECT COUNT(*)::int FROM rendez_vous r
                WHERE r.date_rdv = j.date_jour AND r.statut <> 'annule') AS "rendezVousPris"
         FROM jours_exceptions j
        WHERE j.date_jour >= $1::date
          AND j.date_jour <= COALESCE($2::date, $1::date + 90)
        ORDER BY j.date_jour`,
      [req.query.depuis || aujourdhui(), req.query.jusqua || null]
    );
    res.json({ jours: rows });
  } catch (err) {
    next(err);
  }
};

exports.definirJour = async (req, res, next) => {
  try {
    const date = req.params.date;
    const ferme = req.body.ferme === true;
    const quota = req.body.quota ?? null;
    const forcer = req.body.forcer === true;

    // Ni fermé ni quota : on revient au réglage habituel
    if (!ferme && quota === null) {
      await pool.query('DELETE FROM jours_exceptions WHERE date_jour = $1::date', [date]);
      return res.json({ jour: null, message: 'Retour aux réglages habituels pour cette date.' });
    }

    const { rows: c } = await pool.query(
      "SELECT COUNT(*)::int AS n FROM rendez_vous WHERE date_rdv = $1::date AND statut <> 'annule'",
      [date]
    );
    const n = c[0].n;
    if (n > 0 && !forcer && (ferme || quota < n)) {
      return res.status(409).json({
        code: 'RDV_EXISTANTS',
        nombre: n,
        message:
          `${n} rendez-vous existent déjà à cette date. Ils ne seront pas annulés automatiquement : ` +
          'prévenez les clients ou annulez-les, puis confirmez la modification.',
      });
    }

    const { rows } = await pool.query(
      `INSERT INTO jours_exceptions (date_jour, quota, ferme)
       VALUES ($1::date, $2, $3)
       ON CONFLICT (date_jour) DO UPDATE SET quota = EXCLUDED.quota, ferme = EXCLUDED.ferme
       RETURNING date_jour::text AS date, quota, ferme`,
      [date, quota, ferme]
    );
    res.json({ jour: { ...rows[0], rendezVousPris: n } });
  } catch (err) {
    next(err);
  }
};

exports.supprimerJour = async (req, res, next) => {
  try {
    const { rowCount } = await pool.query(
      'DELETE FROM jours_exceptions WHERE date_jour = $1::date',
      [req.params.date]
    );
    if (!rowCount) throw new ErreurMetier('Aucun réglage spécial pour cette date.', 404);
    res.json({ message: 'Retour aux réglages habituels pour cette date.' });
  } catch (err) {
    next(err);
  }
};

/* ================= Plages bloquées ================= */
const PLAGE_SQL = `id, date_jour::text AS date,
                   to_char(heure_debut, 'HH24:MI') AS "heureDebut",
                   to_char(heure_fin, 'HH24:MI') AS "heureFin"`;

exports.listerPlages = async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT ${PLAGE_SQL}
         FROM plages_bloquees
        WHERE date_jour >= $1::date
          AND date_jour <= COALESCE($2::date, $1::date + 90)
        ORDER BY date_jour, heure_debut`,
      [req.query.depuis || aujourdhui(), req.query.jusqua || null]
    );
    res.json({ plages: rows });
  } catch (err) {
    next(err);
  }
};

exports.creerPlage = async (req, res, next) => {
  try {
    const { date, heureDebut, heureFin } = req.body;
    const forcer = req.body.forcer === true;
    if (toMin(heureDebut) >= toMin(heureFin)) {
      throw new ErreurMetier("L'heure de fin doit être après l'heure de début.");
    }

    const { rows: c } = await pool.query(
      `SELECT COUNT(*)::int AS n
         FROM rendez_vous
        WHERE date_rdv = $1::date AND statut <> 'annule'
          AND tsrange(debut, fin) && tsrange($1::date + $2::time, $1::date + $3::time)`,
      [date, heureDebut, heureFin]
    );
    if (c[0].n > 0 && !forcer) {
      return res.status(409).json({
        code: 'RDV_EXISTANTS',
        nombre: c[0].n,
        message:
          `${c[0].n} rendez-vous chevauchent cette plage. Ils ne seront pas annulés automatiquement : ` +
          'prévenez les clients, puis confirmez.',
      });
    }

    const { rows } = await pool.query(
      `INSERT INTO plages_bloquees (date_jour, heure_debut, heure_fin)
       VALUES ($1::date, $2::time, $3::time)
       RETURNING ${PLAGE_SQL}`,
      [date, heureDebut, heureFin]
    );
    res.status(201).json({ plage: rows[0] });
  } catch (err) {
    next(err);
  }
};

exports.supprimerPlage = async (req, res, next) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM plages_bloquees WHERE id = $1', [
      Number(req.params.id),
    ]);
    if (!rowCount) throw new ErreurMetier('Plage introuvable.', 404);
    res.json({ message: 'Plage supprimée.' });
  } catch (err) {
    next(err);
  }
};

/* ================= Services ================= */
const SERVICE_SQL = 'id, nom, duree_min AS "dureeMin", prix, actif';

async function nomDejaPris(nom, ignorerId = null) {
  const { rows } = await pool.query(
    'SELECT 1 FROM services WHERE lower(nom) = lower($1) AND id IS DISTINCT FROM $2::int',
    [nom, ignorerId]
  );
  return rows.length > 0;
}

exports.listerServices = async (req, res, next) => {
  try {
    const { rows } = await pool.query(`SELECT ${SERVICE_SQL} FROM services ORDER BY id`);
    res.json({ services: rows });
  } catch (err) {
    next(err);
  }
};

exports.creerService = async (req, res, next) => {
  try {
    const nom = req.body.nom.trim();
    if (await nomDejaPris(nom)) throw new ErreurMetier('Un service porte déjà ce nom.', 409);
    const { rows } = await pool.query(
      `INSERT INTO services (nom, duree_min, prix) VALUES ($1, $2, $3) RETURNING ${SERVICE_SQL}`,
      [nom, req.body.dureeMin, req.body.prix]
    );
    res.status(201).json({ service: rows[0] });
  } catch (err) {
    next(err);
  }
};

exports.modifierService = async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const nom = req.body.nom.trim();
    const actif = req.body.actif === true;
    const prix = req.body.prix ?? null; // absent : on garde le prix actuel

    if (await nomDejaPris(nom, id)) throw new ErreurMetier('Un service porte déjà ce nom.', 409);

    if (!actif) {
      const { rows } = await pool.query(
        'SELECT COUNT(*)::int AS n FROM services WHERE actif AND id <> $1',
        [id]
      );
      if (rows[0].n === 0) {
        throw new ErreurMetier('Au moins un service doit rester actif.', 409);
      }
    }

    const { rows } = await pool.query(
      `UPDATE services
          SET nom = $2, duree_min = $3, actif = $4, prix = COALESCE($5::int, prix)
        WHERE id = $1 RETURNING ${SERVICE_SQL}`,
      [id, nom, req.body.dureeMin, actif, prix]
    );
    if (!rows[0]) throw new ErreurMetier('Service introuvable.', 404);
    res.json({ service: rows[0] });
  } catch (err) {
    next(err);
  }
};

/* ================= Rendez-vous : marquer comme terminé ================= */
exports.terminerRendezVous = async (req, res, next) => {
  try {
    const { rowCount } = await pool.query(
      "UPDATE rendez_vous SET statut = 'termine' WHERE id = $1 AND statut = 'confirme'",
      [Number(req.params.id)]
    );
    if (!rowCount) {
      throw new ErreurMetier('Rendez-vous introuvable, déjà annulé ou déjà terminé.', 404);
    }
    res.json({ message: 'Rendez-vous marqué comme terminé.' });
  } catch (err) {
    next(err);
  }
};

/* ================= Agenda du jour ================= */
exports.agenda = async (req, res, next) => {
  try {
    const date = req.query.date || aujourdhui();
    const p = await lireParametres();

    const { rows: exc } = await pool.query(
      'SELECT quota, ferme FROM jours_exceptions WHERE date_jour = $1::date',
      [date]
    );
    const jourIso = (() => {
      const j = new Date(`${date}T00:00:00Z`).getUTCDay();
      return j === 0 ? 7 : j;
    })();
    const ferme = !p.jours_ouvres.includes(jourIso) || !!exc[0]?.ferme;
    const quota = exc[0]?.quota ?? p.quota_defaut;

    const { rows: plages } = await pool.query(
      `SELECT ${PLAGE_SQL} FROM plages_bloquees WHERE date_jour = $1::date ORDER BY heure_debut`,
      [date]
    );
    const rendezVous = await rdvModele.listerParDate(date);

    res.json({
      date,
      ouvert: !ferme,
      quota,
      total: rendezVous.filter((r) => r.statut !== 'annule').length,
      plages,
      rendezVous,
    });
  } catch (err) {
    next(err);
  }
};