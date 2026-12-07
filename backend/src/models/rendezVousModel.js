const pool = require('../config/db');

const BASE = `
  SELECT r.id,
         r.utilisateur_id AS "utilisateurId",
         r.date_rdv::text AS date,
         to_char(r.debut, 'HH24:MI') AS heure,
         r.nom_client AS "nomClient",
         r.telephone_contact AS telephone,
         r.statut,
         COALESCE(
                    json_agg(json_build_object('id', s.id, 'nom', s.nom, 'dureeMin', s.duree_min, 'prix', rs.prix)
                    ORDER BY s.id) FILTER (WHERE s.id IS NOT NULL),
           '[]'::json) AS services
    FROM rendez_vous r
    LEFT JOIN rendez_vous_services rs ON rs.rendez_vous_id = r.id
    LEFT JOIN services s ON s.id = rs.service_id`;

const ajouterDuree = (r) =>
  r && {
    ...r,
    dureeMinutes: r.services.reduce((t, s) => t + s.dureeMin, 0),
    prixTotal: r.services.reduce((t, s) => t + (s.prix ?? 0), 0),
    prixIncomplet: r.services.some((s) => s.prix == null),
  };

exports.trouverParId = async (id, client = pool) => {
  const { rows } = await client.query(`${BASE} WHERE r.id = $1 GROUP BY r.id`, [id]);
  return ajouterDuree(rows[0]);
};

// type : 'a-venir' | 'historique' | null (tous)
exports.listerMes = async (utilisateurId, type, maintenantLocal) => {
  let filtre = '';
  let ordre = 'r.debut DESC';
  const params = [utilisateurId];

  if (type === 'a-venir') {
    filtre = "AND r.statut = 'confirme' AND r.fin >= $2::timestamp";
    ordre = 'r.debut ASC';
    params.push(maintenantLocal);
  } else if (type === 'historique') {
    filtre = "AND NOT (r.statut = 'confirme' AND r.fin >= $2::timestamp)";
    params.push(maintenantLocal);
  }

  const { rows } = await pool.query(
    `${BASE} WHERE r.utilisateur_id = $1 ${filtre} GROUP BY r.id ORDER BY ${ordre}`,
    params
  );
  return rows.map(ajouterDuree);
};

exports.listerParDate = async (date) => {
  const { rows } = await pool.query(
    `${BASE} WHERE r.date_rdv = $1::date GROUP BY r.id ORDER BY r.debut`,
    [date]
  );
  return rows.map(ajouterDuree);
};