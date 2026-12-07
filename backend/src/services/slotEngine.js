const pool = require('../config/db');

class ErreurMetier extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const DECALAGE_H = Number(process.env.DECALAGE_UTC_HEURES ?? 1);
const PREAVIS_MIN = 30;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HEURE_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/* ---------- Utilitaires (tout en minutes depuis minuit) ---------- */
const toMin = (t) => {
  const [h, m] = String(t).split(':');
  return Number(h) * 60 + Number(m);
};
const toHHMM = (min) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const heureFr = (hhmm) => hhmm.replace(':', 'h');

function maintenant() {
  const d = new Date(Date.now() + DECALAGE_H * 3600 * 1000);
  return {
    date: d.toISOString().slice(0, 10),
    minutes: d.getUTCHours() * 60 + d.getUTCMinutes(),
  };
}

const jourSemaineISO = (dateStr) => {
  const j = new Date(`${dateStr}T00:00:00Z`).getUTCDay();
  return j === 0 ? 7 : j;
};

const ajouterJours = (dateStr, n) => {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

function dateValide(s) {
  if (!DATE_RE.test(s || '')) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function validerDate(dateStr) {
  if (!dateValide(dateStr)) {
    throw new ErreurMetier('Date invalide (format attendu : AAAA-MM-JJ).');
  }
  if (dateStr < maintenant().date) {
    throw new ErreurMetier('Impossible de choisir une date passée.');
  }
}

/* ---------- Chargement des données ---------- */
async function chargerParametres(client = pool) {
  const { rows } = await client.query('SELECT * FROM parametres WHERE id = 1');
  const p = rows[0];

  if (!p) {
    throw new ErreurMetier("Configuration manquante : les paramètres de l'institut ne sont pas définis dans la base de données.", 500);
  }

  return {
    ouverture: toMin(p.heure_ouverture),
    fermeture: toMin(p.heure_fermeture),
    pas: p.pas_creneau_min,
    marge: p.marge_min,
    quotaDefaut: p.quota_defaut,
    joursOuvres: p.jours_ouvres || [1,2,3,4,5,6],
  };
}

async function calculerDuree(serviceIds, client = pool) {
  const ids = [...new Set(serviceIds)];
  if (!ids.length) return null;
  const { rows } = await client.query(
    'SELECT id, nom, duree_min FROM services WHERE id = ANY($1::int[]) AND actif',
    [ids]
  );
  if (rows.length !== ids.length) return null;
  return { duree: rows.reduce((s, r) => s + r.duree_min, 0), services: rows };
}

async function etatJour(dateStr, params, ignorerRdvId = null, client = pool) {
  const exc = (
    await client.query('SELECT quota, ferme FROM jours_exceptions WHERE date_jour = $1', [dateStr])
  ).rows[0];

  const ouvert =
    params.joursOuvres.includes(jourSemaineISO(dateStr)) && !(exc && exc.ferme);
  const quota = exc && exc.quota != null ? exc.quota : params.quotaDefaut;

  const rdv = (
    await client.query(
      `SELECT id,
              (EXTRACT(EPOCH FROM (debut - date_rdv::timestamp)) / 60)::int AS debut_min,
              (EXTRACT(EPOCH FROM (fin   - date_rdv::timestamp)) / 60)::int AS fin_min
         FROM rendez_vous
        WHERE date_rdv = $1 AND statut <> 'annule' AND id IS DISTINCT FROM $2::int`,
      [dateStr, ignorerRdvId]
    )
  ).rows;

  const blocs = (
    await client.query(
      'SELECT heure_debut, heure_fin FROM plages_bloquees WHERE date_jour = $1',
      [dateStr]
    )
  ).rows.map((b) => ({ debut_min: toMin(b.heure_debut), fin_min: toMin(b.heure_fin) }));

  return { ouvert, quota, rdv, blocs };
}

/* ---------- Règles de créneaux ---------- */
function verifierCreneau(debutMin, duree, params, etat, dateStr) {
  const finMin = debutMin + duree + params.marge;

  if (debutMin < params.ouverture || debutMin + duree > params.fermeture) {
    return { ok: false, raison: 'HORS_HORAIRES' };
  }
  const now = maintenant();
  if (dateStr === now.date && debutMin < now.minutes + PREAVIS_MIN) {
    return { ok: false, raison: 'PASSE' };
  }
  if (etat.blocs.some((b) => debutMin < b.fin_min && debutMin + duree > b.debut_min)) {
    return { ok: false, raison: 'PLAGE_BLOQUEE' };
  }
  if (etat.rdv.some((r) => debutMin < r.fin_min && finMin > r.debut_min)) {
    return { ok: false, raison: 'CHEVAUCHEMENT' };
  }
  return { ok: true, finMin };
}

function creneauxLibres(duree, params, etat, dateStr) {
  const libres = [];
  for (let t = params.ouverture; t + duree <= params.fermeture; t += params.pas) {
    if (verifierCreneau(t, duree, params, etat, dateStr).ok) libres.push(t);
  }
  return libres;
}

// Les 3 créneaux libres les plus proches de l'heure demandée, triés par heure
function alternativesHeure(debutMin, duree, params, etat, dateStr, max = 3) {
  return creneauxLibres(duree, params, etat, dateStr)
    .sort((a, b) => Math.abs(a - debutMin) - Math.abs(b - debutMin))
    .slice(0, max)
    .sort((a, b) => a - b)
    .map(toHHMM);
}

async function prochainesDates(
  depuis,
  duree,
  params,
  { decalage = 1, max = 3, horizon = 30, ignorerRdvId = null } = {},
  client = pool
) {
  const resultat = [];
  for (let i = decalage; i <= horizon && resultat.length < max; i++) {
    const d = ajouterJours(depuis, i);
    const etat = await etatJour(d, params, ignorerRdvId, client);
    if (!etat.ouvert || etat.rdv.length >= etat.quota) continue;
    const libres = creneauxLibres(duree, params, etat, d);
    if (libres.length) {
      resultat.push({
        date: d,
        nombreCreneaux: libres.length,
        premierCreneau: toHHMM(libres[0]),
      });
    }
  }
  return resultat;
}

/* ---------- Messages ---------- */
function messageRefus(code, params, heures) {
  const liste = heures.map(heureFr).join(', ');
  switch (code) {
    case 'JOUR_FERME':
      return "L'institut ne prend pas de rendez-vous ce jour-là. Choisissez une autre date.";
    case 'DATE_COMPLETE':
      return 'Le quota de rendez-vous est atteint pour cette date. Choisissez une autre date, ou l\'une de nos propositions.';
    case 'HORS_HORAIRES':
      return `Cette heure est hors des horaires de rendez-vous (${heureFr(toHHMM(params.ouverture))} – ${heureFr(toHHMM(params.fermeture))}, le service doit se terminer avant la fermeture).` +
        (heures.length ? ` Nous vous proposons : ${liste}.` : '');
    case 'PASSE':
      return "Cette heure est déjà passée ou trop proche pour aujourd'hui." +
        (heures.length ? ` Nous vous proposons : ${liste}.` : '');
    case 'PLAGE_BLOQUEE':
      return "L'institut est indisponible à ce moment-là." +
        (heures.length ? ` Nous vous proposons : ${liste}.` : '');
    case 'CHEVAUCHEMENT':
    default:
      return heures.length
        ? `Un rendez-vous est déjà pris à cette heure ou trop proche. Pour éviter l'attente, nous vous proposons : ${liste}. Vous pouvez aussi choisir une autre heure.`
        : 'Un rendez-vous est déjà pris à cette heure. Choisissez une autre date.';
  }
}

const refus = (code, message, extra = {}) => ({ ok: false, code, message, ...extra });

/* ---------- API du moteur ---------- */
async function analyserDemande({ date, heure, serviceIds, ignorerRdvId = null }, client = pool) {
  validerDate(date);
  if (!HEURE_RE.test(heure || '')) {
    throw new ErreurMetier('Heure invalide (format attendu : HH:MM).');
  }
  const params = await chargerParametres(client);
  const info = await calculerDuree(serviceIds, client);
  if (!info) throw new ErreurMetier('Sélectionnez au moins un service valide.');

  const etat = await etatJour(date, params, ignorerRdvId, client);
  const options = { ignorerRdvId };

  if (!etat.ouvert) {
    return refus('JOUR_FERME', messageRefus('JOUR_FERME', params, []), {
      datesProposees: await prochainesDates(date, info.duree, params, options, client),
    });
  }
  if (etat.rdv.length >= etat.quota) {
    return refus('DATE_COMPLETE', messageRefus('DATE_COMPLETE', params, []), {
      datesProposees: await prochainesDates(date, info.duree, params, options, client),
    });
  }

  const debutMin = toMin(heure);
  const verif = verifierCreneau(debutMin, info.duree, params, etat, date);

  if (!verif.ok) {
    const heuresProposees = alternativesHeure(debutMin, info.duree, params, etat, date);
    return refus(verif.raison, messageRefus(verif.raison, params, heuresProposees), {
      heuresProposees,
      datesProposees: heuresProposees.length
        ? []
        : await prochainesDates(date, info.duree, params, options, client),
    });
  }

  return {
    ok: true,
    date,
    heure,
    debutMin,
    finMin: verif.finMin,
    dureeMinutes: info.duree,
    services: info.services,
  };
}

// Créneaux libres d'une date pour les services choisis
async function disponibilitesDuJour(date, serviceIds, ignorerRdvId = null) {
  validerDate(date);
  const params = await chargerParametres();
  const info = await calculerDuree(serviceIds);
  if (!info) throw new ErreurMetier('Sélectionnez au moins un service valide.');

  const etat = await etatJour(date, params, ignorerRdvId);
  const complet = etat.ouvert && etat.rdv.length >= etat.quota;

  // Toute la journée : créneaux libres ET pris (les heures déjà passées sont écartées)
  const grille = [];
  if (etat.ouvert && !complet) {
    for (let t = params.ouverture; t + info.duree <= params.fermeture; t += params.pas) {
      const v = verifierCreneau(t, info.duree, params, etat, date);
      if (!v.ok && v.raison === 'PASSE') continue;
      grille.push({ heure: toHHMM(t), libre: v.ok, raison: v.ok ? null : v.raison });
    }
  }
  const creneaux = grille.filter((c) => c.libre).map((c) => c.heure);

  const reponse = {
    date,
    ouvert: etat.ouvert,
    quota: etat.quota,
    rendezVousPris: etat.rdv.length,
    complet,
    dureeMinutes: info.duree,
    creneaux,
    grille,
  };
  if (!creneaux.length) {
    reponse.datesProposees = await prochainesDates(date, info.duree, params, { ignorerRdvId });
  }
  return reponse;
}

// Prochaines dates avec au moins un créneau libre
async function datesDisponibles(depuis, serviceIds) {
  const debut = depuis || maintenant().date;
  validerDate(debut);
  const params = await chargerParametres();
  const info = await calculerDuree(serviceIds);
  if (!info) throw new ErreurMetier('Sélectionnez au moins un service valide.');
  return { dates: await prochainesDates(debut, info.duree, params, { decalage: 0, max: 5 }) };
}

// Statut de chaque jour (libre / complet / fermé) pour le calendrier de l'application
async function calendrier(depuis, nbJours, serviceIds, ignorerRdvId = null) {
  const auj = maintenant().date;
  const debut = depuis && dateValide(depuis) && depuis >= auj ? depuis : auj;
  const params = await chargerParametres();
  const info = await calculerDuree(serviceIds);
  if (!info) throw new ErreurMetier('Sélectionnez au moins un service valide.');

  const jours = [];
  for (let i = 0; i < nbJours; i++) {
    const d = ajouterJours(debut, i);
    const etat = await etatJour(d, params, ignorerRdvId);
    let statut = 'ferme';
    let creneaux = 0;
    if (etat.ouvert) {
      creneaux =
        etat.rdv.length >= etat.quota ? 0 : creneauxLibres(info.duree, params, etat, d).length;
      statut = creneaux > 0 ? 'libre' : 'complet';
    }
    jours.push({ date: d, statut, creneaux });
  }
  return { jours };
}

module.exports = {
  ErreurMetier,
  analyserDemande,
  disponibilitesDuJour,
  datesDisponibles,
  calendrier,
};