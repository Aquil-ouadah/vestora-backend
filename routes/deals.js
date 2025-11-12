const express = require('express');
const router = express.Router();
const { Pool } = require('pg');
const authMiddleware = require('../middleware/auth');
const multer = require('multer');
const path = require('path');
const fs = require('fs'); // <-- AJOUT : Pour supprimer les fichiers

// Connexion à la BDD
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// Configuration de Multer
const upload = multer({ dest: 'uploads/' });

// On crée un parser JSON juste pour les routes qui en ont besoin (PUT)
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
// AJOUT - ROUTE 4 : MODIFIER UN DEAL (PUT /:id)
// (Adaptée à notre nouvelle logique "Ticker")
// ---
router.put('/:id', authMiddleware, jsonParser, async (req, res) => {
  const { id } = req.params;
  const userId = req.auth.userId;
  
  // On ne peut modifier QUE ces 4 champs.
  // Le ticker, VI et VA sont fixés à la création.
  const { title, description, valeur_finale_prevue, target_date } = req.body;

  // Validation
  if (!title) {
    return res.status(400).json({ error: "Le titre est requis." });
  }

  try {
    // 1. Vérifier que l'utilisateur est bien le propriétaire du deal
    const checkQuery = "SELECT user_id FROM deals WHERE id = $1";
    const checkResult = await pool.query(checkQuery, [id]);

    if (checkResult.rows.length === 0) {
      return res.status(404).json({ error: "Deal non trouvé." });
    }
    if (checkResult.rows[0].user_id !== userId) {
      return res.status(403).json({ error: "Action non autorisée. Vous n'êtes pas l'auteur de ce deal." });
    }

    // 2. Mettre à jour le deal
    const updateQuery = `
      UPDATE deals
      SET title = $1, description = $2, valeur_finale_prevue = $3, target_date = $4
      WHERE id = $5;
    `;
    await pool.query(updateQuery, [title, description, valeur_finale_prevue, target_date, id]);

    res.json({ message: "Deal mis à jour avec succès." });

  } catch (err) {
    console.error(`Erreur lors de la modification du deal ${id}:`, err);
    res.status(500).json({ error: "Erreur serveur." });
  }
});

// ---
// AJOUT - ROUTE 5 : SUPPRIMER UN DEAL (DELETE /:id)
// ---
router.delete('/:id', authMiddleware, async (req, res) => {
  const { id } = req.params;
  const userId = req.auth.userId;
  let client; 

  try {
    client = await pool.connect();
    await client.query('BEGIN'); // Démarre la transaction

    // 1. Vérifier que l'utilisateur est bien le propriétaire du deal
    const checkQuery = "SELECT user_id FROM deals WHERE id = $1";
    const checkResult = await client.query(checkQuery, [id]);

    if (checkResult.rows.length === 0) {
      // Pas besoin de rollback si on ne trouve rien
      return res.status(404).json({ error: "Deal non trouvé." });
    }
    if (checkResult.rows[0].user_id !== userId) {
      // Pas besoin de rollback, c'est une erreur d'autorisation
      return res.status(403).json({ error: "Action non autorisée. Vous n'êtes pas l'auteur de ce deal." });
    }

    // 2. Récupérer les URLs des fichiers associés pour les supprimer du disque
    const docsQuery = "SELECT file_url FROM deal_documents WHERE deal_id = $1";
    const docsResult = await client.query(docsQuery, [id]);

    // 3. Supprimer les fichiers physiques du dossier 'uploads'
    for (const doc of docsResult.rows) {
      const filePath = path.join(__dirname, '..', 'uploads', doc.file_url);
      
      // On vérifie si le fichier existe avant de tenter de le supprimer
      if (fs.existsSync(filePath)) {
        fs.unlink(filePath, (err) => {
          if (err) {
            // Si on ne peut pas supprimer le fichier, on log l'erreur mais on continue
            // (On ne veut pas bloquer la suppression du deal pour un fichier)
            console.error(`Erreur lors de la suppression du fichier ${filePath}:`, err);
          }
        });
      }
    }

    // 4. Supprimer le deal de la base de données
    // (Les 'deal_documents' et 'deal_votes' seront supprimés automatiquement grâce à "ON DELETE CASCADE")
    const deleteQuery = "DELETE FROM deals WHERE id = $1";
    await client.query(deleteQuery, [id]);

    await client.query('COMMIT'); // Valide la transaction
    res.json({ message: "Deal et documents associés supprimés avec succès." });

  } catch (err) {
    if (client) {
      await client.query('ROLLBACK'); // Annule la transaction en cas d'erreur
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
// (Mise à jour pour être la dernière route, car /:id est un "wildcard")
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