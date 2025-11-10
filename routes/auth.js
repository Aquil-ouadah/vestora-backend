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
// Définit un tableau de règles de validation pour les données d'inscription.
const registrationValidationRules = [
  // Définit une règle pour le champ 'name' : Le nom est requis.
  body("name").notEmpty().withMessage("Le nom est requis."),
  // Définit une règle pour le champ 'email' : il doit être un email valide.
  body("email").isEmail().withMessage("Veuillez fournir une adresse email valide."),
  // Définit une règle pour le champ 'password' : il doit être un mot de passe robuste (longueur, complexité).
  body("password").isStrongPassword({ minLength: 12, minLowercase: 1, minUppercase: 1, minNumbers: 1, minSymbols: 1 }).withMessage("Le mot de passe doit être plus robuste."),
];
// Définit une route pour gérer les requêtes POST sur '/register'.
// Applique les règles de validation puis exécute la fonction asynchrone.
router.post("/register", registrationValidationRules, async (req, res) => {
  // Exécute les validations sur la requête 'req' et collecte les erreurs potentielles.
  const errors = validationResult(req);
  // Vérifie si des erreurs de validation ont été trouvées.
  if (!errors.isEmpty()) {
    // Si oui, renvoie une réponse d'erreur 400 avec les détails des erreurs.
    return res.status(400).json({ errors: errors.array() });
  }
  // Extrait 'email' et 'password' de l'objet 'req.body' (données envoyées par le client).
  const { name, email, password } = req.body;
  // Démarre un bloc 'try' pour gérer les erreurs potentielles pendant l'exécution asynchrone.
  try {
    // Hache le mot de passe fourni en utilisant bcrypt (avec 10 tours de salage).
    const hashedPassword = await bcrypt.hash(password, 10);
    // Exécute une requête SQL pour insérer le nouvel utilisateur dans la base de données.
    // Utilise des paramètres ($1, $2) pour prévenir les injections SQL.
    // RETURNING renvoie les colonnes spécifiées de la ligne nouvellement insérée.
    const newUser = await pool.query("INSERT INTO users (name, email, password) VALUES ($1, $2, $3) RETURNING id, email, created_at", [name, email, hashedPassword]);
    // Renvoie une réponse de succès 201 (Created) avec les informations de l'utilisateur.
    res.status(201).json({ message: "Utilisateur créé avec succès", user: newUser.rows[0] });
  // Si une erreur se produit dans le bloc 'try'...
  } catch (err) {
    // ...vérifie si c'est une erreur de violation de contrainte unique (email déjà existant).
    if (err.code === "23505") {
      // Si oui, renvoie une erreur 409 (Conflict).
      return res.status(409).json({ error: "Cette adresse email est déjà utilisée." });
    }
    // Affiche l'erreur complète dans la console du serveur pour le débogage.
    console.error(err);
    // Renvoie une erreur générique 500 (Internal Server Error) au client.
    res.status(500).json({ error: "Une erreur est survenue sur le serveur." });
  }
});

