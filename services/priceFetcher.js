// Fichier : vestora-backend/services/priceFetcher.js
// C'est notre nouveau service unifié pour appeler Finnhub

const axios = require('axios'); // On utilise axios
const FINNHUB_API_URL = 'https://finnhub.io/api/v1/quote';
const FINNHUB_API_KEY = process.env.FINNHUB_API_KEY;

if (!FINNHUB_API_KEY) {
  console.error("ERREUR CRITIQUE: FINNHUB_API_KEY n'est pas définie dans le fichier .env !");
}

/**
 * Interroge l'API Finnhub pour obtenir le prix d'une action.
 * @param {string} ticker Le symbole de l'action (ex: "AAPL")
 * @returns {Promise<number|null>} Le prix, ou null en cas d'échec.
 */
async function fetchStockPrice(ticker) {
  
  try {
    const response = await axios.get(FINNHUB_API_URL, {
      params: {
        symbol: ticker,
        token: FINNHUB_API_KEY
      }
    });

    const data = response.data;

    // "c" est la clé pour le "current price" (prix actuel) chez Finnhub
    // Si le prix est 0, l'action n'existe pas ou n'est pas listée
    if (!data || data.c === 0) { 
      console.warn(`[Finnhub] Action non trouvée ou sans prix : ${ticker}`);
      return null;
    }
    
    // data.c est le prix actuel (current price)
    return data.c; // C'est un nombre

  } catch (error) {
    // Si on dépasse la limite (429)
    if (error.response && error.response.status === 429) {
      console.warn(`[Finnhub] Limite d'API atteinte pour ${ticker}.`);
    } else {
      console.error(`Erreur lors de l'appel à Finnhub pour ${ticker}:`, error.message);
    }
    return null; // On renvoie null pour ne pas planter la boucle
  }
};

module.exports = { fetchStockPrice };