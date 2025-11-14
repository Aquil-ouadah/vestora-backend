// Fichier : vestora-backend/services/stockUpdater.js
// Mis à jour pour une fréquence plus élevée

const cron = require('node-cron');
const { Pool } = require('pg');
const { fetchStockPrice } = require('./priceFetcher.js'); 

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function updateAllStockPrices() {
  console.log('[Cron Job] Démarrage de la mise à jour des prix (Finnhub)...');
  let client;
  let updatedCount = 0;
  const API_LIMIT = 50; // On met à jour 50 tickers max par cycle

  try {
    client = await pool.connect();
    
    const res = await client.query(`
      SELECT DISTINCT ticker 
      FROM deals 
      ORDER BY (SELECT MIN(created_at) FROM deals d2 WHERE d2.ticker = deals.ticker) ASC
    `);
    
    const tickers = res.rows;
    if (tickers.length === 0) {
      console.log('[Cron Job] Aucune action (ticker) à mettre à jour.');
      return;
    }

    console.log(`[Cron Job] ${tickers.length} tickers uniques trouvés. Début de la mise à jour (max ${API_LIMIT})...`);

    for (let i = 0; i < tickers.length && i < API_LIMIT; i++) {
      const ticker = tickers[i].ticker;
      if (!ticker) continue; 

      console.log(`[Cron Job] Récupération du prix pour : ${ticker}`);
      const newPrice = await fetchStockPrice(ticker);

      if (newPrice !== null && newPrice > 0) {
        await client.query(
          "UPDATE deals SET valeur_actuelle = $1 WHERE ticker = $2",
          [newPrice, ticker]
        );
        updatedCount++;
        console.log(`[Cron Job] ${ticker} mis à jour à ${newPrice}`);
      }
      
      // Pause de 1.5s pour respecter la limite de 60 appels/min
      await delay(1500); 
    }

    console.log(`[Cron Job] Terminé. ${updatedCount} tickers mis à jour.`);

  } catch (err) {
    console.error('[Cron Job] Erreur grave lors de la mise à jour des prix:', err);
  } finally {
    if (client) {
      client.release();
    }
  }
}

function start() {
  // --- MODIFICATION ---
  // '*/15 * * * *' = "Exécute-moi toutes les 15 minutes"
  cron.schedule('*/15 * * * *', updateAllStockPrices);
  console.log('[Cron Job] Tâche de mise à jour des prix (Finnhub) planifiée (toutes les 15 minutes).');
  // --- FIN MODIFICATION ---
}

module.exports = { start };