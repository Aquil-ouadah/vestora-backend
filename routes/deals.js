const express = require('express');
const router = express.Router();
const { Pool } = require('pg');
const authMiddleware = require('../middleware/auth');
const multer = require('multer');
const path = require('path');

// Connexion à la BDD
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// --- CORRECTION V3 ---
// On utilise 'dest: uploads/' (comme avant)
const upload = multer({ dest: 'uploads/' });
// --- FIN CORRECTION ---


// ---
// ROUTE 1 : PUBLIER UN NOUVEAU DEAL (Protégée)
// ---
router.post(
  '/',
  authMiddleware,
  // --- CORRECTION V3 ---
  // On remplace upload.array('documents', 5) par upload.any()
  // C'est un "catch-all" pour déboguer.
  upload.any(),
  // --- FIN CORRECTION ---
  async (req, res) => {

    // Les données texte sont maintenant dans req.body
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

      // 'req.files' sera populé par upload.any()
      if (req.files && req.files.length > 0) {
        const docQuery = `
            INSERT INTO deal_documents (deal_id, file_name, file_url)
            VALUES ($1, $2, $3);
          `;
        for (const file of req.files) {
          // 'file.filename' est le nom unique, 'file.originalname' est le nom d'origine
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
// ROUTE 2 : RÉCUPÉRER TOUS LES DEALS (Publique)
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
// ROUTE 3 : RÉCUPÉRER UN DEAL SPÉCIFIQUE (Publique)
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