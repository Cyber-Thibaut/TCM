# Installer le bot sur un Raspberry Pi

Guide pas à pas, de la carte SD jusqu'au bot qui démarre tout seul. Testé sur le papier pour Raspberry Pi OS 64 bits (Debian 12 « Bookworm »).

## 0. Matériel et choix de l'OS
- **Pi 4 ou Pi 5 avec 2 Go de RAM au minimum** (4 Go recommandé). Le navigateur qui dessine les panneaux consomme environ 400 à 500 Mo quand il travaille. Un Pi 3 ou un Pi Zero est trop juste.
- Carte SD de 16 Go ou plus (une carte « endurance » ou un SSD USB dure plus longtemps).
- Câble réseau de préférence au Wi-Fi : le bot doit rester connecté 24 h/24.
- **Il faut un OS 64 bits** (`aarch64`). Dans *Raspberry Pi Imager* : *Raspberry Pi OS (64-bit)*, version **Lite** (sans bureau) suffisante. Dans les réglages avancés de l'Imager, définissez le nom d'hôte, un utilisateur, votre clé SSH ou un mot de passe, le Wi-Fi si besoin et le fuseau `Europe/Paris`.

Vérifiez après connexion SSH :
```bash
uname -m            # doit afficher aarch64
cat /etc/os-release | grep PRETTY
```

## 1. Mise à jour du système
```bash
sudo apt update && sudo apt full-upgrade -y
sudo timedatectl set-timezone Europe/Paris
sudo apt install -y git curl ca-certificates
```

## 2. Node.js 20 ou plus
Les paquets `nodejs` de Debian sont trop anciens. Utilisez NodeSource :
```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v   # v22.x
```
(Node 20 convient aussi : remplacez `setup_22.x` par `setup_20.x`.)

## 3. Chromium
Sur Raspberry Pi, le plus fiable est d'utiliser le Chromium du système plutôt que celui que Playwright télécharge :
```bash
sudo apt install -y chromium fonts-liberation fonts-noto-color-emoji
chromium --version
```
Sur Raspberry Pi OS le programme s'appelle `chromium` ; sur Debian et Ubuntu, `chromium` ou `chromium-browser` selon la version. Notez le chemin exact : `which chromium` (en général `/usr/bin/chromium`).

## 4. Récupérer le bot
```bash
cd ~
git clone https://github.com/Cyber-Thibaut/TCM.git
cd TCM
git checkout beta        # tant que le bot n'est pas sur main
cd discord-bot
```

## 5. Installer les dépendances (sans télécharger un second Chromium)
```bash
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install
```

## 6. Créer l'application Discord
1. <https://discord.com/developers/applications> → **New Application**.
2. Onglet **Bot** → **Reset Token** → copiez le token (il ne s'affiche qu'une fois).
3. Onglet **General Information** → copiez l'**Application ID**.
4. **OAuth2 → URL Generator** : cases `bot` et `applications.commands`, puis permissions *Send Messages*, *Embed Links*, *Attach Files*. Ouvrez l'URL générée pour inviter le bot sur votre serveur.
5. Aucun *intent* privilégié à activer.
6. Pour l'identifiant de serveur : Discord → Paramètres → Avancés → *Mode développeur*, puis clic droit sur votre serveur → *Copier l'identifiant*.

## 7. Configurer `.env`
```bash
cp .env.example .env
nano .env
```
À renseigner :
```ini
DISCORD_TOKEN=...            # token du bot
DISCORD_CLIENT_ID=...        # Application ID
DISCORD_GUILD_ID=...         # id de votre serveur : commandes disponibles tout de suite

COMPANY_1_NAME=Arverne
COMPANY_1_KEY=...            # clé API Train Empire de la société
COMPANY_2_NAME=...           # sociétés des amis
COMPANY_2_KEY=...

CHROMIUM_PATH=/usr/bin/chromium
```
Protégez le fichier (il contient vos clés) : `chmod 600 .env`. Il est ignoré par git et ne doit jamais être publié.

Pour tester sans clés : `DEMO=1`.

## 8. Vérifier avant de lancer en service
```bash
npm test          # 3 tests du moteur d'itinéraires
npm run deploy    # enregistre les commandes slash sur Discord
node src/index.js
```
Le terminal doit afficher `Connecté en tant que …`. Dans Discord, essayez `/compagnies` (état des API), puis `/gare` et `/itineraire`. Arrêtez avec `Ctrl+C`.

`npm run deploy` n'est à refaire que lorsque la liste ou les options des commandes changent (pas à chaque redémarrage).

## 9. Lancer en permanence

