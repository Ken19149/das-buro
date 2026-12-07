# Kranbooking – drift af systemet

Denne vejledning er til den, der sætter bookingsystemet op og holder det kørende. Den daglige
brug på havnekontoret står i **personalets vejledning**. Udvikling og teknik står i
[README.md](README.md) (engelsk).

Du skal kunne åbne en terminal og kopiere kommandoer. Du skal ikke kunne programmere.

- [Sådan hænger det sammen](#sådan-hænger-det-sammen)
- [Opsætning](#opsætning): [1 konti](#trin-1-opret-marinaens-egne-konti) · [2 tunnel](#trin-2-cloudflare-tunnel) · [3 server](#trin-3-gør-serveren-klar) · [4 installér](#trin-4-installér-systemet) · [5 hjemmesiden](#trin-5-første-systemansvarlige-og-nøglerne) · [6 prøv alt](#trin-6-prøv-alt-før-åbning) · [7 åbn](#trin-7-åbn-for-kunderne)
- [Roller og sikkerhed](#roller-og-sikkerhed)
- [Daglig drift](#daglig-drift)
- [Backup](#backup) og [gendannelse](#gendan-en-backup)
- [Opdatering](#opdatering)
- [Flyt til en ny server](#flyt-til-en-ny-server)
- [Når noget ikke virker](#når-noget-ikke-virker)
- [Nøgler og ændringer](#nøgler-og-ændringer)
- [Persondata](#persondata)

## Sådan hænger det sammen

Alt kører på én Linux-server i Docker. Marinaen ejer serveren og alle konti.

| Del | Hvad den gør | Hvem ejer den |
|---|---|---|
| Server | Kører hjemmesiden, systemet og databasen | Marinaen |
| Cloudflare | Adressen på siden, sikker forbindelse (https) og tunnel til serveren | Marinaens konto |
| Stripe | MobilePay-betalinger og udbetaling til marinaens bank | Marinaens konto |
| Resend | Sender e-mails til kunder og personale | Marinaens konto |

Serveren har ingen åbne døre mod internettet. Den ringer selv op til Cloudflare gennem en tunnel.
Kort- og MobilePay-oplysninger kommer aldrig ind på serveren.

**Tid:** hjemmesiden viser altid dansk tid (med sommertid), uanset hvor serveren står, og hvad
uret på ens computer er sat til. Serverens egen tidszone skal ikke indstilles. Telefonen med
login-appen skal blot have automatisk tid slået til.

## Opsætning

Regn med en halv dag, plus ventetid på at Stripe godkender marinaen.

### Trin 1: Opret marinaens egne konti

Brug en fælles e-mail, som marinaen ejer (f.eks. kontoret), ikke en medarbejders private. Slå
totrinslogin til alle steder, og gem adgangskoder i en adgangskodemanager.

| Konto | Opret på | Bemærk |
|---|---|---|
| Server | F.eks. Hetzner, eller en maskine på havnen | Ubuntu 24.04 eller Debian 13, mindst 4 GB RAM og 40 GB disk, placeret i EU |
| Cloudflare | cloudflare.com | Gratis plan er nok |
| Stripe | stripe.com | Kræver CVR-nummer, bankkonto og ID på en tegningsberettiget. Vælg **Danmark** |
| Resend | resend.com | Den gratis plan har en grænse for e-mails pr. dag. Se prisen på resend.com, og vælg en betalt plan i højsæsonen, hvis I sender flere |

**Domæne i Cloudflare:** Systemet skal bruge en adresse, f.eks. `kran.holbækmarina.dk`. Det kræver,
at domænets navneservere peger på Cloudflare. Vælg én af to:

- **Et nyt domæne kun til booking** (enklest, påvirker ikke jeres hjemmeside og mail).
- **Jeres nuværende domæne.** I Cloudflare: **Add a domain** → kopiér alle nuværende DNS-poster
  (især mail: MX og TXT) → skift navneservere hos jeres udbyder. Få den, der passer hjemmesiden,
  til at gøre det. Mangler en mailpost, holder jeres mail op med at virke.

**Æ, ø og å i adressen:** systemet skal have den tekniske form. `holbækmarina.dk` skrives
`xn--holbkmarina-d9a.dk`. Adressen bliver altså `https://kran.xn--holbkmarina-d9a.dk`. Kunderne kan
stadig skrive den med æ.

### Trin 2: Cloudflare-tunnel

Det er den eneste nøgle, serveren skal have. Resten indtastes på hjemmesiden i trin 5. Menuerne kan
skifte navn med tiden.

1. Åbn **Networking → Tunnels** → **Create a tunnel**. Kald den `kranbooking`.
2. Vælg **Docker**. Kopiér kun den lange tekst efter `--token` (begynder med `ey`). Det er
   **tunnel-nøglen**. Du skal ikke køre kommandoen.
3. Tilføj en rute (**Published application**): din adresse (f.eks. `kran` + domænet), og som
   service `http://web:80`. Skriv præcis `web`.
4. Valgfrit: domænet → **Rules → Settings → Managed Transforms** → slå **Add visitor location
   headers** til. Så viser Historik også by ved login. Findes valget ikke på jeres plan, virker
   alt andet stadig.

Gør samtidig dette klar til trin 5 (det tager tid at blive godkendt):

- **Resend:** **Domains → Add domain** (jeres domæne eller et underdomæne som `mail.eksempel.dk`).
  Læg de viste DNS-poster ind i Cloudflare (der er en knap). De skal stå som **DNS only** (grå
  sky). Vent til domænet er **Verified**.
- **Stripe:** gør marinaens oplysninger færdige, så kontoen kan modtage rigtige betalinger. Slå
  **MobilePay** til under **Settings → Payment methods** (MobilePay har et månedligt gebyr for
  danske virksomheder, se stripe.com).

### Trin 3: Gør serveren klar

Log ind på serveren (udbyderen viser hvordan, typisk `ssh root@IP-ADRESSE`). Kopiér én linje ad
gangen:

```bash
apt update && apt upgrade -y
apt install -y curl git openssl unattended-upgrades ufw
curl -fsSL https://get.docker.com | sh
adduser --disabled-password --gecos "" marina
usermod -aG docker marina
ufw allow OpenSSH && ufw --force enable
timedatectl set-timezone Europe/Copenhagen
```

Kontrollér: `docker compose version` skal vise et versionsnummer. (Glemmer du Docker, tilbyder
`./setup.sh` at installere det.) `unattended-upgrades` installerer sikkerhedsopdateringer af
serveren af sig selv.

### Trin 4: Installér systemet

1. Hent systemet til serveren som brugeren `marina`. Enten fra git:

   ```bash
   su - marina
   git clone ADRESSE-PÅ-REPOSITORY marina
   cd marina
   ```

   eller fra en pakke (`marina-….tar.gz`) fra udvikleren. Fra din egen computer:
   `scp marina-*.tar.gz root@IP-ADRESSE:/home/marina/`, og på serveren:

   ```bash
   chown marina: /home/marina/marina-*.tar.gz
   su - marina
   tar -xzf marina-*.tar.gz && rm marina-*.tar.gz
   cd marina
   ```

2. Kør:

   ```bash
   ./setup.sh
   ```

3. Svar på tre spørgsmål: adressen, din e-mail (du bliver **systemansvarlig**) og tunnel-nøglen
   fra trin 2. Byggeriet tager 5-15 minutter. Går noget galt, så kør `./setup.sh` igen. Svarene er
   gemt.
4. **Gem en kopi af `deploy/production/.env` i adgangskodemanageren.** Uden den kan nøglerne på
   hjemmesiden og login med app ikke bruges efter en flytning til en ny server.

Systemet starter nu af sig selv, også efter genstart af serveren, og går en del ned eller holder op med at svare, starter den igen af sig selv (efter cirka 2 minutter). Intet opdaterer sig selv: systemet skifter kun version, når I kører `./marina.sh opdater`.

> Alle kommandoer herunder køres som brugeren `marina` i mappen `marina`:
> `su - marina`, derefter `cd marina`.

### Trin 5: Første systemansvarlige og nøglerne

1. Åbn bookingsiden, og opret en konto med den e-mail, du skrev i trin 4. Bekræft med linket i
   e-mailen. Kontoen er nu **systemansvarlig**.

   > E-mails kan først sendes, når Resend er sat op (punkt 3). Indtil da står linket i loggen:
   > `./marina.sh log server` (kig efter `verify-email`).

2. **Min konto → Login med app:** sæt en godkendelses-app op (f.eks. Google eller Microsoft
   Authenticator), og gem reservekoderne. Systemsiden kræver det.
3. **Havnekontor → System.** Skriv en kode fra appen øverst. Derefter:
   - **Betaling (Stripe):** Stripe → **Developers → API keys** → kopiér **Secret key**
     (`sk_live_…`), indsæt, tryk **Gem og forbind**. Systemet opretter selv forbindelsen
     (webhook), så Stripe kan sige til, når der er betalt, og tjekker MobilePay.
   - **E-mail (Resend):** Resend → **API Keys → Create** (adgang **Sending access**) → indsæt
     nøglen (`re_…`).
   - **Afsender:** f.eks. `booking@eksempel.dk` på det domæne, der er Verified i Resend. Tryk
     **Send en test-e-mail til mig**.
4. Kør `./marina.sh tjek` på serveren. Alle linjer skal være **OK** eller **OBS**.
5. Giv personalet roller: de opretter en almindelig konto, og du vælger rollen på deres side under
   **Brugere**. Se [Roller og sikkerhed](#roller-og-sikkerhed). Sørg for mindst **to**
   systemansvarlige, så I ikke er låst ude, hvis én mister sin telefon.

> Vil I prøve uden rigtige penge, så indsæt Stripes testnøgle (`sk_test_`) først, og skift til
> `sk_live_` før åbning. Siden viser tydeligt **TESTNØGLE**.

### Trin 6: Prøv alt før åbning

- [ ] **Priser og regler**, **Kraner** og **Ugeskema** er rigtige (marinaens tal er lagt ind)
- [ ] Medlemmer er oprettet (under **Brugere**; der er ingen import af en hel liste)
- [ ] Mindst to systemansvarlige med login med app
- [ ] En kundekonto kan oprettes, og e-mailen kommer frem (kig også i spam)
- [ ] En gratis booking kan laves og aflyses
- [ ] En **betalt** booking med MobilePay bliver **bekræftet** af sig selv. Aflys den som
      administrator bagefter, og se at pengene refunderes i Stripe
- [ ] Siden virker på telefon og iPad
- [ ] `./marina.sh tjek` viser ingen FEJL
- [ ] En backup er hentet ned og gendannet på prøve (se [Gendan en backup](#gendan-en-backup))
- [ ] Privatlivspolitik og aftaler er på plads (se [Persondata](#persondata))

Slet prøvekontiene bagefter.

### Trin 7: Åbn for kunderne

1. Siden er skjult for Google, til du åbner den. Ret i `deploy/production/.env`:
   `ALLOW_SEARCH_ENGINES=true`, og kør `./marina.sh byg`.
2. Sæt et link til bookingsiden på marinaens hjemmeside.
3. Sæt gratis overvågning op (f.eks. uptimerobot.com) på `https://DIN-ADRESSE/api/auth/me`, så I
   får besked, hvis siden er nede.

## Roller og sikkerhed

Hver bruger har én rolle. Hele oversigten står på hjemmesiden under **Havnekontor → Roller og
rettigheder**. Den viser præcis det, systemet håndhæver.

| Rolle | Kan |
|---|---|
| Kunde | Booke og betale for egne både |
| Kranfører | Dagsoversigten: markere løft udført eller udeblevet, skrive noter |
| Kontor | Alt det daglige: bookinger, kunder, medlemskaber, priser, kraner, ugeskema, tekster. Kan gøre en bruger til kranfører |
| Systemansvarlig | Desuden: give og fjerne rollerne kontor og systemansvarlig, nøgler til Stripe og e-mail, backups og gendannelse |

Så én person på kontoret ikke ved et uheld kan ødelægge systemet:

- Kontoret kan ikke se nøglerne, gendanne backups eller gøre nogen til administrator.
- Systemansvarlige skal skrive en kode fra deres godkendelses-app, før de ændrer roller, nøgler
  eller backups. En stjålet adgangskode er ikke nok.
- Alle systemansvarlige får en e-mail om hver af disse ændringer, og de står i **Historik**
  (vælg **System og sikkerhed**).
- Den sidste systemansvarlige kan ikke fjernes, og ingen kan ændre sin egen rolle.
- Før en gendannelse tager systemet altid en backup af de nuværende data.

**Mistet telefon og reservekoder:** en anden systemansvarlig trykker **Nulstil login med app** på
personens side under **Brugere** (kontoret kan gøre det for kranførere). Personen får en e-mail og
godkender login via e-mail, til appen er sat op igen. Er der ingen anden, der kan komme ind, så kør
på serveren:

```bash
./marina.sh nulstil-app e-mail@eksempel.dk       # slå login med app fra
./marina.sh systemansvarlig e-mail@eksempel.dk   # gør en konto systemansvarlig
```

Den, der har adgang til serveren, kan alt. Giv kun få personer den adgang.

## Daglig drift

Systemet passer sig selv. Priser, åbningstider, kraner, tekster og personale styres på
hjemmesiden, nøgler og backups under **System**.

Går systemet ned, starter det selv igen. Holder serveren op med at svare uden at gå ned, genstarter
en vagthund (watchdog) den efter cirka 2 minutter. Efter en genstart af hele serveren starter alt
af sig selv.

Hver kommando har også et engelsk navn (i parentes). `./marina.sh hjaelp` (`help`) viser dem alle.

| Kommando | Hvad den gør |
|---|---|
| `./marina.sh tjek` (`check`) | Undersøger alt og siger, hvad der er galt. Gør ingen skade |
| `./marina.sh status` | Viser, hvad der kører |
| `./marina.sh log` | Viser loggen. Stop med Ctrl+C. `log server` viser kun én del |
| `./marina.sh start` / `stop` | Starter eller stopper. Data bevares |
| `./marina.sh backup` | Tager en backup nu (det kan også gøres under **System**) |
| `./marina.sh gendan FIL` (`restore`) | Erstatter alle data med en backup (det kan også gøres under **System**) |
| `./marina.sh opdater [PAKKE]` (`update`) | Installerer en ny version |
| `./marina.sh byg` (`build`) | Bygger igen efter ændring af adresse eller søgemaskiner |
| `./marina.sh nulstil-app E-MAIL` (`reset-app`) | Slår login med app fra for én konto |
| `./marina.sh systemansvarlig E-MAIL` (`make-owner`) | Gør en konto systemansvarlig |
| `./setup.sh` (`./marina.sh opsaet` / `setup`) | Første opsætning |

| Hvornår | Gør |
|---|---|
| Hver uge | `./marina.sh tjek` |
| Hver måned | Opdatér serveren som root: `apt update && apt upgrade -y && reboot`. Kør `./marina.sh tjek` bagefter |
| Hver 3. måned | Gendan en backup på prøve |
| Før hver sæson | Tjek priser, sæsoner og åbningstider. Lav en prøvebooking |
| Hvert år | Forny domænet. Gennemgå **Roller og rettigheder**: hvem er kontor og systemansvarlig? Tjek, at betalingskort hos udbyderne ikke er udløbet |

Alle dele kører i en fast, afprøvet version, og intet opdaterer sig selv. Nye udgaver af database,
webserver og tunnel kommer med en ny version af systemet ([Opdatering](#opdatering)). Ret **aldrig**
selv versionsnumrene i `compose.yml` eller `Dockerfile`: et højere hovednummer for PostgreSQL (18)
kan ikke åbne databasen.

## Backup

Hver nat kl. 03.30 gemmes en backup i mappen `backups/`. Under **Havnekontor → System → Backup**
kan systemansvarlige se dem, tage en ny, hente en ned og gendanne. Den slettes efter 30 dage
(`BACKUP_KEEP_DAYS`). Backups lavet i hånden eller før en opdatering slettes ikke. Slet dem selv, når
de ikke længere skal bruges: de indeholder persondata.

**En backup på samme server er ikke nok.** Vælg mindst én:

**A. Automatisk kopi i Cloudflare R2 (anbefales).** Kopien krypteres, før den forlader serveren.

1. Cloudflare → **R2** → **Create bucket**, placering **EU**. Kald den `marina-backup`.
2. **Manage API tokens → Create**: **Object Read & Write**, kun denne bucket. Kopiér
   *Access Key ID*, *Secret Access Key* og *endpoint* (EU-adressen, `https://….eu.r2.cloudflarestorage.com`).
3. Lav en lang adgangskode, og **gem den i adgangskodemanageren**. Uden den kan kopien ikke åbnes.
4. Skriv i `deploy/production/.env`:

   ```
   OFFSITE_ENDPOINT=https://….eu.r2.cloudflarestorage.com
   OFFSITE_BUCKET=marina-backup
   OFFSITE_KEY_ID=…
   OFFSITE_SECRET=…
   OFFSITE_PASSWORD=…
   ```

5. Kør `./marina.sh start`, derefter `./marina.sh backup`. Der skal stå **Offsite:** og et filnavn.

**B. Hent selv** en backup ned til en computer på kontoret, f.eks. hver uge: **System → Backup →
Hent**. Eller med `scp -r root@IP-ADRESSE:/home/marina/marina/backups ./marina-backup`. Gem den et
sikkert sted: den indeholder persondata.

En backup er kun komplet sammen med `.env`-filen, der ligger i adgangskodemanageren.

### Gendan en backup

**På hjemmesiden:** **System → Backup**, skriv en kode fra appen, tryk **Gendan** ved den ønskede
backup, og skriv `GENDAN`. Systemet tager først en backup af de nuværende data (vises som **Før en
gendannelse**), gendanner og starter igen efter et minut. Alle skal måske logge ind igen. En backup
fra en nyere version af systemet bliver afvist.

**På serveren:**

```bash
./marina.sh gendan                    # viser de seneste backups
./marina.sh gendan backups/FIL.dump
```

Begge steder erstattes alle nuværende data, og de gemmes først som `marina-foer-gendan-….dump`.
Filer fra R2 (`.dump.enc`) bruges på serveren: hent filen, læg den i `backups/`, og gendan den.

Efter en gendannelse mangler alt, der skete efter backuppen. Se betalinger i Stripe for at finde
bookinger, der skal laves igen.

**Prøv på en anden maskine**, ikke på den rigtige: sæt systemet op med tom tunnel-nøgle, og gendan
filen dér med `./marina.sh gendan`. Tom tunnel-nøgle betyder, at ingen kan se siden. Bruger I ikke
den rigtige `.env`, kan nøglerne fra backuppen ikke læses, så der sendes ingen e-mails og tages
ingen betalinger fra prøven. Det er meningen.

## Opdatering

En ny version kommer som en pakke (`marina-….tar.gz`) fra den, der udvikler systemet.

1. Læg pakken på serveren, som i trin 4.
2. Kør:

   ```bash
   ./marina.sh opdater ~/marina-….tar.gz
   ```

3. Kør `./marina.sh tjek`.

Den gamle version kører, mens den nye bygges. Derefter er siden nede i ca. 1 minut. Der tages en
backup først. Virker den nye version ikke, går scriptet selv tilbage til den gamle, med alle data.
Opdatér uden for travle tider.

Indstillinger (`.env`), data og backups røres ikke. Er koden rettet på serveren, forsvinder
rettelserne.

## Flyt til en ny server

1. Gamle server: **System → Backup → Tag backup nu** og **Hent** (eller `./marina.sh backup`, og
   kopiér filen fra `backups/`). Kopiér også `deploy/production/.env` (eller tag den fra
   adgangskodemanageren). Stop derefter: `./marina.sh stop`.
2. Nye server: trin 3, og hent systemet som i trin 4.
3. Læg `.env` i `deploy/production/`, og kør `./setup.sh` (bruger de gamle svar, ingen spørgsmål).
4. Gendan backuppen: log ind og vælg **System → Backup → Læg en backup op**, derefter **Gendan**.
   Eller læg filen i `backups/`, og kør `./marina.sh gendan backups/FIL.dump`. Kør til sidst
   `./marina.sh tjek`.

Med den gamle `.env` virker alt som før: nøglerne på hjemmesiden, login med app og alle logins.
Uden den: kør `./setup.sh` med nye svar, gendan, og indtast nøglerne under **System** igen.
Personale med login med app skal have det nulstillet (`./marina.sh nulstil-app E-MAIL`).

Cloudflare, Stripe og Resend skal ikke ændres. Start aldrig den gamle server igen: to systemer på
samme tunnel blander kunderne.

## Når noget ikke virker

Kør altid først `./marina.sh tjek`.

| Problem | Gør |
|---|---|
| Siden kan ikke åbnes, men `tjek` siger, at systemet svarer | Cloudflare: `./marina.sh log cloudflared`. Findes tunnelen, og er ruten `http://web:80`? Se også cloudflarestatus.com |
| Siden åbner, men viser ingen data | Vent 2 minutter (vagthunden genstarter selv serveren). Ellers `./marina.sh log server`, derefter `./marina.sh start`. Står der `[watchdog]` i loggen tit, så send loggen til udvikleren |
| Ingen e-mails | **System → Send en test-e-mail til mig** viser fejlen. Se også Resend → **Emails**: er domænet Verified, og er dagens grænse nået? Personale med **Login med app** kan stadig logge ind |
| Betalt, men bookingen er ikke bekræftet | Stripe → **Webhooks** → fejlede leveringer → **Resend**. Står der »signature« i loggen, så indsæt Stripe-nøglen igen under **System** (det laver en ny webhook) |
| MobilePay vises ikke | Stripe → **Settings → Payment methods** → MobilePay |
| Administrator kan ikke logge ind | Brug en reservekode, eller få en systemansvarlig til at trykke **Nulstil login med app** på brugersiden. Ingen kan komme ind: `./marina.sh nulstil-app E-MAIL` |
| Ingen er systemansvarlig | `./marina.sh systemansvarlig E-MAIL` |
| Disken er fuld | `docker builder prune -f`, slet gamle filer i `backups/` |
| Opdatering mislykkedes | Den gamle version kører. Gem det, der stod på skærmen, og send det til udvikleren |
| Kun fejl efter genstart af serveren | `./marina.sh start`. Starter Docker ikke: `systemctl start docker` som root |
| Alt er tabt | Ny server, se [Flyt til en ny server](#flyt-til-en-ny-server), med seneste kopi fra R2 |

## Nøgler og ændringer

**Stripe, Resend og afsender** ændres på hjemmesiden under **System** (kræver kode fra appen). De
gemmes krypteret i databasen med en nøgle fra `.env`.

**Fra test til rigtige betalinger:** indsæt `sk_live_`-nøglen under **System → Betaling**.

Resten ligger i `deploy/production/.env` (redigér med `nano deploy/production/.env`):

| Ændring | Gør bagefter |
|---|---|
| Tunnel-nøgle, `ADMIN_EMAILS`, R2, `BACKUP_KEEP_DAYS` | `./marina.sh start` |
| `PUBLIC_URL`, `ALLOW_SEARCH_ENGINES` | `./marina.sh byg` |
| Ny adresse (`PUBLIC_URL`) | Ret også ruten i Cloudflare, og indsæt Stripe-nøglen igen under **System** (laver webhooken til den nye adresse) |
| `DB_PASSWORD`, `JWT_SECRET`, `BACKUP_TOKEN` | Må ikke ændres. Ændres `JWT_SECRET`, logges alle ud, nøglerne under **System** skal indtastes igen, og personalet skal slå login med app til igen |

**Er en nøgle sluppet ud**, så slet den i Stripe, Resend eller Cloudflare, lav en ny og indsæt den
under **System** (tunnel-nøglen i `.env`).

**Skifter personalet**, så skift deres rolle til **Kunde** eller fjern dem under **Brugere**, og
fjern deres adgang i Cloudflare, Stripe, Resend og hos serverudbyderen.

## Persondata

Marinaen er dataansvarlig. Systemet gemmer navn, e-mail, telefon, både, bookinger, medlemskab,
historik og login (tid, IP-adresse, enhed, sted). Login-oplysninger slettes automatisk efter det antal
dage, der står under **Priser og regler** (180). Kunder kan selv slette deres konto.

Før åbning skal marinaen selv:

- skrive en privatlivspolitik og linke til den fra hjemmesiden (systemet har ingen egen side til den)
- have databehandleraftaler med serverudbyderen, Cloudflare, Stripe og Resend (findes på deres sider)
- bestemme, hvem der må se serveren og backups
