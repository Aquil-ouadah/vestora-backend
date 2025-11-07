const express = require('express');
const router = express.Router();
const { Pool } = require('pg');
const authMiddleware = require('../middleware/auth');
const multer = require('multer');
const path = require('path');

// Connexion à la BDD
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// Configuration de Multer (simple et robuste)
const upload = multer({ dest: 'uploads/' });

// ---
// ROUTE 1 : PUBLIER UN NOUVEAU DEAL (Corrigée)
// ---
router.post(
  '/',
  authMiddleware,
  upload.any(), // Utilise .any() pour gérer FormData
  async (req, res) => {

    const { title, description, valeur_initiale, valeur_actuelle, valeur_finale_prevue } = req.body;
    const userId = req.auth.userId;

    if (!title || !valeur_initiale || !valeur_actuelle) {
      return res.status(400).json({ error: "Le titre, la valeur initiale et la valeur actuelle sont requis." });
    }

    let client;
    try {
      client = await pool.connect();
      await client.query('BEGIN');

      const dealQuery = `
        INSERT INTO deals (user_id, title, description, valeur_initiale, valeur_actuelle, valeur_finale_prevue)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id;
      `;
      const dealValues = [userId, title, description, valeur_initiale, valeur_actuelle, valeur_finale_prevue];
      const dealResult = await client.query(dealQuery, dealValues);
      const newDealId = dealResult.rows[0].id;

      if (req.files && req.files.length > 0) {
        const docQuery = `
            INSERT INTO deal_documents (deal_id, file_name, file_url)
            VALUES ($1, $2, $3);
          `;
        for (const file of req.files) {
          const docValues = [newDealId, file.originalname, file.filename];
          await client.query(docQuery, docValues);
        }
      }

      await client.query('COMMIT');
      res.status(201).json({ message: "Deal publié avec succès !", dealId: newDealId });

    } catch (err) {
      if (client) {
        await client.query('ROLLBACK');
      }
      console.error("Erreur lors de la publication du deal:", err);
      res.status(500).json({ error: "Erreur serveur lors de la publication." });
    } finally {
      if (client) {
        client.release();
      }
    }
});

// ---
// NOUVEAU : ROUTE POUR VOTER
// URL: POST /api/deals/:id/vote
// ---
// On ajoute 'express.json()' juste pour CETTE route, car elle attend du JSON
router.post('/:id/vote', authMiddleware, express.json(), async (req, res) => {
  const dealId = req.params.id;
  const userId = req.auth.userId;
  const { vote_type } = req.body; // 1 (like) ou -1 (dislike)

  if (![1, -1].includes(vote_type)) {
    return res.status(400).json({ error: "Type de vote invalide." });
  }

  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');

    // 1. Vérifier le vote existant
    const existingVoteResult = await client.query(
      "SELECT vote_type FROM deal_votes WHERE user_id = $1 AND deal_id = $2",
      [userId, dealId]
    );

    if (existingVoteResult.rows.length > 0) {
      const existingVote = existingVoteResult.rows[0].vote_type;
      if (existingVote === vote_type) {
        // Annuler le vote (toggle)
        await client.query(
          "DELETE FROM deal_votes WHERE user_id = $1 AND deal_id = $2",
          [userId, dealId]
        );
      } else {
        // Changer le vote
        await client.query(
          "UPDATE deal_votes SET vote_type = $1 WHERE user_id = $2 AND deal_id = $3",
          [vote_type, userId, dealId]
        );
      }
    } else {
      // Nouveau vote
      await client.query(
        "INSERT INTO deal_votes (user_id, deal_id, vote_type) VALUES ($1, $2, $3)",
        [userId, dealId, vote_type]
      );
    }

    // 2. Recalculer les totaux
    const countsResult = await client.query(
      `SELECT
         COALESCE(SUM(CASE WHEN vote_type = 1 THEN 1 ELSE 0 END), 0) AS likes,
         COALESCE(SUM(CASE WHEN vote_type = -1 THEN 1 ELSE 0 END), 0) AS dislikes
       FROM deal_votes
       WHERE deal_id = $1`,
      [dealId]
    );
    const { likes, dislikes } = countsResult.rows[0];

    // 3. Mettre à jour la table "deals"
    await client.query(
      "UPDATE deals SET like_count = $1, dislike_count = $2 WHERE id = $3",
      [likes, dislikes, dealId]
    );

    await client.query('COMMIT');

    // 4. Renvoyer les nouveaux totaux au frontend
    res.status(200).json({ 
      message: "Vote enregistré", 
      like_count: likes, 
      dislike_count: dislikes 
    });

  } catch (err) {
    if (client) {
      await client.query('ROLLBACK');
    }
    console.error(`Erreur lors du vote pour le deal ${dealId}:`, err);
    res.status(500).json({ error: "Erreur serveur lors du vote." });
  } finally {
    if (client) {
      client.release();
    }
  }
});

// ---
// ROUTE 3 : RÉCUPÉRER TOUS LES DEALS (Inchangée)
// ---
router.get('/', async (req, res) => {
  try {
    const query = `
      SELECT
        deals.*,
        users.name as author_name
      FROM deals
      JOIN users ON deals.user_id = users.id
      ORDER BY deals.created_at DESC;
    `;
    const result = await pool.query(query);
    res.json(result.rows);
  } catch (err) {
    console.error("Erreur lors de la récupération des deals:", err);
    res.status(500).json({ error: "Erreur serveur." });
  }
});

// ---
// ROUTE 4 : RÉCUPÉRER UN DEAL SPÉCIFIQUE (Inchangée)
// ---
router.get('/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const dealQuery = `
      SELECT
        deals.*,
        users.name as author_name
      FROM deals
      JOIN users ON deals.user_id = users.id
      WHERE deals.id = $1;
    `;
    const dealResult = await pool.query(dealQuery, [id]);

    if (dealResult.rows.length === 0) {
      return res.status(404).json({ error: "Deal non trouvé." });
    }
    const deal = dealResult.rows[0];

    const docsQuery = `
      SELECT
        file_name,
        'http://localhost:3000/uploads/' || file_url AS file_url
      FROM deal_documents
      WHERE deal_id = $1;
    `;
    const docsResult = await pool.query(docsQuery, [id]);

    const response = {
      ...deal,
      documents: docsResult.rows
    };

    res.json(response);

  } catch (err) {
    console.error(`Erreur lors de la récupération du deal ${id}:`, err);
    res.status(500).json({ error: "Erreur serveur." });
  }
});

module.exports = router;