// --- PARTIE 1 : IMPORTATION DES MODULES ---
// Importe le module 'express' pour créer des routes et gérer les requêtes HTTP.
const express = require("express");
// Importe le module 'bcrypt' pour hacher et vérifier les mots de passe de manière sécurisée.
const bcrypt = require("bcrypt");
// Importe l'objet 'Pool' du module 'pg' pour interagir avec la base de données PostgreSQL.
const { Pool } = require("pg");
// Importe les fonctions 'body' et 'validationResult' de 'express-validator' pour valider les données entrantes.
const { body, validationResult } = require("express-validator");
// Importe le module 'jsonwebtoken' pour créer et vérifier les JSON Web Tokens (JWT).
const jwt = require("jsonwebtoken");
// Importe le module 'speakeasy' pour générer et vérifier les codes d'authentification à deux facteurs (OTP).
const speakeasy = require("speakeasy");
// Importe le module 'qrcode' pour générer des images QR Code.
const QRCode = require("qrcode");
// Importe notre middleware personnalisé depuis le dossier parent 'middleware' pour vérifier l'authentification JWT.
const authMiddleware = require("../middleware/auth");
// Nécessaire aussi pour générer le token
const crypto = require("crypto");

/*
// -- Configuration Nodemailer avec Ethereal (pour le test) ---
const nodemailer = require("nodemailer");
let transporter;
async function configureEmailTransport() {
  let testAccount = await nodemailer.createTestAccount();
  console.log('--- Compte Ethereal prêt ---');
  console.log('Utilisateur:', testAccount.user); // Notez ces identifiants
  console.log('Mot de passe:', testAccount.pass); // Notez ces identifiants
  console.log('Consultez les emails sur [https://ethereal.email/login](https://ethereal.email/login)');
  console.log('---------------------------');
  transporter = nodemailer.createTransport({
    host: "smtp.ethereal.email", port: 587, secure: false,
    auth: { user: testAccount.user, pass: testAccount.pass },
  });
}
configureEmailTransport().catch(console.error);
// --- Fin Configuration Nodemailer ---
*/

// --- CONFIGURATION SENDGRID ---
// On importe le module SendGrid Mail
const sgMail = require('@sendgrid/mail');
// On définit la clé API (lue depuis ton fichier .env)
sgMail.setApiKey(process.env.SENDGRID_API_KEY);
// --- FIN CONFIGURATION SENDGRID ---

// --- PARTIE 2 : INITIALISATION ---
// Crée une nouvelle instance de Router pour définir les routes spécifiques à l'authentification.
const router = express.Router();
// Crée un pool de connexions à la base de données en utilisant l'URL stockée dans les variables d'environnement.
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// --- PARTIE 3 : ROUTE D'INSCRIPTION (/register) ---
// (Modifiée pour insérer 'is_admin = false' par défaut)
const registrationValidationRules = [
  // Définit une règle pour le champ 'name' : Le nom est requis.
  body("name").notEmpty().withMessage("Le nom est requis."),
  // Définit une règle pour le champ 'email' : il doit être un email valide.
  body("email").isEmail().withMessage("Veuillez fournir une adresse email valide."),
  // Définit une règle pour le champ 'password' : il doit être un mot de passe robuste (longueur, complexité).
  body("password").isStrongPassword({ minLength: 12, minLowercase: 1, minUppercase: 1, minNumbers: 1, minSymbols: 1 }).withMessage("Le mot de passe doit être plus robuste."),
];
router.post("/register", registrationValidationRules, async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  const { name, email, password } = req.body;
  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    
    // --- MODIFICATION ---
    // On met 'false' par défaut pour is_admin lors de l'inscription
    const newUser = await pool.query("INSERT INTO users (name, email, password, is_admin) VALUES ($1, $2, $3, false) RETURNING id, email, created_at", [name, email, hashedPassword]);
    // --- FIN MODIFICATION ---
    
    res.status(201).json({ message: "Utilisateur créé avec succès", user: newUser.rows[0] });
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "Cette adresse email est déjà utilisée." });
    }
    console.error(err);
    res.status(500).json({ error: "Une erreur est survenue sur le serveur." });
  }
});

