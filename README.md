# CSolution Bot (CSbot)

Backend ya Connect Solution ya kujibu wateja kwenye namba za WhatsApp zitakazounganishwa. Inashauri kuhusu WoteFy na LubFy, inasoma katalogi na bei za sasa, na inahifadhi mazungumzo na hatua za mauzo.

Tabia za WhatsApp zilizowekwa: blue ticks zinathibitisha ujumbe umepokelewa, mteja huona “anaandika” wakati bot inachakata, na picha ya risiti anayotuma mteja hupelekwa kwa admin pamoja na arifa ya malipo.

Namba zinaungwa kwa **Baileys**, library ya WhatsApp Web inayozungumza protocol ya WhatsApp moja kwa moja kupitia WebSocket, bila browser. Msingi wa muundo ni [baileys.wiki](https://baileys.wiki/): socket moja kwa kila namba, QR au pairing code, presence, read receipts na retry ya connection. Ni library isiyo rasmi, hivyo tumia namba maalum ya biashara na usitume ujumbe wa wingi.

## Huduma za Docker

| Huduma | Kazi |
| --- | --- |
| `api` | NestJS API ya akaunti na pairing, inbox, historia, maarifa, bidhaa, admin na mauzo |
| `whatsapp-gateway` | Baileys: socket moja kwa kila namba, QR au pairing code, kuingiza history, blue ticks, “anaandika”, kuhifadhi picha za wateja na kutuma majibu na arifa |
| `worker` | BullMQ, uchakataji wa ujumbe, DeepSeek, kutafuta bidhaa na packages, makabidhiano kwa admin na kufuta picha za zamani |
| `postgres` | Chanzo cha kudumu cha inbox, outbox, memory, maarifa na sessions za WhatsApp |
| `redis` | Foleni ya BullMQ ya kuendesha kazi kwa sambamba |
| `migrate` | Inaweka mabadiliko ya schema kabla ya huduma kuanza |

PostgreSQL inaweka ujumbe na outbox kabla ya kuendelea. Worker huunganisha ujumbe mfupi uliotumwa mfululizo, hushughulikia chat moja kwa mpangilio, na huchakata chats tofauti kwa sambamba. Inbox inaweza kupanga kazi tena Redis ikipoteza job. Gateway huweka hali ya `uncertain` ikiwa haijapata uthibitisho wa kutuma. Admin anaweza kuhakiki chat kwenye WhatsApp kabla ya kutuma tena.

Kila huduma ndefu ina healthcheck. Gateway na worker huandika `service_heartbeats` kila sekunde kumi, hivyo `docker compose ps` huonyesha huduma iliyokwama badala ya container inayoonekana “Up” bila kufanya kazi.

## Kuendesha

Tumia Docker Compose na Node.js 22 au mpya zaidi kwa scripts za hapa kwenye kompyuta.

1. Nakili `.env.example` kwenda `.env`. Tengeneza `POSTGRES_PASSWORD` na `ADMIN_API_TOKEN` tofauti kwa `openssl rand -hex 32`. Tengeneza `SESSION_KEY` kwa `openssl rand -base64 32` na ihifadhi kwa usalama pamoja na backup ya database.
2. Weka `DEEPSEEK_API_KEY` kwenye `.env` na tumia `deepseek-flash`. DeepSeek husaidia kuelewa muktadha, kuchagua aina ya ombi, kusoma picha na kuandika jibu. Bei na stock husomwa kwenye POS. CSbot hutumia sheria za ndani za Kiswahili na Kiingereza ikiwa key haijawekwa au DeepSeek haipatikani. DeepSeek ikitumika, hupokea ujumbe wa karibuni wa chat husika na maarifa yanayohitajika kuandaa jibu.
3. Jenga na washa stack.

```sh
npm run stack -- doctor
npm run stack -- up
npm run stack -- status
curl -fsS "$(node scripts/csbot.mjs url)/health/ready"
```

`npm run stack` ni kifupi cha `node scripts/csbot.mjs`. `doctor` hukagua `.env`, SESSION_KEY na Docker daemon kabla ya kuanza. `up` hujenga image, huendesha migrations na kusubiri huduma zote ziwe healthy.

API inasikiliza kwenye loopback. PostgreSQL na Redis zina volumes za kudumu na zinapatikana ndani ya network ya Compose. Services za worker zinaweza kuongezwa kwa `npm run stack -- scale worker 2`. Gateway moja inamiliki sockets kwa stack nzima.

```sh
npm run stack -- logs worker whatsapp-gateway
npm run stack -- restart whatsapp-gateway
npm run stack -- stop worker
npm run stack -- start worker
npm run stack -- exec api sh
npm run stack -- down
```

Amri za `docker compose` bado zinafanya kazi moja kwa moja ikiwa unahitaji udhibiti wa kina.

## Dashboard ya admin

Fungua anwani ya dashboard inayoonyeshwa na `npm run stack -- status` na uingie kwa `ADMIN_API_TOKEN` ya kwenye `.env`. Kwa `CSBOT_HTTP_PORT=0`, Docker huchagua port iliyo wazi. `npm run stack -- url` huonyesha anwani ya API, na pairing hutumia port hiyo moja kwa moja. Kwa Caddy inayotumia port 8080, weka `CSBOT_HTTP_PORT=8080`.

1. Fungua **WhatsApp numbers → Add number** na jaza jina la namba. Namba kamili yenye country code ni ya hiari: ukiacha wazi, CSbot itaijifunza kutoka kwenye simu itakayoskani QR.
2. Tumia **QR code** au **Pairing code** kupitia **WhatsApp → Linked devices → Link a device**. QR hujibadilisha kila sekunde 30. Ukitumia pairing code, chagua **Link with phone number** na andika code iliyoonyeshwa. Pairing code inahitaji namba ya akaunti iwe imejazwa.
3. Subiri dashboard ionyeshe **WhatsApp is connected**. Kwa test ya mwisho, tuma `Habari, subscription ya LubFy bei gani?` kutoka simu nyingine kwenda namba iliyounganishwa, kisha angalia jibu na **Open this number’s inbox**.
4. Tumia **Manage → Admin alerts** kuweka namba za arifa kwa akaunti husika. Tumia swichi ya **Replies** kusimamisha au kuendelea na majibu ya akaunti moja.
5. Kwa arifa za support kwenye group, ongeza simu iliyounganishwa kwenye group binafsi la timu. Kisha fungua **Manage → Admin alerts → Refresh groups**, chagua makundi na ubofye **Save groups**. Kila akaunti inaweza kuwa na hadi makundi 10 na namba 20 za admin. Arifa za group zinaweza kuwa na taarifa za mteja au picha. Admin aliyeorodheshwa kwenye **Admin alerts** anaweza kutumia **Reply** kwenye arifa ya group au arifa binafsi na kuandika, kwa mfano, **Tume solve, tuliunganisha kifaa kwenye site sahihi**. CSbot hutuma taarifa kwa mteja wa kesi hiyo na humwomba athibitishe kuwa tatizo limeisha.
5. Kwenye **Inbox**, chagua namba unayotaka kuona. **Take over** huweka chat kwenye hali ya admin kujibu na **Enable bot** humruhusu CSbot kuendelea.

Overview inaonyesha takwimu za PostgreSQL na chati ya siku 7 au 30. **Sales**, **Knowledge** na **Products** hutumia rekodi za backend zilizopo.

## Kuunganisha namba yako ya WhatsApp

Namba inaungwa kwa **Baileys** kupitia *Linked devices*. Chagua njia moja:

- **QR** — rahisi ukiwa kwenye kompyuta iliyo na camera au simu karibu.
- **Pairing code** — WhatsApp inatoa code ya herufi nane; inafaa ukiwa mbali na kompyuta.

Amri moja hufanya yote (kusajili akaunti + kuunganisha):

```sh
npm run stack -- link sales +255712345678
npm run stack -- link sales +255712345678 --code
```

Kwa njia ya QR, fungua **WhatsApp → Linked devices → Link a device** na scan QR inayoonekana kwenye terminal. Kwa pairing code, fungua **WhatsApp → Linked devices → Link with phone number**, kisha andika code ile ile iliyoonyeshwa.

Ikihitaji hatua kwa hatua kwa API:

```sh
API="$(node scripts/csbot.mjs url)"
curl -fsS -X POST "$API/v1/accounts" \
  -H "Authorization: Bearer $ADMIN_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"id":"sales","label":"CSolution Sales","phone":"+255712345678","mode":"baileys"}'

npm run stack -- pair sales          # QR
npm run stack -- pair sales --code   # pairing code

curl -fsS -X PUT "$API/v1/accounts/sales/admin-numbers" \
  -H "Authorization: Bearer $ADMIN_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"numbers":["+255700000002"]}'
```

**Kujifunza namba kwa QR.** Akaunti ya Baileys inaweza kuundwa bila `phone`. Simu inaposkani QR, gateway inasoma namba halisi kutoka kwenye session, inaiandika kwenye akaunti na dashboard inaonyesha namba hiyo mara moja. Pairing code huhitaji namba iwe imejazwa kwa sababu WhatsApp huunda code kwa namba husika. Ikiwa `phone` ilikuwa imejazwa, gateway hukagua inalingana; isipolingana hali inakuwa `wrong_number`.

**Namba moja kwa mfumo mmoja.** Usiunganishe namba ileile kwenye vifaa viwili au kwenye CSbot mara mbili; WhatsApp inachukua session ya mwisho na ile ya kwanza inawekwa `replaced`. Kurekebisha:

```sh
curl -fsS -X POST "$API/v1/accounts/sales/reset-session" \
  -H "Authorization: Bearer $ADMIN_API_TOKEN"
```

Hiyo inafuta credentials zilizosimbwa (bila kufuta historia ya mazungumzo) na kutoa QR/code mpya.

**Jinsi gateway inavyojilinda**

- Socket moja kwa kila namba; gateway moja inamiliki sessions kwa stack nzima kupitia PostgreSQL advisory lock, hivyo `--scale whatsapp-gateway` haitengani session.
- `restartRequired` huunganisha upya papo hapo; makosa mengine hutumia backoff ya 1–60s. `logged_out`, `forbidden` na `connectionReplaced` husimamisha majaribio hadi admin achukue hatua.
- Ujumbe unaotumwa huwekwa `sending` kisha `sent` au `uncertain`. Ukiwa `uncertain`, admin anaweza kuuretry kupitia `POST /v1/outbound/:id/retry` baada ya kuhakiki WhatsApp.
- Groups, status updates na newsletters hupuuzwa (`shouldIgnoreJid`), hivyo inbox inabaki ya mazungumzo ya mtu mmoja.
- Delivery na read receipts hurekebisha `delivered_at` na `read_at` kupitia `messages.update`.
- `syncFullHistory` inaweza kuzimwa kwa `SYNC_FULL_HISTORY=false` ikiwa history kubwa inachelewesha kuanza.

**Kumbuka hatari.** Baileys haihusiani na WhatsApp na haijaidhinishwa nayo. Namba inaweza kufungiwa ikiwa itatumika kutuma ujumbe wa wingi, kwa hiyo tumia namba maalum ya biashara, jibu tu wateja wanaowasiliana, na usikimbie mipaka ya WhatsApp. Session keys huhifadhiwa kwa AES-256-GCM kwenye `whatsapp_auth`; `SESSION_KEY` na backup ya database ni lazima ziende pamoja.

## POS, packages na maarifa

**Katalogi ya CSolution (`/api/csbot`).** CSolution sasa inatoa sehemu ya kusoma tu kwa CSbot, hivyo bei, brand, stock na picha zinasafiri moja kwa moja kutoka duka. Weka token ndefu kwenye `.env` ya CSolution (`CSBOT_CATALOG_TOKEN`, angalau herufi 24, mfano `openssl rand -hex 32`), kisha weka URI sawa na token hiyo kwenye CSbot kama `POS_BASE_URL` na `POS_API_TOKEN`.

| Route ya CSolution | Kazi |
| --- | --- |
| `GET /api/csbot` | Ukaguzi wa haraka: huduma, idadi ya bidhaa na picha |
| `GET /api/csbot/products?search=cat6&limit=60` | Bidhaa zenye `brand`, `category`, `description`, `price`, `agent_price`, `warranty`, `available_to_sell` na `images` |
| `GET /api/csbot/products/:id` | Bidhaa moja na picha zake zote |
| `GET /api/csbot/products/:id/availability` | Stock ya sasa kabla ya kujibu bei |
| `GET /api/csbot/image/:id` | Picha ya bidhaa iliyohifadhiwa CSolution |

Routes zote zinahitaji `Authorization: Bearer <CSBOT_CATALOG_TOKEN>` na hazitoi bidhaa zilizo `active=false`. Picha zilizopakiwa hupiti kwenye `/api/csbot/image/:id`, ambayo ni njia salama kuliko kufungua ukurasa wa CSolution kwa umma. Kwa mfano ukiwa Docker, tumia `POS_BASE_URL=http://host.docker.internal:3085/api/csbot/` ili CSbot ifikie CSolution iliyo kwenye hosti.

**Ukurasa wa Products.** Dashboard sasa inaonyesha kadi za bidhaa zenye picha, brand, SKU, category, bei ya mauzo, warranty na hali ya stock moja kwa moja kutoka CSolution. Kila kadi inafungua maelezo kamili na kitufe cha kunakili jibu la WhatsApp. Kama POS haijaunganishwa, ukurasa unaonyesha rekodi za ndani tu (`PUT /v1/products/:id`) na onyo la kuunganisha catalog.

**Kuhakiki muunganisho.** Kabla ya kuamini dashboard, endesha:

```sh
npm run catalog:check
npm run catalog:check -- https://csolution.yunigo.online/api/csbot/ <token>
```

Script inaonyesha kama API inajibu, idadi ya bidhaa, idadi yenye picha, inapakua picha moja kuthibitisha njia ya picha, na kuorodhesha bidhaa zisizo na picha. `host.docker.internal` hubadilishwa kuwa `127.0.0.1` mara moja ili script ifanye kazi nje ya Docker.

**Jibu la bot.** Mteja akiuliza bidhaa, worker hutafuta kwa jina, SKU au brand, kisha hujibu kwa jina, bei, brand, category, warranty, maelezo mafupi na hali ya stock. Akiomba picha (`picha`, `photo`, `image`), CSbot huambatanisha picha halisi ya bidhaa. CSbot huchagua model inayofanana zaidi na maneno ya mteja, na hutuuliza mteja kuchagua kama bidhaa mbili zinafanana.

**POS ya CSolution (database).** Njia mbadala ni login inayosoma tu. Endesha `psql -v reader=csbot_reader -f integrations/csolution-pos.sql` kwenye database ya POS ukiwa schema owner, kisha weka connection string kwenye `CSOLUTION_POS_DB_URL`. Views zinatoa bidhaa zote zinazouzwa (pamoja na services), brand, category, bei ya retail, `on_hand`, warranty na picha. Picha zilizo kwenye `/api/images/<id>` zinasomwa kupitia view ya picha. URL za nje zinatumia HTTPS na host iliyo kwenye `PRODUCT_IMAGE_HOSTS`.

**POS ya HTTP.** Ikiwa `CSOLUTION_POS_DB_URL` iko wazi, weka `POS_BASE_URL` na token ya kusoma kwenye `POS_API_TOKEN`. `POS_BRANCH_ID` huongezwa kama `branch_id` inapowekwa.

| Ombi | Muundo wa response |
| --- | --- |
| `GET /products?search=WR3000&limit=5` | `{"items":[{"id":"wr3000","name":"Cudy WR3000","sku":"WR3000"}]}` |
| `GET /products/wr3000` | `{"id":"wr3000","name":"Cudy WR3000","price":{"amount":95000,"currency":"TZS"},"images":[{"url":"https://cdn.example.com/wr3000.jpg","primary":true}]}` |
| `GET /products/wr3000/availability` | `{"available_to_sell":5}` |
| `GET /service-plans?system=lubfy&kind=wifi&site=SINZA` | `{"items":[{"name":"Saa 24","price":{"amount":1000,"currency":"TZS"},"billing_period":"DAILY","features":["5 GB"]}]}` |

`kind` inaweza kuwa `subscription`, `wifi` au `bundle`. Packages zinaweza kurudisha `percentage` na `percentage_basis` badala ya `price`, pamoja na `setup_fee`. Bei kwenye mifano ni data ya majaribio. CSbot husoma bei na stock upya kwa bidhaa inayojulikana mteja anapokuwa tayari kulipa.

**Subscriptions za watoa huduma.** Worker inatumia [API ya WoteFy](https://ssdomada.site/api/v1/plans) na [API ya LubFy](https://lubfy.online/v1/public/plans). Futa thamani ya `WOTEFY_PLANS_URL` au `LUBFY_PLANS_URL` ili huduma husika isome subscriptions kutoka `POS_BASE_URL/service-plans`. Kifurushi cha intaneti huuliza hotspot husika na kinatumia API ya HTTP. Vyanzo vya maarifa ya awali vinajumuisha [WoteFy](https://ssdomada.site/), [LubFy](https://lubfy.online/) na maelezo ya ofisi ya CSolution huko Sinza Makaburini.

**Usimamizi wa maudhui.** Weka taarifa rasmi kupitia `PUT /v1/knowledge/:id` kwa `system`, `title`, `content`, `tags`, `sourceUrl` na `published`. Worker hutumia rekodi zilizochapishwa pekee. `PUT /v1/products/:id` huweka `name`, `sku`, `description` na `imageUrl` za katalogi ya ndani. Bei na stock za kujibu wateja hutoka kwenye POS.

## Akili ya CSbot: datasheet, memory na picha

**Datasheet kwa kila model.** `device_specs` ndiyo ukweli wa kiufundi unaotumika kujibu. Mbali na `wifi`, `bands`, `ports`, `poe`, `coverage_m` na `users`, jedwali sasa lina `radios`, `antenna`, `gain_dbi`, `ip_rating`, `mesh`, `controller`, `poe_watts`, `mounting`, `highlights` na `aliases`. Ukurasa wa **Devices** unahariri vitu hivi vyote; `aliases` huruhusu mteja kuandika `RAP6262` na bado kufika kwenye `RG-RAP6262(G)`. Hakuna jibu la kubuni: ukanda ambao haujaandikwa hautaonekana kwenye jibu.

**Jibu linalofikiri (grounded composer).** `src/brain.ts` huandika jibu kwa Kiswahili au Kiingereza kutoka kwa FACTS pekee: bei, stock, datasheet, model nyingine za category hiyo, site facts za mteja na maarifa yaliyoidhinishwa. Kila namba inayotokea kwenye jibu hulinganishwa na FACTS; namba isiyokuwepo inatupa jibu lile na kurudi kwenye mistari ya uhakika (`src/advisor.ts`). Sehemu ambayo haijaandikwa inasemwa kama "haipo kwenye rekodi", si kama "hakuna".

**Memory ya kudumu.** Kila ujumbe husasisha `memory.facts` (`coverage_m`, `clients`, `site`, `place`, `use`, `fleet`, `equipment`, `budget`, `system`, `photo`). Facts huhifadhiwa kwenye `customer_memory` kwa namba ya mteja, hivyo mteja anayerudi kesho haanze kueleza eneo lake tena. `memory.trace` huhifadhi hatua za jibu la mwisho.

**Picha.** Mteja akituma picha, worker husoma bytes za picha ya mwisho na `identifyDevice()` kuitambua kwa DeepSeek Vision (brand, model, kile kinachoonekana). Model ikitambulika, CSbot huipata kwenye catalog na kujibu kwa bei, stock na datasheet; ikiwa label haisomeki, huomba picha ya karibu. Picha ya malipo haitambuliki kama kifaa, hivyo mtiririko wa malipo haubadiliki.

**Studio.** Ukurasa wa **Studio** kwenye dashboard ni simulator ya mteja inayotumia engine halisi: `POST /v1/playground` (`{"messages":["…","…"]}`) hurudisha jibu la kila hatua pamoja na `trace`, `facts` na `stage`. Hakuna ujumbe unaotumwa WhatsApp na hakuna conversation ya mteja inayoguswa.

## Quotation, invoice na support

Mteja anaweza kuomba quotation au proforma kwa WhatsApp. Kwa bidhaa moja ya stock, CSbot huthibitisha modeli na idadi, kisha huomba CSolution POS ihifadhi quotation na kurudisha namba na jumla. Quotation haina malipo wala reservation ya stock. Maombi yenye bidhaa nyingi, huduma, kodi au punguzo huenda kwa timu ya mauzo.

Weka `CSOLUTION_QUOTATION_URL` kuwa URL kamili ya `/api/csbot/quotations` kwenye CSolution. Weka `CSOLUTION_QUOTATION_TOKEN` kwenye CSbot na thamani hiyohiyo kama `CSBOT_QUOTATION_TOKEN` kwenye CSolution. Token ya quotation iwe tofauti na token ya kusoma katalogi. Kwenye CSolution weka `CSBOT_QUOTATION_STAFF_ID` kuwa UUID ya akaunti hai yenye ruhusa ya mauzo. Bila mipangilio hiyo, CSbot hupeleka ombi kwa timu.

Admin huthibitisha oda na mnunuzi, anatoa invoice kwenye CSolution POS na anapakua PDF. Kwenye CSbot Inbox, chagua chat husika, ambatisha PDF kupitia **Invoice PDF**, andika ujumbe na utume. PDF inaweza kuwa hadi 4 MB. Baada ya gateway kuthibitisha imetuma invoice, CSbot huweka nakala ya PDF hiyo kwenye foleni ya WhatsApp kwa namba za **Admin alerts** za akaunti iliyotuma invoice.

CSbot hukumbuka idadi ya vifaa na urefu wa waya katika oda inayojadiliwa. Kwa quotation ya ufungaji hutumia bei za POS na gharama ya ufungaji inayolingana na mwenye vifaa. Ada ya mfumo hutegemea mpango uliopatikana kwenye mfumo uliochaguliwa.

CSbot inatambua SSDomada kama WoteFy. Kwa portal inayochelewa, Free Trial inayogoma, au kifaa kilicho offline, inauliza swali la ukaguzi linalolingana na mfumo. Tatizo likiendelea, arifa ya admin huonyesha mfumo, dalili na majibu ya ukaguzi. Oda na support zinafuatiliwa kivyake.

### Kujibu arifa za support kwa WhatsApp

Kwenye namba iliyowekwa kwenye **Admin alerts**, tumia **Reply** juu ya arifa ya support. Eleza kilichofanyika, taarifa zinazohitajika, au ujumbe unaotaka timu impe mteja. CSbot husubiri uthibitisho wa mteja baada ya WhatsApp kuripoti kuwa taarifa ya suluhisho imefika, kisha hufunga au hufungua kesi tena kulingana na jibu. Maelezo ambayo mteja anatoa baada ya ombi la taarifa yanarudi kwa timu kwenye arifa mpya. Tumia arifa ya karibuni ya kesi husika kuendelea na mazungumzo.

### Ukaguzi wa vifaa kwa ruhusa ya mteja

Kurasa za idhini zinapatikana kwenye `/api/v1/reseller/support-diagnostics` ya WoteFy na `/v1/support-diagnostics` ya LubFy toleo likishawekwa kwenye kila mfumo. Weka `WOTEFY_DIAGNOSTICS_URL` / `LUBFY_DIAGNOSTICS_URL` kuwa URL ya HTTPS ya ukurasa wa idhini wa mfumo husika, na `WOTEFY_DIAGNOSTICS_KEY` / `LUBFY_DIAGNOSTICS_KEY` kuwa funguo tofauti za hex zenye herufi 64. Kwenye kila provider weka `CSBOT_DIAGNOSTICS_KEY` ilingane na funguo ya upande wake kwenye CSbot, `CSBOT_DIAGNOSTICS_CALLBACK` iwe URL kamili ya callback ya CSbot na `CSBOT_DIAGNOSTICS_PUBLIC_ORIGIN` iwe origin ya HTTPS ya dashboard ya provider. Bila usanidi huo, support inaendelea kupitia timu.

CSbot huongeza `ticket` kwenye URL kwa kesi yenye mfumo na email. Tiketi inaisha baada ya dakika 15. Ukurasa wa mfumo unamwomba mteja aingie na akubali kushiriki idadi ya vifaa vinavyoonekana online, offline au hali isiyojulikana. Mfumo hutumia email kutoka kwa session yake iliyothibitishwa na ruhusa ya mwenye akaunti au workspace inayohusika. Ukurasa wa idhini unatumia `Cache-Control: no-store` na `Referrer-Policy: no-referrer`. GET inaonyesha fomu bila kusoma au kutuma hali ya vifaa.

Baada ya idhini, server ya mfumo hutuma JSON kwenye `POST /integrations/support-diagnostics` ya CSbot. Mwili wa JSON una `ticket`, `system` (`wotefy` au `lubfy`), `accountProof`, `checkedAt` (ISO 8601 UTC), na idadi kamili `online`, `offline`, `unknown`. Hesabu za HMAC-SHA256 zinatumia funguo za hex kama maandishi ya UTF-8 na majibu madogo ya hex. `accountProof` inasaini `account-v1` + LF + email iliyotolewa na session, baada ya trim na lowercase. Header `x-csbot-signature` inasaini vipengele hivi kwa mpangilio ulioonyeshwa, vikitenganishwa kwa LF na bila newline ya mwisho.

```text
report-v1
ticket
system
accountProof
checkedAt
online
offline
unknown
```

Callback ya `204` inamaanisha muhtasari umehifadhiwa kwenye kesi na majibu yamewekwa kwenye foleni. CSbot hukataa tiketi iliyopita muda, iliyotumika, yenye uthibitisho wa akaunti tofauti, au ambayo kesi yake imefungwa. Callback inabeba hesabu tu. Email, taarifa za malipo na nenosiri zinasalia kwenye mfumo wa mteja.

## Mteja 360 na follow-up

**Rekodi moja kwa kila namba.** `customers` huhifadhi utambulisho na shughuli (`phone`, `name`, `email`, `language`, `segment`, `first_seen`, `last_seen`) kando na `customer_memory.facts` (mambo aliyosema kuhusu eneo lake). Hakuna tena dupisho kati ya `conversations.memory` na `customer_memory`; profile ya zamani (`equipment`/`budget`/`useCase`) imejumuishwa ndani ya `facts` (`equipment`, `budget`, `use`).

**Follow-up kwa wateja kimya.** CSbot sasa huwaftua wateja ambao waliacha mazungumzo, kwa ujumbe wa hiari uliopangwa:
- `quoted` → nudge baada ya saa 24: *"Ulipata muda kuangalia <kifaa>?"*
- `ready_to_pay` → reminder baada ya saa 1: *"Tumia risiti nikuthibitishe."*
- `handoff` → ping baada ya saa 2: *"Timu bado inakushughulikia."*

Muda wa kila moja unawekwa kwa `FOLLOWUP_QUOTE_HOURS`, `FOLLOWUP_PAYMENT_HOURS`, `FOLLOWUP_HANDOFF_HOURS` (0 huzima). Follow-up hutumwa **tu** kama mteja hakuandika tangu kupangwa na hajaomba kuachwa. Meza ya `follow_ups` ni inbox ya kudumu; worker huifagia kila sekunde chache.

**Opt-out (ulinzi wa namba).** Mteja akiandika `acha`, `stop`, `sitaki ujumbe` n.k., CSbot hujibu mara moja *"Sitakutumia ujumbe tena"* kisha hukaa kimya kabisa (ujumbe wake bado huonekana kwenye inbox ya admin). Andika `anza` kurudisha bot. Hii huzuia namba ya duka kufungiwa kwa ujumbe wa hiari usiotakikana.

**Archival.** `npm run archive` (au `node scripts/archive.mjs --apply`) husogeza conversations zilizo na zaidi ya miezi 6 (`ARCHIVE_OLDER_THAN_MONTHS`) na oda zilizofungwa, kwenda `conversations_archive`/`messages_archive`, ili inbox ibaki haraka. Bila `--apply` ni dry run.

## API ya inbox na mauzo

Tuma `Authorization: Bearer <ADMIN_API_TOKEN>` kwa routes za `/v1`.

| Route | Matumizi |
| --- | --- |
| `GET /v1/accounts` | Orodha ya namba na hali ya connection |
| `POST /v1/accounts` | Sajili namba kwa `phone` (hiari kwa QR), `label` na `mode:"baileys"` (au `mode:"mock"` kwa majaribio). Bila `phone`, gateway hujifunza namba kutoka kwenye simu inayoskani |
| `POST /v1/accounts/:id/pairing-code` | Omba pairing code badala ya QR. Gateway huionesha kupitia `GET /pairing` |
| `PATCH /v1/accounts/:id` | Weka `{"enabled":false}` kusimamisha namba |
| `GET /v1/accounts/:id/pairing` | Hali ya session, afya ya gateway na worker, `qrRemainingMs`, `codeRemainingMs` na `qrDataUrl` QR ikiwa hai |
| `GET /v1/catalog?search=cat6&limit=60` | Katalogi halisi ya CSolution: `source`, `price`, `brand`, `category`, `warranty`, `available_to_sell` na `image` |
| `GET /v1/catalog/:id/image` | Picha ya bidhaa kupitia CSbot, hivyo dashboard na WhatsApp hutumia chanzo kimoja |
| `POST /v1/accounts/:id/reset-session` | Tengeneza session mpya na QR ya kuskani tena |
| `GET/PUT /v1/accounts/:id/admin-numbers` | Soma au weka namba za arifa za akaunti hiyo |
| `GET /v1/conversations?account=sales&mode=human&q=cudy` | Foleni ya chats za admin yenye `unread_count`, `last_body` na `last_at`. Pagination inatumia `before` kutoka `cursor_at` na `beforeId` kutoka `id` |
| `PATCH /v1/conversations/:id/read` | Weka `unread_count` kuwa 0 admin akishaifungua chat |
| `GET /v1/conversations/:id` | Memory ya mteja, oda ya mwisho kwenye `sale`, historia ya hatua kwenye `sales`, hali ya ujumbe wa kutoka pamoja na `body`/`image_url`, na orodha ya `media` |
| `GET /v1/conversations/:id/messages?before=100&limit=30` | Historia kwa mpangilio wa ujumbe mpya kwenda wa zamani |
| `PATCH /v1/conversations/:id/mode` | Weka `{"mode":"human"}` au `{"mode":"bot"}` |
| `POST /v1/conversations/:id/messages` | Jibu la admin kupitia `{"text":"…","requestId":"unique-per-reply"}`. `imageUrl` ya HTTPS inaruhusiwa ikiwa host iko kwenye `PRODUCT_IMAGE_HOSTS` |
| `GET /v1/media/:id` | Picha ya mteja kama `dataUrl` kwa ajili ya admin UI |
| `GET /v1/stats` | Idadi ya chats, chats za mhudumu, ujumbe pending, outbox iliyosubiri, `uncertain`, oda zilizo wazi na hali ya kila akaunti |
| `GET /v1/outbound?state=uncertain` | Ujumbe ambao haujathibitishwa au uliobatilishwa, kwa ajili ya kuretry |
| `POST /v1/outbound/:id/retry` | Rudisha ujumbe `uncertain`/`canceled` kwenye foleni. Provider ID ileile hutumika ili WhatsApp isitume mara mbili |
| `GET /v1/conversations/:id/sales?before=100&limit=30` | Orodha ya oda, hatua na bei ya kila oda |
| `GET /v1/conversations/:id/sales/:saleId/events` | Historia ya hatua ya oda husika. Pagination inatumia `before` na `limit` |
| `POST /v1/conversations/:id/sales` | Fungua oda kwa `{"requestId":"id-unique-per-order"}`. Kurudia request ID kunarudisha oda ileile |
| `POST /v1/conversations/:id/sale` | Thibitisha `paid` au `completed` kupitia `{"saleId":"123","stage":"paid","reason":"Verified receipt"}` |
| `GET /v1/knowledge`, `GET /v1/products` | Orodhesha maudhui ya katalogi na maarifa |
| `POST /v1/playground` | Simulator ya engine halisi: `{"messages":["Nahitaji AP ya mita 300"]}` hurudisha jibu, `trace`, `facts` na `stage` kwa kila hatua bila kutuma WhatsApp |

Mteja anapoomba maelekezo ya kulipa, chat husogea kwenye `ready_to_pay` na admin anaarifiwa. Mteja akiripoti kuwa amelipa, hatua huwa `payment_reported` hadi admin athibitishe. Arifa zinaonyesha mteja, mada na kiasi kilichotajwa kwenye mazungumzo. Admin akichukua chat, bot husubiri kuruhusiwa kuendelea. Baada ya oda kukamilika, ombi la bei likipata bidhaa au package kwenye katalogi linaweza kufungua oda mpya ikiwa bot imewashwa kwenye chat hiyo. Admin pia anaweza kufungua oda mpya mwenyewe. Rekodi ya bei na arifa za kila oda zinaendelea kupatikana kwenye historia. Tuma `saleId` ya oda unayothibitisha. Inahitajika mara chat inapokuwa na zaidi ya oda moja.

Picha ya mteja huhifadhiwa kwenye table ya `media`. Arifa ya malipo huambatanisha risiti iliyowasili pamoja na taarifa ya malipo. Kwa swali la bidhaa, CSbot hujaribu kusoma lebo kwa Tesseract ndani ya container. Ikiwa lebo haisomeki na DeepSeek imewezeshwa, picha inaweza kutumwa kwa DeepSeek kutambua modeli. Bei na stock husomwa kwenye POS. Admin anaweza kuipata kwa `GET /v1/media/:id`. Worker hufuta picha zilizopita siku `MEDIA_RETENTION_DAYS` (default 90).

**Voice note.** Weka JSON ya Google Cloud service account kwenye `GOOGLE_SPEECH_CREDENTIALS` ya worker ili kuwasha Google Speech-to-Text kwa Kiswahili cha Tanzania na English kama lugha mbadala. Chat ya Kiingereza inaendelea kutumia DeepSeek. Sauti ambayo huduma imeshindwa kusoma hupelekwa kwa mhudumu kupitia Inbox. CSbot inaweza kujibu missed voice au video call kwa ujumbe maalum mara moja katika dakika 15.

`memory.profile` huhifadhi maelezo mteja aliyosema wazi kuhusu vifaa anavyotumia, bajeti na matumizi ya mtandao. Maelezo hayo yanaendelea kutumika kwenye oda inayofuata ya chat hiyo. CSbot inasasisha maelezo ya profile mteja anapotoa taarifa mpya inayotambulika.

CSbot hujibu salamu na huendelea kulingana na ombi la mteja. Inaweza kutumia jina la kwanza au jina la mtumiaji la WhatsApp kwenye salamu au ombi la kwanza la msaada, hadi mara moja ndani ya saa 24. Mteja anaweza pia kusema “Niite Asha”. Kwa msaada wa kiufundi, CSbot huanza na dalili, hutoa hatua ya kujaribu inapowezekana, na humkabidhi mhudumu tatizo pamoja na matokeo. Email inasaidia pale timu inapohitaji kutambua akaunti, na inaweza kutumwa baada ya ombi kufika kwa timu. Kwa kifaa kisichojulikana, mteja anaweza kutuma picha ya lebo au kueleza matumizi yake.

**Customer brief** huonyesha hali na taarifa za mazungumzo. Chat ya **Take over** inabaki kwa mhudumu. Baada ya dakika `HANDOFF_IDLE_MINUTES` (default 180, yaani saa tatu) bila mhudumu kuandika, CSbot inaendelea kumjibu mteja. Weka `0` kuzima kurudi huku kabisa.

## Majaribio

`npm test` hujenga TypeScript na kujaribu intent, follow-ups, ufasiri wa kiasi cha packages, uchujaji wa JID za groups na muundo wa namba ya pairing. Stack ya majaribio hutumia namba za mock na POS fixture kwenye project nyingine ya Compose. Smoke test inahakiki pia unread/preview ya inbox, risiti inayopelekwa kwa admin, retry ya ujumbe usiothibitika na `/v1/stats`.

```sh
docker compose build migrate
CSBOT_HTTP_PORT=18080 docker compose -p csbot-test -f compose.yaml -f tests/compose.yaml up -d --wait
node tests/smoke.mjs
docker compose -p csbot-test -f compose.yaml -f tests/compose.yaml down --volumes
```

## Production (VPS)

CSbot inaendesha kwenye VPS ile ile ya CSolution (`139.84.245.9`) na inafikika kwa **https://bot.yunigo.online**. Caddy iliyopo kwenye host inaelekeza jina hilo kwenye `127.0.0.1:8080`, hivyo API na dashboard zinatumia HTTPS moja.

```sh
ssh root@139.84.245.9
cd /opt/csbot
./scripts/deploy.sh
```

`deploy.sh` hufanya `git pull`, kujenga image ya `csbot-backend:local`, kuendesha migrations kisha kuwasha upya `api`, `worker` na `whatsapp-gateway`. Volume ya PostgreSQL haiguzwi, kwa hiyo chats na namba iliyounganishwa zinaendelea kuwepo.

- `.env` ya production iko `/opt/csbot/.env` (haipo kwenye git). Token za dashboard: `grep '^ADMIN_API_TOKEN=' /opt/csbot/.env`.
- **Backup:** `./scripts/backup.sh` hutoa `pg_dump` kamili kwenye `/opt/csbot-backups` na kuiacha siku 14. Cron ya kila siku: `17 1 * * * /opt/csbot/scripts/backup.sh >> /var/log/csbot-backup.log 2>&1`. Nakili folda hiyo kwenye mashine nyingine — backup iliyo kwenye disk ile ile haisaidii kama server ikipotea. `SESSION_KEY` inahitajika pamoja na dump ili namba iliyounganishwa ifunguke baada ya kurestore.
- **Usafi wa disk:** `./scripts/maintenance.sh` hufuta build cache na images zisizotumika zaidi ya siku 7. Cron ya kila wiki: `47 3 * * 0 /opt/csbot/scripts/maintenance.sh >> /var/log/csbot-cleanup.log 2>&1`.
- `compose.prod.yaml` huweka memory limits kwa sababu VPS ina RAM ndogo na inatumiwa pia na CSolution.
- Catalog: `POS_BASE_URL=https://csolution.yunigo.online/api/csbot/` na `POS_API_TOKEN` ni `CSBOT_CATALOG_TOKEN` ile ile ya `/opt/csolution/.env`.
- Picha za bidhaa zinapitia `/v1/catalog/:id/image`; CSbot huzihifadhi kwa cache ya 16 MB na kuzirudisha kama `cspos-asset:` kwa WhatsApp.
