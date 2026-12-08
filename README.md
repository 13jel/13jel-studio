# 13jel Studio

App för butiken [13jel](https://13jel.myshopify.com) som automatiserar digital leverans av mönster och gör det enkelt att administrera många mönster samtidigt.

Del av inlämningsuppgift i e-handel, FSU25D, Medieinstitutet. Temat finns i [`13jel-theme`](https://github.com/13jel/13jel-theme), där även kravuppfyllnaden är sammanställd.

**Live:** https://13jel-studio.vercel.app · [Batch](https://13jel-studio.vercel.app/batch) · [Statistik](https://13jel-studio.vercel.app/stats) · [Recensioner](https://13jel-studio.vercel.app/reviews) · [Logg](https://13jel-studio.vercel.app/logs)

## Funktioner

### 1. Automatisk digital leverans
När en order betalas skickar Shopify webhooken `orders/paid`. Appen:

1. verifierar HMAC-signaturen
2. kontrollerar kundens samtycke till digital leverans (orderattribut från varukorgen)
3. skapar en unik licensnyckel per orderrad (`13JEL-XXXX-XXXX-XXXX`)
4. sparar licenserna med nedladdningslänkar i metafältet `custom.licenses` på ordern
5. taggar ordern `licens-skapad`
6. markerar ordern som levererad
7. mejlar kunden licensnycklar och nedladdningsknappar (Resend)

Flödet tål att webhooken skickas flera gånger – inga dubbletter av licenser eller mejl skapas.

### 2. Säker nedladdning
`/download/:licensnyckel` kontrollerar att licensen finns, inte är äldre än 30 dagar och inte har laddats ner mer än 5 gånger. Sedan skapas en signerad länk som gäller i 60 sekunder till filen i en privat Supabase Storage-bucket.

### 3. Färgpalettmotor
Laddar ner mönsterbilden, skalar ner den med `sharp` och grupperar pixlarna med **k-means** för att hitta de fem dominanta färgerna. Varje färg översätts till en färgfamilj (grön, beige, blå …). Resultatet sparas som metafält och används av temat till färgrutor, färgfilter, sök på färgkod och liknande mönster.

Paletten räknas fram **automatiskt** när ett mönster skapas eller får ny bild (webhooks `products/create` och `products/update`). Bildens media-id sparas i `custom.palette_source`, så samma bild räknas aldrig om – varken när bara pris eller titel ändras, eller när appens egen metafältsändring utlöser en ny `products/update`. Batch-verktyget kan fortfarande köras manuellt, t.ex. för att räkna om alla paletter.

### 4. Batch-verktyg – `/batch`
1. **Välj mönster:** tabell med bild, status, pris, taggar och palett. Filtrering och "välj alla synliga".
2. **Välj åtgärd och hur den ska köras:**

   | Åtgärd | Inställningar |
   |---|---|
   | Ändra pris | Licenstyp (alla/Personlig/Kommersiell/Utökad), höj/sänk i % eller kr, sätt fast pris, avrundning (slutar på 9/hela kr/ingen) |
   | Taggar | Lägg till och/eller ta bort – styr även automatiska kollektioner |
   | Kollektion | Lägg till i, ta bort från eller flytta till manuell kollektion |
   | Status | Aktiv, utkast eller arkiverad |
   | Färgpalett | Skriv över befintliga paletter eller inte |

3. **Förhandsgranska:** varje mönster visas med före → efter, eller varför det hoppas över. Inget sparas förrän administratören bekräftar.
4. **Resultat:** sammanfattning och länk till batchen i loggen.

Varje åtgärd är ett objekt i `src/batch/actions.js` med `renderFields`, `parseParams`, `plan` och `execute`. `plan()` används både till förhandsgranskningen och till körningen, så det som visas är exakt det som görs.

### 5. Logg – `/logs`
Allt appen gör loggas i Supabase och visas med filter för källa och status, fritextsök, sidnumrering och före/efter-värden. Alla rader från samma batch-körning delar ett batch-ID och kan visas tillsammans.

| Källa | Händelser |
|---|---|
| `webhook` | `webhook.orders_paid`, `webhook.rejected`, `webhook.failed`, `license.created`, `license.exists`, `order.metafield_set`, `order.tagged`, `order.fulfilled`, `order.fulfill_skipped`, `email.sent`, `email.skipped`, `email.failed`, `palette.auto_extracted`, `palette.auto_skipped`, `palette.auto_failed` |
| `batch` | `batch.started`, `batch.finished`, `price.updated`, `tags.updated`, `collection.updated`, `status.updated`, `palette.extracted` – samt `.skipped` och `.failed` för varje åtgärd |
| `download` | `download.started`, `download.expired`, `download.limit_reached`, `download.not_found`, `download.failed` |
| `review` | `review.requested`, `review.request_failed`, `review.requests_run`, `review.submitted`, `review.approved`, `review.rejected`, `product.reviews_synced` |
| `system` | `email.resent`, `email.resend_failed`, `download.reset`, `download.reset_failed`, `system.test` |

### 6. Statistik – `/stats`
Nyckeltal (ordrar, intäkt, licenser, nedladdningar, andel nedladdade), licenser per typ med intäkt, mest sålda och mest nedladdade mönster, licenser som inte laddats ner efter 2 dagar och de senaste felen. Data hämtas från både Shopify (ordrar) och Supabase (licenser och logg). Period: 7, 30, 90 dagar eller allt. Licenser som inte laddats ner har en knapp för att skicka licensmejlet igen.

### 7. Manuella åtgärder per order
Från loggen och statistiken kan administratören:

- **skicka licensmejlet igen** – vid `email.`-händelser och licenser som inte laddats ner
- **återställa nedladdningsräknaren** – vid `download.limit_reached`, när kunden behöver ladda ner igen

Båda loggas med källan `system` och före- och eftervärden.

### 8. Recensioner – `/reviews`
1. **Förfrågan:** varje morgon (Vercel Cron) får kunder som laddat ner ett mönster för minst 3 dagar sedan ett mejl med en länk per mönster. Förfrågningar kan också skickas manuellt, med möjlighet att hoppa över väntetiden vid test.
2. **Recension:** länken `/review/:licensnyckel` innehåller licensnyckeln, så bara köpare kan recensera – en gång per licens. Kunden anger stjärnor, rubrik, text och namn.
3. **Granskning:** recensionerna hamnar under *Väntar* i `/reviews` och publiceras först när administratören godkänner dem.
4. **Synk:** vid godkännande eller avvisning räknar appen om snittbetyget och skriver `reviews.rating`, `reviews.rating_count` och `custom.reviews` på produkten. Temat visar stjärnor, recensioner och strukturerad data för Google.

## Teknik

Node.js 20+ · Express 5 · Shopify Admin GraphQL API · Supabase (Postgres + Storage) · sharp · Resend · Vercel (inkl. Cron)

## Struktur

```
13jel-studio/
├── docs/
│   └── screenshots/              Skärmdumpar till README
├── scripts/
│   └── register-webhook.js       Registrerar ORDERS_PAID, PRODUCTS_CREATE och PRODUCTS_UPDATE
├── src/
│   ├── batch/
│   │   ├── actions.js            Batchåtgärder: pris, taggar, kollektion, status, palett
│   │   └── run.js                planBatch() och runBatch()
│   ├── routes/
│   │   ├── batch.js              GET /batch, POST /batch/preview, POST /batch/run
│   │   ├── downloads.js          GET /download/:key
│   │   ├── logs.js               GET /logs, GET /api/logs, POST /logs/test
│   │   ├── orders.js             POST /orders/:id/resend-email, POST /orders/:id/reset-downloads
│   │   ├── product-webhooks.js   POST /webhooks/products (automatisk palett)
│   │   ├── reviews-admin.js      GET /reviews, godkänn, avvisa, skicka förfrågningar
│   │   ├── reviews-public.js     GET/POST /review/:key, GET /cron/review-requests
│   │   ├── stats.js              GET /stats
│   │   └── webhooks.js           POST /webhooks/orders-paid
│   ├── views/
│   │   ├── layout.js             Gemensam adminlayout, escapeHtml() och swatches()
│   │   ├── batch-page.js         Välj mönster och åtgärd
│   │   ├── batch-preview-page.js Förhandsgranskning före/efter
│   │   ├── batch-result-page.js  Resultat efter körning
│   │   ├── logs-page.js          Loggtabell med filter, sidnumrering och åtgärdsknappar
│   │   ├── stats-page.js         Nyckeltal, stapeldiagram och att följa upp
│   │   ├── reviews-page.js       Granskning av recensioner och förfrågningar
│   │   ├── review-form-page.js   Publikt recensionsformulär med stjärnor
│   │   └── download-page.js      Publik sida vid fel på nedladdningslänk
│   ├── webhooks/
│   │   └── verify.js             HMAC-verifiering
│   ├── auth.js                   Basic Auth för adminsidor
│   ├── downloads.js              Signerade nedladdningslänkar och gränser
│   ├── email.js                  Licensmejl och recensionsförfrågan via Resend
│   ├── licenses.js               Licensnycklar
│   ├── logger.js                 log() och getLogs()
│   ├── palette.js                Färgextraktion med k-means
│   ├── products.js               Läsa och uppdatera produkter, kollektioner och paletter
│   ├── reviews.js                Förfrågningar, recensioner, granskning och synk till Shopify
│   ├── server.js                 Express-app, publika och skyddade routes
│   ├── shopify.js                GraphQL-klient med token via client credentials grant
│   ├── shopify-orders.js         Metafält, taggar och leverans på ordrar
│   ├── stats.js                  Statistik från Shopify-ordrar, licenser och logg
│   └── supabase.js               Supabase-klient
├── .env.example                  Mall för miljövariabler (utan värden)
├── .gitignore
├── package.json
├── package-lock.json
├── vercel.json                   Cron-jobb för recensionsförfrågningar
└── README.md
```

## Datamodell

### Supabase

**`logs`** – `id`, `created_at`, `source`, `action`, `status`, `target_type`, `target_id`, `target_title`, `batch_id`, `before`, `after`, `message`

**`licenses`** – `id`, `created_at`, `license_key` (unik), `order_id`, `order_name`, `line_item_id`, `product_id`, `product_title`, `variant_title`, `sku`, `customer_email`, `download_count`, `last_downloaded_at`, `email_sent_at`, `review_requested_at` · unik på (`order_id`, `line_item_id`)

**`reviews`** – `id`, `created_at`, `license_key` (unik, refererar `licenses`), `order_id`, `product_id`, `product_title`, `variant_title`, `rating` (1–5), `title`, `body`, `author_name`, `status` (`pending`/`approved`/`rejected`), `moderated_at`

Row Level Security är aktiverat utan publika policys – bara servern når tabellerna.

### Shopify-metafält som appen skriver

| Metafält | Typ | Innehåll |
|---|---|---|
| `product.custom.palette` | Lista med färger | De fem dominanta färgerna |
| `product.custom.dominant_color` | Färg | Den mest dominanta färgen |
| `product.custom.color_families` | Lista med text | Färgfamiljer med minst 12 % andel |
| `product.custom.palette_source` | Text | Media-id för bilden paletten räknades fram från |
| `product.reviews.rating` | Betyg (1–5) | Snittbetyg från godkända recensioner |
| `product.reviews.rating_count` | Heltal | Antal godkända recensioner |
| `product.custom.reviews` | JSON | De 10 senaste godkända recensionerna |
| `order.custom.licenses` | JSON | Licensnycklar och nedladdningslänkar |

## Säkerhet

- **Webhooks** verifieras med HMAC-SHA256 och `timingSafeEqual`
- **Adminsidor** skyddas med Basic Auth
- **Nedladdningar och recensioner** kräver en giltig licensnyckel. Filerna ligger i en privat bucket med länkar som gäller i 60 sekunder
- **Cron-jobbet** kräver `Authorization: Bearer CRON_SECRET`, som Vercel skickar automatiskt
- **Hemligheter** ligger bara i `.env` och Vercel, aldrig i git

## Köra lokalt

> Hemliga nycklar ingår inte i repot. Appen är deployad och kan testas via länkarna ovan. För att köra lokalt behövs en egen Shopify-butik, ett eget Supabase-projekt och ett eget Resend-konto.

```bash
git clone https://github.com/13jel/13jel-studio.git
cd 13jel-studio
npm install
cp .env.example .env   # fyll i värdena
npm run dev
```

Öppna http://localhost:3000

### Miljövariabler

| Variabel | Beskrivning |
|---|---|
| `SHOPIFY_SHOP` | Butikens handle (`13jel`) |
| `SHOPIFY_CLIENT_ID` / `SHOPIFY_CLIENT_SECRET` | Från appen i Shopify Dev Dashboard |
| `SHOPIFY_API_VERSION` | `2026-10` |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | Supabase-projekt |
| `ADMIN_USER` / `ADMIN_PASSWORD` | Inloggning till adminsidorna (`/batch`, `/stats`, `/reviews`, `/logs`) |
| `APP_URL` | Publik adress, används för webhooks, nedladdnings- och recensionslänkar |
| `RESEND_API_KEY` / `EMAIL_FROM` | Mejlutskick |
| `STORAGE_BUCKET` | Bucket med mönsterfiler (`patterns`) |
| `DOWNLOAD_DAYS` / `DOWNLOAD_LIMIT` | Giltighetstid och max antal nedladdningar |
| `REVIEW_DELAY_DAYS` | Dagar efter köp innan recensionsförfrågan skickas (`3`) |
| `CRON_SECRET` | Skyddar `/cron/review-requests` |

### Shopify-app (Dev Dashboard)

Scopes: `read_products`, `write_products`, `read_orders`, `write_orders`, `read_merchant_managed_fulfillment_orders`, `write_merchant_managed_fulfillment_orders`

Registrera webhookarna efter deploy:

```bash
npm run webhooks:register
```

| Topic | Adress |
|---|---|
| `ORDERS_PAID` | `/webhooks/orders-paid` |
| `PRODUCTS_CREATE` | `/webhooks/products` |
| `PRODUCTS_UPDATE` | `/webhooks/products` |

Skriptet hoppar över webhooks som redan är registrerade och kan köras flera gånger.

## Deploy

Repot är kopplat till Vercel och deployas automatiskt vid push till `main`. Miljövariablerna läggs in under Settings → Environment Variables.

`vercel.json` schemalägger recensionsförfrågningarna varje morgon (`0 8 * * *`, UTC). Jobbet syns och kan köras manuellt under Settings → Cron Jobs.

## Vidareutveckling

- Licensuppgradering (Personlig → Kommersiell) där kunden betalar mellanskillnaden
- Licensnycklar och nedladdningar på kundens konto
- Svara på recensioner som butiksägare
- Egen domän för mejl

## Skärmdumpar

| Batch – välj mönster och åtgärd | Förhandsgranskning |
|---|---|
| ![Batch](docs/screenshots/batch.png) | ![Förhandsgranskning](docs/screenshots/forhandsgranskning.png) |

| Statistik | Logg |
|---|---|
| ![Statistik](docs/screenshots/statistik.png) | ![Logg](docs/screenshots/logg.png) |

| Licensmejl | Skicka mejl igen |
|---|---|
| ![Mejl](docs/screenshots/mejl.png) | ![Skicka](docs/screenshots/skicka.png) |

| Recensionsformulär | Granskning av recensioner |
|---|---|
| ![Recensionsformulär](docs/screenshots/recensionsformular.png) | ![Granskning](docs/screenshots/recensioner-admin.png) |

| Recensionsmejl | |
|---|---|
| ![Recensionsmejl](docs/screenshots/recensera.png) |  |