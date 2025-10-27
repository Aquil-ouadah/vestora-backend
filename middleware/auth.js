// On importe le module jsonwebtoken pour pouvoir vérifier les tokens.
const jwt = require('jsonwebtoken');

// On exporte directement la fonction middleware.
// Un middleware Express prend toujours 3 arguments : req, res, et next.
module.exports = (req, res, next) => {
  // On utilise un bloc try...catch pour gérer les erreurs potentielles (token manquant, invalide...).
  try {
    // On récupère le token JWT depuis l'en-tête "Authorization" de la requête entrante.
    // Conventionnellement, le token est envoyé sous la forme "Bearer VOTRE_TOKEN".
    // On utilise .split(' ')[1] pour extraire uniquement la partie token après l'espace.
    const token = req.headers.authorization.split(' ')[1];

    // On vérifie la validité du token avec jwt.verify().
    // On lui donne le token reçu, et notre clé secrète (JWT_SECRET du fichier .env).
    // Si le token est invalide (expiré, signature incorrecte...), jwt.verify() lèvera une erreur,
    // ce qui nous enverra directement dans le bloc catch.
    const decodedToken = jwt.verify(token, process.env.JWT_SECRET);

    // -- Modification ici --
    // Au lieu de stocker juste l'ID, on stocke tout le contenu décodé du token (le payload).
    // Cela nous permettra d'accéder à userId, email, et à notre futur flag 'is2faPending'.
    req.auth = decodedToken;

    // Si tout s'est bien passé, on appelle la fonction "next()".
    // "next()" dit à Express : "Le contrôle est terminé, tu peux passer à la fonction suivante."
	next();

  // Si une erreur s'est produite dans le bloc try (token manquant, invalide, etc.)...
  } catch(error) {
    // ... on renvoie une réponse d'erreur 401 (Unauthorized) au client.
    res.status(401).json({ error: "Requête non authentifiée !" });
  }
};

