// --- PARTIE 1 : IMPORTATION DES MODULES ("require") ---
// Le mot-clé "require" est la fonction native de Node.js pour importer des modules.
// Un module peut être une dépendance externe (installée via npm) ou un fichier local de notre projet.

// On importe le module 'express'. C'est le framework web qui nous fournit la structure
// et les outils pour construire notre serveur HTTP et gérer les requêtes et les réponses.
const express = require("express");

// On importe le module 'dotenv' et on exécute immédiatement sa fonction .config().
// Cette action lit le fichier ".env" situé à la racine du projet, analyse les paires clé-valeur,
// et les assigne à l'objet global "process.env" de Node.js.
// Cela permet d'accéder aux variables d'environnement (ex: process.env.DATABASE_URL) de manière sécurisée.
require("dotenv").config();

// On importe le module 'cors' pour gérer le Cross-Origin Resource Sharing
const cors = require("cors");

// On importe l'objet Router qui a été exporté depuis notre fichier local 'routes/auth.js'.
// Le préfixe "./" indique à Node.js de chercher un fichier local et non un module dans le dossier node_modules.
// La variable "authRoutes" contient maintenant l'ensemble des routes définies dans ce fichier (/register, /login).
const authRoutes = require("./routes/auth");

// Importe le routeur pour les routes utilisateur
const userRoutes = require("./routes/user");


// --- PARTIE 2 : CRÉATION DE L'INSTANCE DE L'APPLICATION ---

// On exécute la fonction express() qui a été importée. Cette fonction renvoie un objet.
// Cet objet, que nous assignons à la constante "app", représente notre application Express.
// C'est l'objet principal sur lequel nous allons configurer les middlewares, les routes et démarrer le serveur.
const app = express();

// On configure les options CORS.
// On autorise spécifiquement notre application frontend (sur localhost:5173)
// à faire des requêtes à notre backend.
const corsOptions = {
  origin: 'http://localhost:5173'
};
// On applique le middleware CORS à toutes les requêtes
app.use(cors(corsOptions)); // <-- Cette ligne plante si 'cors' n'est pas importé

// --- PARTIE 3 : CONFIGURATION DES MIDDLEWARES ---
// Un middleware est une fonction qui s'exécute pour chaque requête entrante avant que la route finale ne soit atteinte.
// "app.use()" est la méthode utilisée pour monter (brancher) un middleware dans le cycle de vie de la requête.

// On branche le middleware intégré "express.json()".
// Ce middleware analyse le corps (body) des requêtes entrantes qui ont l'en-tête "Content-Type: application/json".
// S'il trouve du JSON, il le transforme en un objet JavaScript et l'assigne à la propriété "req.body".
// Sans cette ligne, "req.body" serait "undefined" pour toutes les requêtes JSON.
app.use(express.json());


// --- PARTIE 4 : CONFIGURATION DU ROUTAGE ---

// On monte notre "authRoutes" sur le chemin de base "/auth".
// Cela signifie que pour toute requête dont l'URL commence par le segment "/auth",
// Express va déléguer la suite du traitement à l'objet "authRoutes".
// Par exemple, une requête vers "/auth/register" sera traitée par la route "/register" définie dans le fichier auth.js.
// C'est une technique fondamentale pour segmenter et organiser la logique de l'application en modules distincts.
app.use("/auth", authRoutes);

// Monte le routeur utilisateur sur le chemin de base '/user'
app.use("/user", userRoutes);


// --- PARTIE 5 : DÉMARRAGE DU SERVEUR ---

// On définit une constante pour le numéro de port sur lequel notre serveur écoutera les connexions TCP.
// Le port 3000 est une convention courante pour les environnements de développement local.
const PORT = 3000;

// On appelle la méthode "app.listen()" pour démarrer le serveur HTTP.
// Cette méthode lie l'application au port spécifié et se met en état d'écoute pour les connexions entrantes.
// Le deuxième argument est une fonction "callback" (fonction de rappel).
// Cette fonction est optionnelle et sera exécutée une seule et unique fois, lorsque le serveur
// aura démarré avec succès et sera prêt à accepter des requêtes.
app.listen(PORT, () => {
  // On utilise "console.log" pour afficher un message de confirmation dans le terminal.
  // C'est une bonne pratique pour savoir que le serveur a bien démarré et sur quel port il écoute.
  console.log(`Le serveur a démarré et écoute sur le port ${PORT}`);
});
