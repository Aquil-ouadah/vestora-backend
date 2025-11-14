// Fichier : vestora-backend/services/priceFetcher.js
// Mis à jour pour récupérer le PRIX et la DEVISE

const axios = require('axios');
const FINNHUB_API_KEY = process.env.FINNHUB_API_KEY;

if (!FINNHUB_API_KEY) {
  console.error("ERREUR CRITIQUE: FINNHUB_API_KEY n'est pas définie dans le fichier .env !");
}

/**
 * Interroge l'API Finnhub pour obtenir le PRIX
 * @param {string} ticker Le symbole de l'action
 * @returns {Promise<number|null>} Le prix, ou null.
 */
async function fetchStockPrice(ticker) {
  const url = 'https://finnhub.io/api/v1/quote';
  try {
    const response = await axios.get(url, {
      params: { symbol: ticker, token: FINNHUB_API_KEY }
    });
    const data = response.data;
    if (!data || data.c === 0) {
      console.warn(`[Finnhub /quote] Action non trouvée : ${ticker}`);
      return null;
    }
    return data.c; // Retourne le prix actuel
  } catch (error) {
    if (error.response && error.response.status === 429) {
      console.warn(`[Finnhub /quote] Limite d'API atteinte pour ${ticker}.`);
    } else {
      console.error(`Erreur /quote Finnhub pour ${ticker}:`, error.message);
    }
    return null;
  }
}

/**
 * NOUVELLE FONCTION
 * Interroge l'API Finnhub pour obtenir le PROFIL (et la devise)
 * @param {string} ticker Le symbole de l'action
 * @returns {Promise<string|null>} La devise (ex: "USD"), ou null.
 */
async function fetchStockCurrency(ticker) {
  const url = 'https://finnhub.io/api/v1/stock/profile2';
  try {
    const response = await axios.get(url, {
      params: { symbol: ticker, token: FINNHUB_API_KEY }
    });
    const data = response.data;
    if (!data || !data.currency) {
      console.warn(`[Finnhub /profile2] Devise non trouvée : ${ticker}`);
      return null;
    }
    return data.currency; // Retourne ex: "USD"
  } catch (error) {
    if (error.response && error.response.status === 429) {
      console.warn(`[Finnhub /profile2] Limite d'API atteinte pour ${ticker}.`);
    } else {
      console.error(`Erreur /profile2 Finnhub pour ${ticker}:`, error.message);
    }
    return null;
  }
}

// On exporte les deux fonctions
module.exports = { fetchStockPrice, fetchStockCurrency };