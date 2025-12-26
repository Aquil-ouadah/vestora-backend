// --- PARTIE 1 : IMPORTATION DES MODULES ("require") ----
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

// Importation des middlewares
const authMiddleware = require('./middleware/auth');

// --- PARTIE 2 : CRÉATION DE L'INSTANCE DE L'APPLICATION ---
const app = express();

// --- PARTIE 3 : CONFIGURATION DES MIDDLEWARES ---

// Configuration CORS simplifiée pour autoriser l'émulateur Android (10.0.2.2)
// et Capacitor (capacitor://localhost) sans restrictions en développement.
app.use(cors({
    origin: ['http://localhost', 'http://localhost:3000'], // On autorise l'origine de l'app Android
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization']
}));

// Permet de lire le JSON dans les requêtes
app.use(express.json());

// Accès aux fichiers uploadés (images, etc.)
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));


// --- PARTIE 4 : CONFIGURATION DU ROUTAGE ---

// Routes d'authentification (Login, Register)
app.use("/auth", authRoutes);

// Routes utilisateurs
app.use("/user", userRoutes);

// Routes des deals
app.use("/api/deals", dealRoutes);

// Routes de prix (protégées par token)
app.use("/api/price", authMiddleware, priceRoutes);


// --- PARTIE 5 : DÉMARRAGE DU SERVEUR ---
const PORT = 3000;

// Utilisation de 0.0.0.0 pour écouter toutes les interfaces réseau
// Cela permet à l'émulateur Android de communiquer avec Windows.
const HOST = '0.0.0.0'; 

app.listen(PORT, HOST, () => {
  console.log('----------------------------------------------------');
  console.log(`✅ Serveur VESTORA démarré !`);
  console.log(`🚀 Local : http://localhost:${PORT}`);
  console.log(`📱 Émulateur Android : http://10.0.2.2:${PORT}`);
  console.log('----------------------------------------------------');
  
  // Lancement du service de mise à jour des stocks
  stockUpdater.start();
});