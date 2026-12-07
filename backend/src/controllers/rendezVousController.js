const pool = require('../config/db');
const moteur = require('../services/slotEngine');
const modele = require('../models/rendezVousModel');
const mail = require('../services/mailService');

const { ErreurMetier } = moteur;
const DECALAGE_H = Number(process.env.DECALAGE_UTC_HEURES ?? 1);
const DELAI_H = Number(process.env.DELAI_MODIFICATION_H ?? 2);

/* ---------- Utilitaires ---------- */
const normaliserTel = (p) => String(p).replace(/[\s.\-()]/g, '');
const lireServices = (v) =>
  [...new Set(String(v || '').split(',').map(Number).filter(Number.isInteger))];
const heureLocale = () => new Date(Date.now() + DECALAGE_H * 3600 * 1000);

async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const resultat = await fn(client);
    await client.query('COMMIT');
    return resultat;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// les réservations d'un même jour passent l'une après l'autre
async function verrouillerDates(client, dates) {
  for (const d of [...new Set(dates)].sort()) {
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`rdv:${d}`]);
  }
}

function chargerAutorise(rdv, user) {
  if (!rdv || (rdv.utilisateurId !== user.id && user.role !== 'admin')) {
    throw new ErreurMetier('Rendez-vous introuvable.', 404);
  }
}

function verifierModifiable(rdv, user) {
  if (rdv.statut !== 'confirme') {
    throw new ErreurMetier(
      `Ce rendez-vous est déjà ${rdv.statut === 'annule' ? 'annulé' : 'terminé'}.`,
      409
    );
  }
  if (user.role === 'admin') return;
  const minutes = (Date.parse(`${rdv.date}T${rdv.heure}:00Z`) - heureLocale().getTime()) / 60000;
  if (minutes < DELAI_H * 60) {
    throw new ErreurMetier(
      `Modification ou annulation impossible moins de ${DELAI_H} h avant le rendez-vous. Contactez directement l'institut.`,
      403
    );
  }
}

// deux demandes simultanées malgré le verrou (la contrainte SQL a refusé)
async function refusConcurrent(res, next, demande) {
  try {
    const analyse = await moteur.analyserDemande(demande);
    res.status(409).json(
      analyse.ok
        ? {
            ok: false,
            code: 'CHEVAUCHEMENT',
            message: "Ce créneau vient d'être pris par un autre client. Veuillez en choisir un autre.",
          }
        : analyse
    );
  } catch (e) {
    next(e);
  }
}

/* ---------- Consultation des disponibilités (étape précédente) ---------- */
const lireIgnorer = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

exports.creneaux = async (req, res, next) => {
  try {
    res.json(
      await moteur.disponibilitesDuJour(
        req.query.date,
        lireServices(req.query.services),
        lireIgnorer(req.query.ignorer)
      )
    );
  } catch (err) {
    next(err);
  }
};

exports.datesDisponibles = async (req, res, next) => {
  try {
    res.json(await moteur.datesDisponibles(req.query.depuis, lireServices(req.query.services)));
  } catch (err) {
    next(err);
  }
};

exports.calendrier = async (req, res, next) => {
  try {
    const jours = Math.min(Math.max(parseInt(req.query.jours, 10) || 14, 1), 31);
    res.json(
      await moteur.calendrier(
        req.query.depuis,
        jours,
        lireServices(req.query.services),
        lireIgnorer(req.query.ignorer)
      )
    );
  } catch (err) {
    next(err);
  }
};

exports.verifier = async (req, res, next) => {
  try {
    const { date, heure, services } = req.body;
    const serviceIds = Array.isArray(services) ? [...new Set(services.map(Number))] : [];
    const resultat = await moteur.analyserDemande({
      date,
      heure,
      serviceIds,
      ignorerRdvId: lireIgnorer(req.body.ignorerRdvId),
    });
    res.status(resultat.ok ? 200 : 409).json(resultat);
  } catch (err) {
    next(err);
  }
};

/* ---------- Créer ---------- */
exports.creer = async (req, res, next) => {
  const { date, heure, nomClient } = req.body;
  const telephone = normaliserTel(req.body.telephone);
  const serviceIds = [...new Set(req.body.services)];

  try {
    const resultat = await transaction(async (client) => {
      await verrouillerDates(client, [date]);

      const analyse = await moteur.analyserDemande({ date, heure, serviceIds }, client);
      if (!analyse.ok) return { refus: analyse };

      const { rows } = await client.query(
        `INSERT INTO rendez_vous
           (utilisateur_id, date_rdv, debut, fin, nom_client, telephone_contact)
         VALUES ($1, $2::date, ($2::date + $3::time),
                 ($2::date + $3::time) + ($4::int * interval '1 minute'), $5, $6)
         RETURNING id`,
        [req.user.id, date, heure, analyse.finMin - analyse.debutMin, nomClient.trim(), telephone]
      );
            await client.query(
              `INSERT INTO rendez_vous_services (rendez_vous_id, service_id, prix)
               SELECT $1::int, s.id, s.prix FROM services s WHERE s.id = ANY($2::int[])`,
              [rows[0].id, serviceIds]
            );
      return { id: rows[0].id };
    });

    if (resultat.refus) return res.status(409).json(resultat.refus);

    const rdv = await modele.trouverParId(resultat.id);
    const notif = await mail.notifierAdmin('nouveau', rdv);
    res.status(201).json({ rendezVous: rdv, notificationAdmin: notif.envoye });
  } catch (err) {
    if (err.code === '23P01') return refusConcurrent(res, next, { date, heure, serviceIds });
    next(err);
  }
};

