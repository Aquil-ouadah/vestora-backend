// Fichier : vestora-backend/routes/price.js
// Nouvelle route pour que le frontend puisse chercher un prix
// de manière sécurisée (sans exposer la clé API)

const express = require('express');
const router = express.Router();
const { fetchStockPrice } = require('../services/priceFetcher.js');
const authMiddleware = require('../middleware/auth'); // On protège la route

// GET /api/price/AAPL
// Protégé : seul un utilisateur connecté peut vérifier un prix
router.get('/:ticker', authMiddleware, async (req, res) => {
  const { ticker } = req.params;

  if (!ticker) {
    return res.status(400).json({ error: "Aucun ticker fourni." });
  }
  
  try {
    const price = await fetchStockPrice(ticker);
    
    if (price !== null) {
      res.json({ price: price }); // ex: { price: 123.45 }
    } else {
      // Si Finnhub renvoie null (limite atteinte ou action non trouvée)
      res.status(404).json({ error: "Action non trouvée ou limite d'API atteinte." });
    }
  } catch (err) {
    console.error("Erreur dans la route /api/price:", err.message);
    res.status(500).json({ error: "Erreur serveur." });
  }
});

module.exports = router;