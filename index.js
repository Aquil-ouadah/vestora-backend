// --- PARTIE 1 : IMPORTATION DES MODULES ("require") ---
const express = require("express");
require("dotenv").config();
const cors = require("cors");
const path = require('path');

// Importation des fichiers de routes
const authRoutes = require("./routes/auth");
const userRoutes = require("./routes/user");
const dealRoutes = require('./routes/deals');
const stockUpdater = require('./services/stockUpdater');
const priceRoutes = require('./routes/price');

// --- AJOUT DE L'IMPORT MANQUANT ---
const authMiddleware = require('./middleware/auth');
// --- FIN AJOUT ---


// --- PARTIE 2 : CRÉATION DE L'INSTANCE DE L'APPLICATION ---
const app = express();

// --- PARTIE 3 : CONFIGURATION DES MIDDLEWARES ---
const allowedOrigins = [
  'http://localhost:5173', // Pour ton navigateur web (npm run dev)
  'http://localhost'      // Pour ton simulateur Android (Capacitor)
];
const corsOptions = {
  origin: function (origin, callback) {
    if (!origin || allowedOrigins.indexOf(origin) !== -1) {
      callback(null, true);
    } else {
      callback(new Error('Origine non autorisée par CORS'));
    }
  }
};
app.use(cors(corsOptions));
const jsonParser = express.json();
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));


// --- PARTIE 4 : CONFIGURATION DU ROUTAGE ---
app.use("/auth", jsonParser, authRoutes);
app.use("/user", jsonParser, userRoutes);
app.use("/api/deals", dealRoutes);

// On protège la route de prix avec le authMiddleware (maintenant défini)
app.use("/api/price", authMiddleware, priceRoutes);


// --- PARTIE 5 : DÉMARRAGE DU SERVEUR ---
const PORT = 3000;
const HOST = '0.0.0.0'; 

app.listen(PORT, HOST, () => {
  console.log(`Le serveur (Finnhub) a démarré et écoute sur http://${HOST}:${PORT}`);
  stockUpdater.start();
});