// --- PARTIE 4 : ROUTE DE CONNEXION (/login) ---
// Définit un tableau de règles de validation pour les données de connexion.
const loginValidationRules = [
    // Définit une règle pour le champ 'email' : il doit être un email valide.
    body("email").isEmail().withMessage("Veuillez fournir une adresse email valide."),
    // Définit une règle pour le champ 'password' : il ne doit pas être vide.
    body("password").notEmpty().withMessage("Le mot de passe est requis."),
];
// Définit une route pour gérer les requêtes POST sur '/login'.
// Applique les règles de validation puis exécute la fonction asynchrone.
router.post("/login", loginValidationRules, async (req, res) => {
    // Exécute les validations sur la requête 'req' et collecte les erreurs potentielles.
    const errors = validationResult(req);
    // Vérifie si des erreurs de validation ont été trouvées.
    if (!errors.isEmpty()) {
      // Si oui, renvoie une réponse d'erreur 400.
      return res.status(400).json({ errors: errors.array() });
    }
    // Extrait 'email' et 'password' de l'objet 'req.body'.
    const { email, password } = req.body;
    // Démarre un bloc 'try' pour gérer les erreurs.
    try {
        // Exécute une requête SQL pour sélectionner toutes les colonnes de l'utilisateur correspondant à l'email.
        const userResult = await pool.query("SELECT * FROM users WHERE email = $1", [email]);
        // Vérifie si aucun utilisateur n'a été trouvé (tableau 'rows' vide).
        if (userResult.rows.length === 0) {
          // Si oui, renvoie une erreur 401 (Unauthorized) volontairement vague pour la sécurité.
          return res.status(401).json({ error: "Email ou mot de passe incorrect." });
        }
        // Stocke les données de l'utilisateur trouvé dans la constante 'user'.
        const user = userResult.rows[0];
        // Compare le mot de passe fourni ('password') avec le hash stocké ('user.password') en utilisant bcrypt.
        const isPasswordValid = await bcrypt.compare(password, user.password);
        // Vérifie si la comparaison a échoué.
        if (!isPasswordValid) {
          // Si oui, renvoie une erreur 401.
          return res.status(401).json({ error: "Email ou mot de passe incorrect." });
        }

        // Vérifie si l'utilisateur a activé l'authentification à deux facteurs.
        if (user.is_twofa_enabled) {
          // Si oui, génère un token JWT temporaire (valide 5 minutes) indiquant que la 2FA est en attente.
          const tempToken = jwt.sign(
              // Payload du token temporaire, incluant un flag 'is2faPending'.
              { userId: user.id, email: user.email, is2faPending: true },
              // Utilise la clé secrète JWT stockée dans les variables d'environnement.
              process.env.JWT_SECRET,
              // Définit une courte durée de validité pour ce token temporaire.
              { expiresIn: '5m' }
          );
          // Renvoie une réponse 200 indiquant que le code 2FA est requis, et fournit le token temporaire.
          res.status(200).json({
            message: "Authentification initiale réussie. Code 2FA requis.",
            requires2FA: true,
            tempToken: tempToken // Le client devra utiliser ce token pour appeler /verify-2fa.
          });
        } else {
          // Si la 2FA n'est pas activée, génère directement le token JWT final (valide 1 heure).
          const finalToken = jwt.sign(
              // Payload normal du token final (sans le flag 'is2faPending').
              { userId: user.id, email: user.email },
              // Utilise la clé secrète JWT.
              process.env.JWT_SECRET,
              // Définit la durée de validité normale pour une session connectée.
              { expiresIn: "1h" }
          );
          // Renvoie une réponse 200 avec le token final, indiquant que la connexion est complète.
          res.status(200).json({
              message: "Connexion réussie",
              token: finalToken // Le client est maintenant authentifié pour 1 heure.
          });
        }
    // Si une erreur se produit dans le bloc 'try'...
    } catch (err) {
        // ...l'affiche dans la console du serveur.
        console.error(err);
        // Renvoie une erreur générique 500.
        res.status(500).json({ error: "Une erreur est survenue sur le serveur." });
    }
});

