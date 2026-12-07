const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');
const pool = require('../config/db');

const LOGO_PATH = path.join(__dirname, '..', '..', 'assets', 'logo.png');
const logoDispo = () => fs.existsSync(LOGO_PATH);

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

const heureFr = (h) => h.replace(':', 'h');
const dateCourte = (d) => d.split('-').reverse().join('/');

function dateFr(dateStr) {
  const s = new Date(`${dateStr}T00:00:00Z`).toLocaleDateString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

let transporter = null;
function getTransporter() {
  if (!process.env.SMTP_HOST) return null;
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 465);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });
  }
  return transporter;
}

function construireMessage(type, rdv, ancien, avecLogo) {
  const salon = process.env.SALON_NOM || 'Institut de beauté';
  const couleur = process.env.SALON_COULEUR || '#D6336C';
  const titres = { nouveau: 'Nouveau rendez-vous', modifie: 'Rendez-vous modifié', annule: 'Rendez-vous annulé' };
  const titre = titres[type] || 'Rendez-vous';
  const bandeau = type === 'annule' ? '#b00020' : couleur;
  const fcfa = (n) => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0')}\u00A0FCFA`;

    const lignes = [
      ['Client', rdv.nomClient],
      ['Service(s)', rdv.services.map((s) => (s.prix != null ? `${s.nom} (${fcfa(s.prix)})` : s.nom)).join(' + ')],
      ['Date', dateFr(rdv.date)],
      ['Heure', heureFr(rdv.heure)],
      ['Durée estimée', `${rdv.dureeMinutes} min`],
      ...(rdv.prixTotal > 0
        ? [['Total', rdv.prixIncomplet ? `${fcfa(rdv.prixTotal)} + prix sur demande` : fcfa(rdv.prixTotal)]]
        : []),
      ['Contact', rdv.telephone],
    ];
  if (ancien) lignes.push(['Ancien créneau', `${dateFr(ancien.date)} à ${heureFr(ancien.heure)}`]);

  const sujet = `${salon} – ${titre} – ${rdv.nomClient} – ${dateCourte(rdv.date)} ${heureFr(rdv.heure)}`;
  const wa = `https://wa.me/${rdv.telephone.replace(/\D/g, '')}`;

  const lignesHtml = lignes
    .map(
      ([k, v]) =>
        `<tr><td style="padding:8px 12px;width:38%;color:#666;border-bottom:1px solid #eee;">${esc(k)}</td>` +
        `<td style="padding:8px 12px;font-weight:600;border-bottom:1px solid #eee;">${esc(v)}</td></tr>`
    )
    .join('');

  // Logo dans une pastille blanche, centré au-dessus du nom du salon
  const logoHtml = avecLogo
    ? `<div style="display:inline-block;background:#ffffff;border-radius:16px;padding:8px;margin-bottom:10px;">
         <img src="cid:logo-salon" alt="${esc(salon)}" width="56" height="56" style="display:block;width:56px;height:56px;">
       </div>`
    : '';

  const html = `
  <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;border:1px solid #eee;border-radius:12px;overflow:hidden;">
    <div style="background:${esc(bandeau)};color:#fff;padding:20px;text-align:center;">
      ${logoHtml}
      <div style="font-size:20px;font-weight:700;">${esc(salon)}</div>
      <div style="margin-top:4px;">Fiche de rendez-vous n°${rdv.id} – ${esc(titre)}</div>
    </div>
    <table style="width:100%;border-collapse:collapse;font-size:15px;">${lignesHtml}</table>
    <div style="padding:16px;text-align:center;">
      <a href="${esc(wa)}" style="background:#25D366;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;">Écrire sur WhatsApp</a>
    </div>
    <div style="padding:12px;text-align:center;color:#999;font-size:12px;">Message automatique – ${esc(salon)}</div>
  </div>`;

  const texte = [`${salon} – ${titre} (n°${rdv.id})`, '', ...lignes.map(([k, v]) => `${k} : ${v}`)].join('\n');

  return { sujet, html, texte };
}

// Ne lève jamais d'erreur : un mail en échec ne doit pas faire échouer le rendez-vous.
async function notifierAdmin(type, rdv, ancien = null) {
  try {
    const { rows } = await pool.query('SELECT email_admin FROM parametres WHERE id = 1');
    const destinataire = rows[0]?.email_admin || process.env.ADMIN_EMAIL;
    const avecLogo = logoDispo();
    const { sujet, html, texte } = construireMessage(type, rdv, ancien, avecLogo);
    const t = getTransporter();

    if (!t || !destinataire) {
      console.log('[MAIL non envoyé : SMTP ou destinataire non configuré]', sujet);
      return { envoye: false, raison: 'Configuration mail incomplète' };
    }

    await t.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: destinataire,
      subject: sujet,
      html,
      text: texte,
      attachments: avecLogo ? [{ filename: 'logo.png', path: LOGO_PATH, cid: 'logo-salon' }] : [],
    });
    return { envoye: true };
  } catch (err) {
    console.error('Erreur envoi mail :', err.message);
    return { envoye: false, raison: "Échec de l'envoi" };
  }
}

module.exports = { notifierAdmin };