### Option A : service systemd (recommandée, rien à installer)
```bash
sudo nano /etc/systemd/system/tcm-bot.service
```
Contenu (remplacez `pi` par votre utilisateur) :
```ini
[Unit]
Description=Bot Discord des compagnies
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=pi
WorkingDirectory=/home/pi/TCM/discord-bot
ExecStart=/usr/bin/node src/index.js
Restart=always
RestartSec=10
Environment=NODE_ENV=production
# Garde-fous si le Pi fait tourner d'autres services (Jarvis…)
MemoryHigh=700M
MemoryMax=900M
Nice=5

[Install]
WantedBy=multi-user.target
```
Puis :
```bash
sudo systemctl daemon-reload
sudo systemctl enable --now tcm-bot
systemctl status tcm-bot          # doit être « active (running) »
journalctl -u tcm-bot -f          # journal en direct (Ctrl+C pour quitter)
```
Il démarre au boot et redémarre seul en cas de plantage.

### Option B : pm2
```bash
sudo npm install -g pm2
cd ~/TCM/discord-bot
pm2 start src/index.js --name tcm-bot
pm2 save
pm2 startup        # copiez-collez la commande sudo qu'il affiche
pm2 logs tcm-bot
```

## 10. Mises à jour
```bash
cd ~/TCM
git pull
cd discord-bot
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install
npm run deploy                    # seulement si des commandes ont changé
sudo systemctl restart tcm-bot    # ou : pm2 restart tcm-bot
```
Si `git pull` se plaint de modifications locales, ne touchez pas à `.env` (non suivi) ; ailleurs, `git stash` puis `git pull`.

## 11. Dépannage
| Symptôme | Piste |
|---|---|
| `Executable doesn't exist` au premier `/gare` | `CHROMIUM_PATH` absent ou faux : `which chromium`, puis corrigez `.env` et redémarrez. |
| Panneau sans texte ou avec des carrés | `sudo apt install fonts-liberation fonts-noto`. |
| `Failed to launch … sandbox` ou plantage de Chromium | Le bot lance déjà Chromium avec `--no-sandbox` ; vérifiez la RAM (`free -h`) et ajoutez du swap (ci-dessous). |
| `/gare` répond « L'application ne répond plus » | Trop lent à la première image : réessayez ; vérifiez la charge avec `htop`. |
| Les commandes slash n'apparaissent pas | `DISCORD_GUILD_ID` faux, ou `npm run deploy` non lancé, ou bot invité sans le scope `applications.commands`. |
| `/compagnies` affiche 🔴 pour une société | Clé API fausse ou périmée, ou API Train Empire momentanément en panne. |
| `Used disallowed intents` | Ne cochez aucun intent privilégié ; le bot n'en utilise pas. |

Swap supplémentaire sur un Pi à 2 Go (1 Go de plus), sur Raspberry Pi OS « Bookworm » (les versions « Trixie » gèrent le swap autrement : `rpi-swap`/zram, voir la doc officielle) :
```bash
sudo dphys-swapfile swapoff
sudo sed -i 's/^CONF_SWAPSIZE=.*/CONF_SWAPSIZE=1024/' /etc/dphys-swapfile
sudo dphys-swapfile setup && sudo dphys-swapfile swapon
```

## 12. Cohabiter avec d'autres services (Jarvis…)
- Le bot n'ouvre qu'un port, `127.0.0.1:7455`, joignable depuis le Pi seulement et protégé par un jeton : c'est par là que Jarvis lit qui est en vocal et envoie un message (`JARVIS=0` dans `.env` pour le couper, `JARVIS_PORT` pour en changer).
- Il n'utilise ni le port série ni le GPIO : un Arduino branché en USB pour un autre programme n'est pas concerné.
- Le poste qui compte est la RAM : Node ~80 Mo au repos, plus Chromium ~400 à 500 Mo pendant les captures. Chromium est refermé après `CHROMIUM_IDLE_SECONDS` (5 min par défaut) sans `/gare` ni `/spot`.
- Les lignes `MemoryHigh`/`MemoryMax`/`Nice` du service (section 9) empêchent le bot de priver les autres services de mémoire ou de processeur. Sur un Pi 2 Go qui fait aussi tourner Jarvis, prévoyez le swap ci-dessus.
- Un service systemd distinct par programme (`tcm-bot`, `jarvis`…) : chacun redémarre et se consulte séparément (`journalctl -u …`).

## 13. Bonnes pratiques
- Coupez l'accès SSH par mot de passe et gardez la clé ; ne redirigez aucun port du routeur : le bot **sort** vers Discord, il n'a rien à recevoir.
- Faites une copie de `.env` dans un endroit sûr : c'est la seule chose qu'on ne retrouve pas dans git.
- Régénérez le token Discord (*Reset Token*) si vous pensez qu'il a fuité.