// --- PARTIE 4 : ROUTE DE CONNEXION (/login) ---
// (Modifiée pour inclure 'is_admin' dans le token)
const loginValidationRules = [
    body("email").isEmail().withMessage("Veuillez fournir une adresse email valide."),
    body("password").notEmpty().withMessage("Le mot de passe est requis."),
];
router.post("/login", loginValidationRules, async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }
    const { email, password } = req.body;
    try {
      // On récupère TOUT l'utilisateur (y compris is_admin)
        const userResult = await pool.query("SELECT * FROM users WHERE email = $1", [email]);
        if (userResult.rows.length === 0) {
          return res.status(401).json({ error: "Email ou mot de passe incorrect." });
        }
        const user = userResult.rows[0];
        const isPasswordValid = await bcrypt.compare(password, user.password);
        if (!isPasswordValid) {
          return res.status(401).json({ error: "Email ou mot de passe incorrect." });
        }

        // --- MODIFICATION ---
        // On crée le "payload" (contenu) du token qui inclut le statut admin
        const tokenPayload = { 
          userId: user.id, 
          email: user.email,
          isAdmin: user.is_admin 
        };
        // --- FIN MODIFICATION ---

        if (user.is_twofa_enabled) {
          // On ajoute le flag 2FA au payload temporaire
          const tempPayload = { ...tokenPayload, is2faPending: true };

          const tempToken = jwt.sign(
              tempPayload, // <-- Modifié
              process.env.JWT_SECRET,
              { expiresIn: '5m' }
          );
          res.status(200).json({
            message: "Authentification initiale réussie. Code 2FA requis.",
            requires2FA: true,
            tempToken: tempToken
          });
        } else {
          const finalToken = jwt.sign(
              tokenPayload, // <-- Modifié
              process.env.JWT_SECRET,
              { expiresIn: "1h" }
          );
          res.status(200).json({
              message: "Connexion réussie",
              token: finalToken
          });
        }
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Une erreur est survenue sur le serveur." });
    }
});

// --- PARTIE 5 : ROUTE POUR ACTIVER LA 2FA (/enable-2fa) ---
// (Inchangée)
router.post("/enable-2fa", authMiddleware, async (req, res) => {
  const userId = req.auth.userId;
  try {
    const userCheck = await pool.query("SELECT email, is_twofa_enabled FROM users WHERE id = $1", [userId]);
    if (userCheck.rows.length === 0 || userCheck.rows[0].is_twofa_enabled) {
      return res.status(400).json({ error: "La double authentification est déjà activée ou l'utilisateur est introuvable." });
    }
    const userEmail = userCheck.rows[0].email;
    const secret = speakeasy.generateSecret({ length: 20, name: `Vestora (${userEmail})` });
    await pool.query("UPDATE users SET twofa_secret = $1, is_twofa_enabled = true WHERE id = $2", [secret.base32, userId]);
    QRCode.toDataURL(secret.otpauth_url, (err, qrCodeDataURL) => {
      if (err) {
        console.error("Erreur lors de la génération du QR Code:", err);
        return res.status(500).json({ error: "Erreur serveur lors de la génération du QR Code.", secret_manual: secret.base32 });
      }
      res.json({ message: "Double authentification activée avec succès...", qrCode: qrCodeDataURL, secret_manual: secret.base32 });
    });
  } catch (err) {
    console.error("Erreur serveur lors de l'activation de la 2FA:", err);
    res.status(500).json({ error: "Une erreur est survenue sur le serveur." });
  }
});

// --- PARTIE 6 : ROUTE POUR VÉRIFIER UN CODE OTP (2FA) (/verify-2fa) ---
// (Modifiée pour inclure 'is_admin' dans le token final)
router.post("/verify-2fa", authMiddleware, async (req, res) => {
  if (!req.auth || !req.auth.is2faPending) {
     return res.status(401).json({ error: "Action non autorisée ou token invalide pour la vérification 2FA." });
  }

  const userId = req.auth.userId;
  const userEmail = req.auth.email;
  // --- MODIFICATION ---
  // On récupère aussi le statut admin depuis le token temporaire
  const isAdmin = req.auth.isAdmin; 
  // --- FIN MODIFICATION ---
  const { token } = req.body;

  if (!token) {
    return res.status(400).json({ error: "Le code OTP (token) est requis." });
  }

  try {
    const result = await pool.query("SELECT twofa_secret FROM users WHERE id = $1", [userId]);
    if (result.rows.length === 0 || !result.rows[0].twofa_secret) {
      return res.status(400).json({ error: "La double authentification n'est pas activée ou l'utilisateur est introuvable." });
    }
    const secret = result.rows[0].twofa_secret;

    const verified = speakeasy.totp.verify({
      secret: secret,
      encoding: 'base32',
      token: token,
      window: 1 
    });

    if (!verified) {
      return res.status(401).json({ error: "Code de double authentification invalide." });
    }

    // --- MODIFICATION ---
    // On crée le payload final complet
    const finalPayload = { 
      userId: userId, 
      email: userEmail, 
      isAdmin: isAdmin // <-- On inclut le statut admin
    };
    // --- FIN MODIFICATION ---

    const finalToken = jwt.sign(
        finalPayload, // <-- On utilise le payload final
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
    );

    res.status(200).json({
        message: "Vérification 2FA réussie. Vous êtes connecté.",
        token: finalToken
    });
  } catch (err) {
    console.error("Erreur lors de la vérification 2FA:", err);
    res.status(500).json({ error: "Une erreur est survenue sur le serveur lors de la vérification 2FA." });
  }
});

