# Editeur de configuration YAML (interactive)

Petit utilitaire TypeScript pour éditer un fichier de configuration YAML de manière interactive en terminal, avec validation en temps réel via Zod.

**Fichiers clés**

- [src/edit-config.ts](src/edit-config.ts) : script interactif principal.
- [src/schema.ts](src/schema.ts) : schéma Zod d'exemple et type `Config`.
- [config.example.yaml](config.example.yaml) : fichier d'exemple utilisé pour les tests.
- [package.json](package.json) : scripts et dépendances.

Prérequis

- Node.js 18+ recommandé
- npm (ou pnpm/yarn)

Installation

```bash
npm install
```

Vérifier la compilation TypeScript

```bash
npm run check
```

Lancer l'éditeur interactif

```bash
npm run edit -- config.example.yaml
# ou
npx tsx src/edit-config.ts config.example.yaml
```

Usage

- Le script affiche la liste des clés disponibles (parcours du schéma Zod).
- Choisir une clé par son numéro, saisir la nouvelle valeur.
- La valeur est convertie/coercée selon le type attendu (string, number, boolean, array, object).
- Avant d'écrire, le fichier mis à jour est re-validé contre le schéma Zod; si la validation échoue, la modification est refusée.

Format des saisies courantes

- Chaîne : texte simple.
- Nombre : `123` ou `12.34`.
- Booléen : `true`, `false`, `yes`, `no`, `1`, `0`.
- Tableau : `a,b,c` ou JSON `["a","b"]`.
- Objet complexe : passer du YAML/JSON (par exemple `{ key: value }` ou `{"key":123}`) — utile pour modifier des sous-objets.

Personnaliser le schéma

- Remplacez `ConfigSchema` dans [src/schema.ts](src/schema.ts) par votre schéma réel.
- Le collecteur de champs extrait les chemins selon la forme de l'objet Zod (objet imbriqué).

Notes de développement

- Comportement interactif implémenté avec `readline`.
- Le fichier YAML est manipulé avec la bibliothèque `yaml` (Document API) pour préserver les commentaires/ordres quand possible.

Contribuer

- Propose des améliorations : meilleure édition d'objets/arrays, autocomplétion, historique des modifications.

Si tu veux, j'adapte le schéma à ta configuration réelle ou j'ajoute des raccourcis pour éditer des tableaux/objets plus facilement.
# Editeur-de-Config-JSON-YAML
