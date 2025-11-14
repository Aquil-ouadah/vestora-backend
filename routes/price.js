// Fichier : vestora-backend/routes/price.js
// Mis à jour pour renvoyer le PRIX et la DEVISE

const express = require('express');
const router = express.Router();
// On importe les deux fonctions
const { fetchStockPrice, fetchStockCurrency } = require('../services/priceFetcher.js');
const authMiddleware = require('../middleware/auth');

// GET /api/price/AAPL
router.get('/:ticker', authMiddleware, async (req, res) => {
  const { ticker } = req.params;

  if (!ticker) {
    return res.status(400).json({ error: "Aucun ticker fourni." });
  }
  
  try {
    // On appelle les deux API en parallèle pour gagner du temps
    const [price, currency] = await Promise.all([
      fetchStockPrice(ticker),
      fetchStockCurrency(ticker)
    ]);
    
    // Si l'une ou l'autre échoue, on renvoie une erreur
    if (price === null || currency === null) {
      return res.status(404).json({ error: "Action non trouvée ou limite d'API atteinte." });
    }
    
    // On renvoie un objet complet
    res.json({ 
      price: price,       // ex: 123.45
      currency: currency  // ex: "USD"
    }); 

  } catch (err) {
    console.error("Erreur dans la route /api/price:", err.message);
    res.status(500).json({ error: "Erreur serveur." });
  }
});

module.exports = router;