// --- ROUTE SÉCURISÉE POUR DEMANDER LA RÉINITIALISATION DE MOT DE PASSE ---
// (Inchangée, ton code SendGrid est déjà bon)
router.post("/forgot-password", async (req, res) => {
  const { email } = req.body;
  if (!email) { return res.status(400).json({ error: "L'adresse email est requise." }); }

  try {
    const userResult = await pool.query("SELECT id FROM users WHERE email = $1", [email]);
    if (userResult.rows.length > 0) {
      const user = userResult.rows[0];
      const token = crypto.randomBytes(32).toString("hex");
      const hashedToken = await bcrypt.hash(token, 10);
      const expiration = new Date(Date.now() + 3600000);

      await pool.query(
        "UPDATE users SET reset_token = $1, reset_token_expiration = $2 WHERE id = $3",
        [hashedToken, expiration, user.id] 
      );

      const resetLink = `http://localhost:5173/reset-password/${token}`; 

      const msg = {
        to: email,
        from: 'supp.vestora@gmail.com', // <-- Assure-toi que c'est ton sender vérifié
        subject: "Réinitialisation de votre mot de passe Vestora",
        text: `Bonjour,\n\nCliquez sur ce lien pour réinitialiser : ${resetLink}\n\nCe lien expirera dans une heure.\n\nL'équipe Vestora`,
        html: `<p>Bonjour,</p><p>Cliquez sur ce lien pour réinitialiser : <a href="${resetLink}">${resetLink}</a></p><p>Ce lien expirera dans une heure.</p><p>L'équipe Vestora</p>`,
      };

      try {
        await sgMail.send(msg);
        console.log(`Email de réinitialisation (SendGrid) envoyé à ${email}.`);
      } catch (emailError) {
        console.error(`ERREUR: Échec de l'envoi de l'email (SendGrid) à ${email}:`);
        if (emailError.response) {
          console.error(emailError.response.body);
        } else {
          console.error(emailError);
        }
      }
    } else {
      console.log(`Demande de réinitialisation pour email inexistant: ${email}. Aucune action.`);
      await new Promise(resolve => setTimeout(resolve, Math.random() * 500 + 200));
    }

    res.json({ message: "Si un compte est associé à cet email, un lien de réinitialisation a été envoyé." });

  } catch (err) {
    console.error("Erreur Toplevel /forgot-password:", err);
    res.status(500).json({ error: "Une erreur est survenue sur le serveur." });
  }
});

// --- ROUTE SÉCURISÉE POUR RÉINITIALISER LE MOT DE PASSE AVEC LE TOKEN ---
// (Inchangée)
router.post("/reset-password/:token", async (req, res) => {
  const { token } = req.params;
  const { newPassword } = req.body;

  if (!newPassword) { return res.status(400).json({ error: "Le nouveau mot de passe est requis." }); }
  const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{12,}$/;
  if (!passwordRegex.test(newPassword)) { return res.status(400).json({ error: "Le nouveau mot de passe est trop faible." }); }

  try {
    const potentialUsers = await pool.query(
      "SELECT id, reset_token FROM users WHERE reset_token IS NOT NULL AND reset_token_expiration > NOW()"
    );

    let userFound = null;
    for (const potentialUser of potentialUsers.rows) {
      const isTokenValid = await bcrypt.compare(token, potentialUser.reset_token);
      if (isTokenValid) {
        userFound = potentialUser;
        break;
      }
    }

    if (!userFound) {
      return res.status(400).json({ error: "Le lien de réinitialisation est invalide ou a expiré." });
    }
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    await pool.query(
      "UPDATE users SET password = $1, reset_token = NULL, reset_token_expiration = NULL WHERE id = $2",
      [hashedPassword, userFound.id]
    );

    res.json({ message: "Votre mot de passe a été réinitialisé avec succès." });

  } catch (err) {
    console.error("Erreur lors de la réinitialisation (/reset-password):", err);
    res.status(500).json({ error: "Une erreur est survenue sur le serveur." });
  }
});

// --- ROUTE DE DÉCONNEXION ---
// (Inchangée)
router.post("/logout", authMiddleware, (req, res) => {
  res.status(200).json({ message: "Déconnexion réussie." });
}); 

// --- PARTIE 7 : EXPORTATION ---
module.exports = router;