// --- PARTIE 5 : ROUTE POUR ACTIVER LA 2FA (/enable-2fa) ---
// Définit une route pour gérer les requêtes POST sur '/enable-2fa'.
// Applique le middleware 'authMiddleware' pour s'assurer que l'utilisateur est connecté.
router.post("/enable-2fa", authMiddleware, async (req, res) => {
  // Récupère l'ID de l'utilisateur authentifié (mis dans 'req.auth' par le middleware).
  const userId = req.auth.userId;
  // Démarre un bloc 'try' pour gérer les erreurs.
  try {
    // Récupère l'email et l'état de la 2FA pour l'utilisateur.
    const userCheck = await pool.query("SELECT email, is_twofa_enabled FROM users WHERE id = $1", [userId]);
    // Vérifie si l'utilisateur existe ET si la 2FA est déjà activée.
    if (userCheck.rows.length === 0 || userCheck.rows[0].is_twofa_enabled) {
      // Si oui, renvoie une erreur 400.
      return res.status(400).json({ error: "La double authentification est déjà activée ou l'utilisateur est introuvable." });
    }
    // Récupère l'email de l'utilisateur.
    const userEmail = userCheck.rows[0].email;
    // Génère un nouveau secret 2FA avec 'speakeasy'.
    const secret = speakeasy.generateSecret({ length: 20, name: `Vestora (${userEmail})` });
    // Met à jour la base de données : stocke le secret (format base32) et active le flag 'is_twofa_enabled'.
    await pool.query("UPDATE users SET twofa_secret = $1, is_twofa_enabled = true WHERE id = $2", [secret.base32, userId]);
    // Génère une image QR Code (encodée en Data URL) à partir de l'URL OTPAuth fournie par 'speakeasy'.
    QRCode.toDataURL(secret.otpauth_url, (err, qrCodeDataURL) => {
      // Vérifie si une erreur s'est produite lors de la génération du QR Code.
      if (err) {
        // Affiche l'erreur dans la console.
        console.error("Erreur lors de la génération du QR Code:", err);
        // Renvoie une erreur 500, en incluant le secret texte comme solution de secours.
        return res.status(500).json({ error: "Erreur serveur lors de la génération du QR Code.", secret_manual: secret.base32 });
      }
      // Renvoie une réponse 200 avec un message, l'image QR Code et le secret texte.
      res.json({ message: "Double authentification activée avec succès...", qrCode: qrCodeDataURL, secret_manual: secret.base32 });
    });
  // Si une erreur générale se produit...
  } catch (err) {
    // ...l'affiche dans la console.
    console.error("Erreur serveur lors de l'activation de la 2FA:", err);
    // Renvoie une erreur 500.
    res.status(500).json({ error: "Une erreur est survenue sur le serveur." });
  }
});

// --- PARTIE 6 : ROUTE POUR VÉRIFIER UN CODE OTP (2FA) (/verify-2fa) ---
// Définit une route pour gérer les requêtes POST sur '/verify-2fa'.
// Applique le middleware 'authMiddleware' pour vérifier le token (qui doit être le token temporaire).
router.post("/verify-2fa", authMiddleware, async (req, res) => {
  // Vérifie si le token utilisé contient bien le flag 'is2faPending' (mis par /login).
  if (!req.auth || !req.auth.is2faPending) {
     // Si non, le token n'est pas le bon pour cette action, renvoie une erreur 401.
     return res.status(401).json({ error: "Action non autorisée ou token invalide pour la vérification 2FA." });
  }

  // Récupère l'ID et l'email depuis le payload du token temporaire vérifié par le middleware.
  const userId = req.auth.userId;
  const userEmail = req.auth.email;
  // Récupère le code OTP à 6 chiffres ('token') envoyé par le client dans le corps de la requête.
  const { token } = req.body;

  // Vérifie si le code OTP a été fourni.
  if (!token) {
    // Si non, renvoie une erreur 400.
    return res.status(400).json({ error: "Le code OTP (token) est requis." });
  }

  // Démarre un bloc 'try' pour gérer les erreurs.
  try {
    // Récupère le secret 2FA stocké pour cet utilisateur.
    const result = await pool.query("SELECT twofa_secret FROM users WHERE id = $1", [userId]);
    // Vérifie si l'utilisateur existe et a un secret 2FA.
    if (result.rows.length === 0 || !result.rows[0].twofa_secret) {
      // Si non, renvoie une erreur 400.
      return res.status(400).json({ error: "La double authentification n'est pas activée ou l'utilisateur est introuvable." });
    }
    // Stocke le secret récupéré.
    const secret = result.rows[0].twofa_secret;

    // Vérifie si le code OTP fourni ('token') est valide en le comparant avec le secret.
    const verified = speakeasy.totp.verify({
      secret: secret, // Le secret de l'utilisateur.
      encoding: 'base32', // L'encodage du secret.
      token: token, // Le code à 6 chiffres à vérifier.
      window: 1 // La fenêtre de tolérance temporelle.
    });

    // Vérifie si la vérification a échoué.
    if (!verified) {
      // Si oui, renvoie une erreur 401.
      return res.status(401).json({ error: "Code de double authentification invalide." });
    }

    // Si le code est correct, génère le token JWT final pour la session.
    const finalToken = jwt.sign(
        // Utilise l'ID et l'email récupérés du token temporaire pour le payload.
        { userId: userId, email: userEmail },
        // Utilise la clé secrète JWT.
        process.env.JWT_SECRET,
        // Définit la durée de validité normale.
        { expiresIn: "1h" }
    );

    // Renvoie une réponse 200 avec un message de succès et le token final.
    res.status(200).json({
        message: "Vérification 2FA réussie. Vous êtes connecté.",
        token: finalToken // Le client est maintenant pleinement authentifié.
    });

  // Si une erreur générale se produit...
  } catch (err) {
    // ...l'affiche dans la console.
    console.error("Erreur lors de la vérification 2FA:", err);
    // Renvoie une erreur 500.
    res.status(500).json({ error: "Une erreur est survenue sur le serveur lors de la vérification 2FA." });
  }
});

