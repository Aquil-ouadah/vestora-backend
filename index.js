// --- PARTIE 1 : IMPORTATION DES MODULES ("require") ---
const express = require("express");
require("dotenv").config();
const cors = require("cors");
const path = require('path');

// Importation des fichiers de routes
const authRoutes = require("./routes/auth");
const userRoutes = require("./routes/user");
const dealRoutes = require('./routes/deals');

// --- PARTIE 2 : CRÉATION DE L'INSTANCE DE L'APPLICATION ---
const app = express();

// --- PARTIE 3 : CONFIGURATION DES MIDDLEWARES ---
// On définit les origines autorisées
const allowedOrigins = [
  'http://localhost:5173', // Pour ton navigateur web (npm run dev)
  'http://localhost'      // Pour ton simulateur Android (Capacitor)
];

const corsOptions = {
  origin: function (origin, callback) {
    // Autorise les requêtes sans origine (comme Postman) ou si l'origine est dans la liste
    if (!origin || allowedOrigins.indexOf(origin) !== -1) {
      callback(null, true);
    } else {
      callback(new Error('Origine non autorisée par CORS'));
    }
  }
};

app.use(cors(corsOptions));

// --- CORRECTION ---
// On NE MET PAS app.use(express.json()) ici globalement.
// On va l'appliquer route par route.
const jsonParser = express.json();
// --- FIN CORRECTION ---

// Rend le dossier 'uploads' accessible publiquement
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));


// --- PARTIE 4 : CONFIGURATION DU ROUTAGE ---

// On applique le "garde JSON" uniquement aux routes qui en ont besoin
app.use("/auth", jsonParser, authRoutes);
app.use("/user", jsonParser, userRoutes);

// On N'APPLIQUE PAS le "garde JSON" aux deals,
// car c'est Multer (dans routes/deals.js) qui va lire le corps (FormData)
app.use("/api/deals", dealRoutes);


// --- PARTIE 5 : DÉMARRAGE DU SERVEUR ---
const PORT = 3000;

app.listen(PORT, () => {
  console.log(`Le serveur (Sprint 2) a démarré et écoute sur http:// ${PORT}`);
});