/* ---------- Consulter ---------- */
exports.mes = async (req, res, next) => {
  try {
    const type = ['a-venir', 'historique'].includes(req.query.type) ? req.query.type : null;
    const maintenant = heureLocale().toISOString().slice(0, 19).replace('T', ' ');
    res.json({ rendezVous: await modele.listerMes(req.user.id, type, maintenant) });
  } catch (err) {
    next(err);
  }
};

exports.detail = async (req, res, next) => {
  try {
    const rdv = await modele.trouverParId(Number(req.params.id));
    chargerAutorise(rdv, req.user);
    res.json({ rendezVous: rdv });
  } catch (err) {
    next(err);
  }
};

exports.adminListe = async (req, res, next) => {
  try {
    const date = req.query.date || heureLocale().toISOString().slice(0, 10);
    const liste = await modele.listerParDate(date);
    res.json({
      date,
      total: liste.filter((r) => r.statut !== 'annule').length,
      rendezVous: liste,
    });
  } catch (err) {
    next(err);
  }
};

/* ---------- Modifier ---------- */
exports.modifier = async (req, res, next) => {
  const id = Number(req.params.id);
  const { date, heure, nomClient } = req.body;
  const telephone = normaliserTel(req.body.telephone);
  const serviceIds = [...new Set(req.body.services)];

  try {
    const ancien = await modele.trouverParId(id);
    chargerAutorise(ancien, req.user);

    const resultat = await transaction(async (client) => {
      await verrouillerDates(client, [ancien.date, date]);
      await client.query('SELECT 1 FROM rendez_vous WHERE id = $1 FOR UPDATE', [id]);

      const actuel = await modele.trouverParId(id, client);
      verifierModifiable(actuel, req.user);

      const analyse = await moteur.analyserDemande(
        { date, heure, serviceIds, ignorerRdvId: id },
        client
      );
      if (!analyse.ok) return { refus: analyse };

      await client.query(
        `UPDATE rendez_vous
            SET date_rdv = $2::date,
                debut = ($2::date + $3::time),
                fin = ($2::date + $3::time) + ($4::int * interval '1 minute'),
                nom_client = $5,
                telephone_contact = $6
          WHERE id = $1`,
        [id, date, heure, analyse.finMin - analyse.debutMin, nomClient.trim(), telephone]
      );
      await client.query('DELETE FROM rendez_vous_services WHERE rendez_vous_id = $1', [id]);
      await client.query(
              `INSERT INTO rendez_vous_services (rendez_vous_id, service_id, prix)
               SELECT $1::int, s.id, s.prix FROM services s WHERE s.id = ANY($2::int[])`,
              [id, serviceIds]
      );
      return { ok: true };
    });

    if (resultat.refus) return res.status(409).json(resultat.refus);

    const rdv = await modele.trouverParId(id);
    const notif = await mail.notifierAdmin('modifie', rdv, {
      date: ancien.date,
      heure: ancien.heure,
    });
    res.json({ rendezVous: rdv, notificationAdmin: notif.envoye });
  } catch (err) {
    if (err.code === '23P01') {
      return refusConcurrent(res, next, { date, heure, serviceIds, ignorerRdvId: id });
    }
    next(err);
  }
};

/* ---------- Annuler ---------- */
exports.annuler = async (req, res, next) => {
  const id = Number(req.params.id);
  try {
    const rdv = await modele.trouverParId(id);
    chargerAutorise(rdv, req.user);
    verifierModifiable(rdv, req.user);

    const { rowCount } = await pool.query(
      "UPDATE rendez_vous SET statut = 'annule' WHERE id = $1 AND statut = 'confirme'",
      [id]
    );
    if (!rowCount) throw new ErreurMetier('Ce rendez-vous ne peut plus être annulé.', 409);

    const maj = await modele.trouverParId(id);
    const notif = await mail.notifierAdmin('annule', maj);
    res.json({ rendezVous: maj, notificationAdmin: notif.envoye });
  } catch (err) {
    next(err);
  }
};