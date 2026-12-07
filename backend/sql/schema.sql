SET client_encoding = 'UTF8';

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE utilisateurs (
  id SERIAL PRIMARY KEY,
  nom_complet TEXT NOT NULL,
  telephone TEXT NOT NULL UNIQUE,
  mot_de_passe_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'client' CHECK (role IN ('client','admin')),
  photo_url TEXT,
  cree_le TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE services (
  id SERIAL PRIMARY KEY,
  nom TEXT NOT NULL,
  duree_min INT NOT NULL CHECK (duree_min > 0),
  prix INT CHECK (prix >= 0),
  actif BOOLEAN DEFAULT TRUE
);

CREATE TABLE parametres (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  heure_ouverture TIME NOT NULL DEFAULT '09:00',
  heure_fermeture TIME NOT NULL DEFAULT '19:00',
  pas_creneau_min INT NOT NULL DEFAULT 30,
  marge_min INT NOT NULL DEFAULT 10,
  quota_defaut INT NOT NULL DEFAULT 10,
  jours_ouvres INT[] NOT NULL DEFAULT '{1,2,3,4,5,6}',
  email_admin TEXT
);

CREATE TABLE jours_exceptions (
  date_jour DATE PRIMARY KEY,
  quota INT,
  ferme BOOLEAN DEFAULT FALSE
);

CREATE TABLE plages_bloquees (
  id SERIAL PRIMARY KEY,
  date_jour DATE NOT NULL,
  heure_debut TIME NOT NULL,
  heure_fin TIME NOT NULL,
  CHECK (heure_fin > heure_debut)
);

CREATE TABLE rendez_vous (
  id SERIAL PRIMARY KEY,
  utilisateur_id INT NOT NULL REFERENCES utilisateurs(id),
  date_rdv DATE NOT NULL,
  debut TIMESTAMP NOT NULL,
  fin TIMESTAMP NOT NULL,
  nom_client TEXT NOT NULL,
  telephone_contact TEXT NOT NULL,
  statut TEXT NOT NULL DEFAULT 'confirme'
    CHECK (statut IN ('confirme','annule','termine')),
  cree_le TIMESTAMPTZ DEFAULT now(),
  CHECK (fin > debut),
  EXCLUDE USING gist (tsrange(debut, fin) WITH &&)
    WHERE (statut <> 'annule')
);

CREATE TABLE rendez_vous_services (
  rendez_vous_id INT REFERENCES rendez_vous(id) ON DELETE CASCADE,
  service_id INT REFERENCES services(id),
  prix INT CHECK (prix >= 0),
  PRIMARY KEY (rendez_vous_id, service_id)
);

CREATE INDEX IF NOT EXISTS idx_rdv_date ON rendez_vous (date_rdv);
CREATE INDEX IF NOT EXISTS idx_rdv_utilisateur ON rendez_vous (utilisateur_id);

INSERT INTO parametres (id) VALUES (1) ON CONFLICT (id) DO NOTHING;