// --- ROUTE SÉCURISÉE POUR DEMANDER LA RÉINITIALISATION DE MOT DE PASSE ---
router.post("/forgot-password", async (req, res) => {
  const { email } = req.body;
  if (!email) { return res.status(400).json({ error: "L'adresse email est requise." }); }

  try {
    // Cherche l'utilisateur par email.
    const userResult = await pool.query("SELECT id FROM users WHERE email = $1", [email]);

    // Vérifie si l'utilisateur existe.
    if (userResult.rows.length > 0) {
      const user = userResult.rows[0];
      // 1. Génère un token aléatoire sécurisé (pour le lien email).
      const token = crypto.randomBytes(32).toString("hex");
      // 2. Hache ce token pour le stockage en base de données.
      const hashedToken = await bcrypt.hash(token, 10);
      // 3. Définit l'expiration (1 heure).
      const expiration = new Date(Date.now() + 3600000);

      // 4. Met à jour l'utilisateur avec le token HACHÉ et l'expiration.
      await pool.query(
        "UPDATE users SET reset_token = $1, reset_token_expiration = $2 WHERE id = $3",
        [hashedToken, expiration, user.id] // Stocke le HASH
      );

      // 5. Construit le lien avec le token EN CLAIR.
      const resetLink = `http://localhost:5173/reset-password/${token}`; // Utilise le token EN CLAIR

      // 6. Prépare l'email pour SendGrid
      const msg = {
        to: email, // L'email du destinataire (celui de req.body)
        
        // !!!!!!! ACTION REQUISE !!!!!!!
        // REMPLACE CET EMAIL PAR TON "SENDER" VÉRIFIÉ SUR SENDGRID
        from: 'supp.vestora@gmail.com', 
        // !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!

        subject: "Réinitialisation de votre mot de passe Vestora",
        text: `Bonjour,\n\nCliquez sur ce lien pour réinitialiser : ${resetLink}\n\nCe lien expirera dans une heure.\n\nL'équipe Vestora`,
        html: `<p>Bonjour,</p><p>Cliquez sur ce lien pour réinitialiser : <a href="${resetLink}">${resetLink}</a></p><p>Ce lien expirera dans une heure.</p><p>L'équipe Vestora</p>`,
      };

      // 7. Envoie l'email avec SendGrid
      try {
        await sgMail.send(msg); // <--- On utilise sgMail
        console.log(`Email de réinitialisation (SendGrid) envoyé à ${email}.`);
      } catch (emailError) {
        // Affiche l'erreur détaillée de SendGrid
        console.error(`ERREUR: Échec de l'envoi de l'email (SendGrid) à ${email}:`);
        if (emailError.response) {
          console.error(emailError.response.body);
        } else {
          console.error(emailError);
        }
        // On continue quand même pour renvoyer le message standard (sécurité).
      }
    } else {
      // Si l'utilisateur n'existe PAS, on ne fait rien mais on simule un délai.
      console.log(`Demande de réinitialisation pour email inexistant: ${email}. Aucune action.`);
      await new Promise(resolve => setTimeout(resolve, Math.random() * 500 + 200));
    }

    // 7. Renvoyer TOUJOURS la même réponse de succès pour éviter l'énumération.
    res.json({ message: "Si un compte est associé à cet email, un lien de réinitialisation a été envoyé." });

  } catch (err) {
    console.error("Erreur Toplevel /forgot-password:", err);
    // Même en cas d'erreur interne, renvoyer une réponse vague pourrait être envisagé,
    // mais une 500 est acceptable ici si l'erreur est grave (ex: DB down).
    // Cependant, pour maximiser la protection contre l'énumération, on pourrait aussi renvoyer le message standard ici.
    // Pour l'instant, gardons l'erreur 500 pour le débogage.
    res.status(500).json({ error: "Une erreur est survenue sur le serveur." });
  }
});

