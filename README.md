# TEKA — démonstration uniquement
Node 22. npm ci puis npx vercel dev. Pour la vitrine seule : python3 -m http.server 8000 -d public.
Créer une base Neon de test, exécuter schema.sql dans SQL Editor. Importer le dépôt privé dans Vercel (Other, sortie public), définir DATABASE_URL côté serveur uniquement avec une connexion Neon limitée à SELECT sur demo_products. Redéployer et vérifier /api/catalog et la mention Catalogue connecté. Sans connexion les exemples locaux restent visibles. Photos de démonstration Unsplash. Ne pas exploiter en production : numéro saisi par le testeur, change fictif, aucun enregistrement de commande.
Local : mkdir -p .local && npm ci && npm run dev (port 8084, PostgreSQL embarqué PGlite, données recréées par schema.sql).
