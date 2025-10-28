// Importe Express pour utiliser le Router
const express = require("express");
// Importe bcrypt pour hacher le nouveau mot de passe si fourni
const bcrypt = require("bcrypt");
// Importe le Pool de connexions à la base de données
const { Pool } = require("pg");
// Importe notre middleware d'authentification pour protéger la route
const authMiddleware = require("../middleware/auth"); // Attention au chemin "../"

// Crée une instance du Router
const router = express.Router();
// Crée une instance du Pool (même si déjà fait dans auth.js, chaque fichier est indépendant)
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// --- ROUTE POUR MODIFIER LE PROFIL (sera ajoutée ici) ---
// router.put("/update", authMiddleware, async (req, res) => { ... });
// La route écoute les requêtes PUT sur "/update" (URL complète: /user/update)
// Elle est protégée par authMiddleware.
router.put("/update", authMiddleware, async (req, res) => {
  // Récupère l'ID de l'utilisateur authentifié depuis req.auth (mis par le middleware).
  const userId = req.auth.userId;
  // Extrait les données potentiellement envoyées par l'utilisateur depuis req.body.
  const { name, email, password } = req.body;

  // Démarre un bloc try...catch pour gérer les erreurs.
  try {
    // --- Préparation de la requête SQL dynamique ---
    // Initialise la base de la requête UPDATE.
    let query = "UPDATE users SET ";
    // Tableau pour stocker les parties SET (ex: "name = $1").
    const fieldsToUpdate = [];
    // Tableau pour stocker les valeurs correspondantes.
    const values = [];
    // Compteur pour les paramètres SQL ($1, $2, ...).
    let paramCount = 1;

    // --- Vérifications et Ajout des champs à mettre à jour ---
    // Si un nouveau nom est fourni...
    if (name !== undefined) {
      fieldsToUpdate.push(`name = $${paramCount++}`); // Ajoute "name = $1" (ou $2, etc.)
      values.push(name); // Ajoute la valeur du nom au tableau des valeurs.
    }

    // Si un nouvel email est fourni...
    if (email !== undefined) {
      // *** Sécurité : Vérifier si le nouvel email est déjà pris par un AUTRE utilisateur ***
      const emailCheck = await pool.query("SELECT id FROM users WHERE email = $1 AND id != $2", [email, userId]);
      if (emailCheck.rows.length > 0) {
        // Si l'email est déjà pris, renvoyer une erreur 409 (Conflict).
        return res.status(409).json({ error: "Cet email est déjà utilisé par un autre compte." });
      }
      // Si l'email est libre, l'ajouter à la mise à jour.
      fieldsToUpdate.push(`email = $${paramCount++}`);
      values.push(email);
    }

    // Si un nouveau mot de passe est fourni...
    if (password !== undefined) {
      // Vérifier la robustesse du nouveau mot de passe.
      const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{12,}$/;
      if (!passwordRegex.test(password)) {
        // Si trop faible, renvoyer une erreur 400.
        return res.status(400).json({ error: "Le nouveau mot de passe est trop faible." });
      }
      // Hacher le nouveau mot de passe.
      const hashedPassword = await bcrypt.hash(password, 10);
      // Ajouter le mot de passe haché à la mise à jour.
      fieldsToUpdate.push(`password = $${paramCount++}`);
      values.push(hashedPassword);
    }

    // --- Vérification si au moins un champ est à mettre à jour ---
    // Si le tableau fieldsToUpdate est vide, l'utilisateur n'a rien envoyé à modifier.
    if (fieldsToUpdate.length === 0) {
      return res.status(400).json({ error: "Aucune donnée valide à mettre à jour fournie." });
    }

    // --- Finalisation et Exécution de la requête SQL ---
    // Construit la partie SET de la requête en joignant les éléments avec ", ".
    query += fieldsToUpdate.join(", ");
    // Ajoute la condition WHERE pour ne mettre à jour que l'utilisateur connecté.
    query += ` WHERE id = $${paramCount}`;
    // Ajoute l'ID de l'utilisateur à la fin du tableau des valeurs.
    values.push(userId);

    // Exécute la requête SQL complète avec les valeurs.
    await pool.query(query, values);

    // Renvoie une réponse de succès.
    res.json({ message: "Profil mis à jour avec succès." });

  // Gestion des erreurs générales.
  } catch (err) {
    console.error("Erreur lors de la mise à jour du profil:", err);
    // On pourrait vérifier err.code ici aussi (ex: email déjà pris si on a oublié la vérif précédente).
    res.status(500).json({ error: "Une erreur est survenue sur le serveur." });
  }
}); // Fin de la route router.put("/update", ...)

// Exporte le router pour qu'il soit utilisable par index.js
module.exports = router;