// --- ROUTE SÉCURISÉE POUR RÉINITIALISER LE MOT DE PASSE AVEC LE TOKEN ---
router.post("/reset-password/:token", async (req, res) => {
  // Récupère le token EN CLAIR depuis les paramètres de l'URL.
  const { token } = req.params;
  // Récupère le nouveau mot de passe depuis le corps de la requête.
  const { newPassword } = req.body;

  // Valide la présence et la robustesse du nouveau mot de passe.
  if (!newPassword) { return res.status(400).json({ error: "Le nouveau mot de passe est requis." }); }
  const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{12,}$/;
  if (!passwordRegex.test(newPassword)) { return res.status(400).json({ error: "Le nouveau mot de passe est trop faible." }); }

  // Démarre le bloc try...catch.
  try {
    // --- Vérification Sécurisée du Token (Comparaison de Hashs) ---
    // 1. Récupère tous les utilisateurs qui ont un token de réinitialisation non expiré.
    const potentialUsers = await pool.query(
      "SELECT id, reset_token FROM users WHERE reset_token IS NOT NULL AND reset_token_expiration > NOW()"
    );

    let userFound = null;
    // 2. Boucle sur ces utilisateurs potentiels.
    for (const potentialUser of potentialUsers.rows) {
      // 3. Pour chaque utilisateur, compare le token reçu (en clair) avec le HASH stocké.
      const isTokenValid = await bcrypt.compare(token, potentialUser.reset_token);
      // Si la comparaison réussit...
      if (isTokenValid) {
        // ...on a trouvé le bon utilisateur !
        userFound = potentialUser;
        // On arrête la boucle.
        break;
      }
    }

    // Si aucun utilisateur correspondant n'a été trouvé après la boucle...
    if (!userFound) {
      // ...le token est invalide ou expiré. On renvoie une erreur 400.
      return res.status(400).json({ error: "Le lien de réinitialisation est invalide ou a expiré." });
    }
    // --- Fin de la Vérification Sécurisée ---

    // 4. Hache le nouveau mot de passe fourni.
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    // 5. Met à jour le mot de passe de l'utilisateur trouvé et efface les champs de réinitialisation.
    await pool.query(
      "UPDATE users SET password = $1, reset_token = NULL, reset_token_expiration = NULL WHERE id = $2",
      [hashedPassword, userFound.id]
    );

    // 6. Renvoie une réponse de succès.
    res.json({ message: "Votre mot de passe a été réinitialisé avec succès." });

  // Gestion des erreurs générales.
  } catch (err) {
    console.error("Erreur lors de la réinitialisation (/reset-password):", err);
    res.status(500).json({ error: "Une erreur est survenue sur le serveur." });
  }
});

// --- ROUTE DE DÉCONNEXION ---
// Définit une route pour gérer les requêtes POST sur '/logout'.
// Applique le middleware 'authMiddleware' : seul un utilisateur connecté peut se déconnecter.
router.post("/logout", authMiddleware, (req, res) => {
  // Pour les JWT stateless (sans état), l'action principale de déconnexion
  // (supprimer le token) se fait côté client (dans le frontend).
  // Cette route backend sert simplement à accuser réception de la demande.

  // Dans des systèmes plus complexes (non-MVP), on pourrait ajouter ici
  // le token à une "blacklist" pour l'invalider immédiatement.

  // Renvoie une réponse de succès 200 (OK) indiquant que la demande est prise en compte.
  res.status(200).json({ message: "Déconnexion réussie." });
}); // Fin de la route /logout

// --- PARTIE 7 : EXPORTATION ---
// Exporte l'objet 'router' pour qu'il puisse être importé et utilisé par 'index.js'.
module.exports = router;
