# Carla Beauty - Application de Gestion de Rendez-vous

## Télécharger l'application (APK)

Vous pouvez télécharger directement la version compilée de l'application pour Android en cliquant sur le lien ci-dessous :

**[Télécharger l'APK - Carla Beauty v1.0](https://github.com/LielMakosso/rdv-institut/releases/download/v1.0.0/app-release.apk)**

## Description du projet

Carla Beauty est une application mobile complète de gestion de rendez-vous, développée pour un institut de beauté. 
Elle permet aux clientes de réserver, modifier ou annuler des soins en temps réel, et offre à la gérante un espace d'administration sécurisé pour piloter son planning, ses services et ses paramètres.

## Fonctionnalités principales

* **Espace Client** : Inscription, connexion, réservation de créneaux, historique des rendez-vous, gestion du profil (photo, mot de passe).
* **Espace Administrateur** : Tableau de bord (agenda), gestion des paramètres (horaires, quotas), gestion des plages bloquées, gestion du catalogue de services.
* **Moteur de réservation intelligent** : Calcul des créneaux disponibles en temps réel en évitant les conflits (selon durée des soins, horaires d'ouverture, pauses).
* **Notifications** : Rappels automatiques de rendez-vous et notifications par e-mail.

## Stack Technique et Versions

### Backend
* **Node.js** : v24.14.0
* **Express** : ^5.3.0
* **Base de données** : PostgreSQL (hébergée sur Neon)
* **Bibliothèques clés** :
  * jsonwebtoken (Authentification JWT)
  * bcrypt (Hachage des mots de passe)
  * pg (Client PostgreSQL)
  * nodemailer (Envoi d'e-mails)
  * nodemon (Développement)
* **Hébergement API** : Render

### Frontend (Mobile)
* **React Native** : v1.0.0
* **TypeScript**
* **React Navigation** : ^7.x (Navigation)
* **Axios** (Appels API)
* **AsyncStorage** (Stockage local du token)
* **Notifee** (Notifications locales)
* **React Native Vector Icons** (Icônes)

## Installation et Lancement

### Prérequis
* Node.js installé
* Un émulateur Android (ou un téléphone physique avec le débogage USB activé)
* Un compte Neon (pour la base de données) ou une base PostgreSQL locale

### Reproductibilité

#### 1. Cloner le projet
```
git clone https://github.com/LielMakosso/rdv-institut.git
cd rdv-institut
```
2. Configuration du Backend
Ouvrez un terminal dans le dossier backend.
```
cd backend
npm install
```
Créez un fichier .env à la racine du dossier backend et ajoutez-y les variables suivantes (remplacez par vos propres identifiants) :
```
env
PORT=3000
DATABASE_URL=postgresql://[user]:[password]@[host]/[dbname]?sslmode=require
JWT_SECRET=votre_cle_secrete_tres_longue
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=votre_email@gmail.com
SMTP_PASS=votre_mot_de_passe_application
SMTP_FROM="Carla Beauty <votre_email@gmail.com>"
```
Initialisation de la base de données :
Exécutez le script SQL fourni (sql/schema.sql) sur votre base de données pour créer les tables et insérer les données initiales.

Lancement du serveur :
```
npm run dev
(Le serveur tournera sur le port 3000).
```
3. Configuration et Lancement du Mobile
Ouvrez un nouveau terminal dans le dossier mobile.
```
cd mobile
npm install
```
Vérifiez que l'URL de l'API est correcte dans src/config.ts. Si vous testez sur l'émulateur Android, utilisez 10.0.2.2 (ex: http://10.0.2.2:3000/api).

Lancez l'application sur l'émulateur ou le téléphone :
```
npm run android
```
Génération de l'APK (Build Release)
Pour générer le fichier APK final et l'installer sur un téléphone :
```
cd mobile/android
./gradlew assembleRelease
```
Le fichier .apk sera généré dans le dossier :
```
mobile/android/app/build/outputs/apk/release/
```
## Auteur
Liel Makosso - https://github.com/LielMakosso/rdv-institut
