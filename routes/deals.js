const express = require('express');
const router = express.Router();
const { Pool } = require('pg');
const authMiddleware = require('../middleware/auth');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Connexion à la BDD
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// Configuration de Multer (avancée, pour garder les extensions)
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'uploads/'); 
  },
  filename: (req, file, cb) => {
    const uniqueName = Date.now() + path.extname(file.originalname);
    cb(null, uniqueName);
  }
});
const upload = multer({ storage: storage });

// Parser JSON pour la route de vote
const jsonParser = express.json();

// ---
// ROUTE 1 : PUBLIER UN NOUVEAU DEAL (POST /)
// (Inchangée)
// ---
router.post(
  '/',
  authMiddleware,
  upload.any(), 
  async (req, res) => {
    
    const { 
      title, description, 
      ticker,
      valeur_initiale, valeur_actuelle, 
      valeur_finale_prevue,
      target_date
    } = req.body;
    
    const userId = req.auth.userId; 

    if (!title || !ticker || !valeur_initiale || !valeur_actuelle) {
      return res.status(400).json({ error: "Le titre, le ticker, la VI et la VA sont requis." });
    }

    let client; 
    try {
      client = await pool.connect();
      await client.query('BEGIN');

      const dealQuery = `
        INSERT INTO deals (user_id, title, description, ticker, valeur_initiale, valeur_actuelle, valeur_finale_prevue, target_date)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id;
      `;
      const dealValues = [userId, title, description, ticker, valeur_initiale, valeur_actuelle, valeur_finale_prevue, target_date];
      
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
// ROUTE 2 : RÉCUPÉRER TOUS LES DEALS (GET /)
// (Inchangée)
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
// ROUTE 3 : VOTER POUR UN DEAL (POST /:id/vote)
// (Inchangée)
// ---
router.post('/:id/vote', authMiddleware, jsonParser, async (req, res) => {
  const dealId = req.params.id;
  const userId = req.auth.userId;
  const { vote_type } = req.body; 

  if (![1, -1].includes(vote_type)) {
    return res.status(400).json({ error: "Type de vote invalide." });
  }

  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');

    const existingVoteResult = await client.query(
      "SELECT vote_type FROM deal_votes WHERE user_id = $1 AND deal_id = $2",
      [userId, dealId]
    );

    if (existingVoteResult.rows.length > 0) {
      const existingVote = existingVoteResult.rows[0].vote_type;
      if (existingVote === vote_type) {
        await client.query(
          "DELETE FROM deal_votes WHERE user_id = $1 AND deal_id = $2",
          [userId, dealId]
        );
      } else {
        await client.query(
          "UPDATE deal_votes SET vote_type = $1 WHERE user_id = $2 AND deal_id = $3",
          [vote_type, userId, dealId]
        );
      }
    } else {
      await client.query(
        "INSERT INTO deal_votes (user_id, deal_id, vote_type) VALUES ($1, $2, $3)",
        [userId, dealId, vote_type]
      );
    }

    const countsResult = await client.query(
      `SELECT
         COALESCE(SUM(CASE WHEN vote_type = 1 THEN 1 ELSE 0 END), 0) AS likes,
         COALESCE(SUM(CASE WHEN vote_type = -1 THEN 1 ELSE 0 END), 0) AS dislikes
       FROM deal_votes
       WHERE deal_id = $1`,
      [dealId]
    );
    const { likes, dislikes } = countsResult.rows[0];

    await client.query(
      "UPDATE deals SET like_count = $1, dislike_count = $2 WHERE id = $3",
      [likes, dislikes, dealId]
    );

    await client.query('COMMIT');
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
// ROUTE 4 : MODIFIER UN DEAL (PUT /:id)
// (ROUTE SUPPRIMÉE COMME DEMANDÉ)
// ---


// ---
// ROUTE 5 : SUPPRIMER UN DEAL (DELETE /:id)
// (MODIFIÉE pour être réservée aux ADMINS)
// ---
router.delete('/:id', authMiddleware, async (req, res) => {
  const { id } = req.params;
  // On récupère le statut admin du token (grâce à auth.js et authMiddleware)
  const isAdmin = req.auth.isAdmin;
  
  let client; 

  try {
    // --- MODIFICATION ---
    // 1. Vérifier que l'utilisateur est bien un ADMIN
    if (!isAdmin) {
      return res.status(403).json({ error: "Action non autorisée. Seuls les administrateurs peuvent supprimer un deal." });
    }
    // --- FIN MODIFICATION ---

    client = await pool.connect();
    await client.query('BEGIN'); 

    // 2. Vérifier si le deal existe (sinon on ne peut pas trouver les fichiers)
    const checkQuery = "SELECT id FROM deals WHERE id = $1";
    const checkResult = await client.query(checkQuery, [id]);

    if (checkResult.rows.length === 0) {
      return res.status(404).json({ error: "Deal non trouvé." });
    }

    // 3. Récupérer les URLs des fichiers associés pour les supprimer du disque
    const docsQuery = "SELECT file_url FROM deal_documents WHERE deal_id = $1";
    const docsResult = await client.query(docsQuery, [id]);

    // 4. Supprimer les fichiers physiques du dossier 'uploads'
    for (const doc of docsResult.rows) {
      const filePath = path.join(__dirname, '..', 'uploads', doc.file_url);
      
      if (fs.existsSync(filePath)) {
        fs.unlink(filePath, (err) => {
          if (err) {
            console.error(`Erreur lors de la suppression du fichier ${filePath}:`, err);
          }
        });
      }
    }

    // 5. Supprimer le deal de la base de données
    const deleteQuery = "DELETE FROM deals WHERE id = $1";
    await client.query(deleteQuery, [id]);

    await client.query('COMMIT'); 
    res.json({ message: "Deal et documents associés supprimés avec succès." });

  } catch (err) {
    if (client) {
      await client.query('ROLLBACK'); 
    }
    console.error(`Erreur lors de la suppression du deal ${id}:`, err);
    res.status(500).json({ error: "Erreur serveur." });
  } finally {
    if (client) {
      client.release();
    }
  }
});


// ---
// ROUTE 6 : RÉCUPÉRER UN DEAL SPÉCIFIQUE (GET /:id)
// (Inchangée)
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