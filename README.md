# Foto-Sortierer 📸

Eine lokale Web-App (PWA), mit der du deine Fotos **täglich ein Stück weiter aussortierst** – auf dem Handy und auf dem Laptop, lokal und mit pCloud.

## Funktionen

- **Tagesration** – pro Tag eine Quote aussortieren, wählbar als:
  - **Prozent aller Fotos** auf allen verbundenen Geräten (z. B. 2 % von 5.000 = 100/Tag), oder
  - **„Neue des Tages“** – so viele Fotos, wie an dem Tag neu dazugekommen sind.
- **Swipe-Entscheidung** – nach rechts wischen (oder ❤️) = **behalten**, nach links (oder 🗑️) = **löschen**. Behalten öffnet eine Album-Auswahl; rückgängig ist über ↩️ möglich, Gelöschtes landet im **Papierkorb**.
- **Alben für Ereignisse** – „Urlaub“, „Geburtstag“, „Baby“ … eigene Alben anlegen oder aus Vorschlägen wählen. Daraus entsteht am Ende die kuratierte Sammlung für die Momente, die du dir merken willst.
- **Karte** – alle behaltenen Fotos mit GPS-Daten (EXIF) auf einer Karte (OpenStreetmap-Kacheln, offline gecacht), filterbar nach Album.
- **Motivation** – Kalender- und **Streak-Ansicht** (Tagesration abgehakt = Tag erledigt ✅), motivierende Sprüche und **Benachrichtigungen** (inkl. täglicher Erinnerung um eine Uhrzeit).
- **Mehrere Speicherorte** – lokaler Ordner (File System Access), Datei-Import und **pCloud über WebDAV** werden zusammengefasst. Der Fortschritt wird als `foto-sortierer/state.json` in pCloud gespiegelt, sodass du z. B. **am Handy siehst, ob am Laptop heute schon sortiert wurde** (pro Gerät: „Handy: 12/100, Laptop: 0/100“).
- **PWA** – installierbar auf Handy („Zum Homescreen hinzufügen“) und Laptop, funktioniert offline (App-Shell + Thumbnails in IndexedDB).

## Start

**Ohne Chrome/Google:** Die App läuft in jedem modernen Browser als normale Webseite (z. B. Firefox, Qwant-App, DuckDuckGo) – einfach die URL öffnen und als Lesezeichen/Favorit speichern. Nur das „Als App installieren“-Icon gibt es nur in Chromium-basierten Browsern (Chrome, Edge, **Bromite** – die datenschutzfreundliche Empfehlung –, Cromite). In Firefox & Co. fehlen außerdem Push-Benachrichtigungen; die App zeigt dann nur In-App-Toasts. Alle Kernfunktionen (Swipe, Alben, Karte, Streak, lokaler Import) funktionieren überall.

**Gehostet (ein Link, ohne eigenen Server):** Repo public + GitHub Pages (Settings → Pages → Branch `vibe/photo-sorter-9c3e87`, Ordner `/`) → `https://back4you.github.io/photo_tool/`. Updates automatisch.

**Lokal (kein Hosting):** Statischer Server genügt (kein Build, keine Abhängigkeiten):

```bash
cd photo_tool
python3 -m http.server 8000     # oder: npm start
# Browser: http://localhost:8000  → als App installieren
```

Die App kann auch direkt aus einem statischen Hosting (z. B. pCloud-Ordner „Public“) geöffnet werden.

## pCloud verbinden

1. In der App unter **Mehr → Quellen → pCloud** Transport **„pCloud REST-API“** (Standard), API-Host je nach Datenregion – EU `https://eapi.pcloud.com`, US `https://api.pcloud.com` – und Foto-Ordner (z. B. `/Fotos`).
2. **Authentifizierung – zwei Wege:**
   - **OAuth (empfohlen, keine E-Mail-Codes):** Kostenlose App anlegen – nach dem Login in der pCloud-Web-App unter **my.pcloud.com → Menü „Developers / My apps“** (die alte Adresse developers.pcloud.com liefert 404). **Redirect-URI exakt** `https://back4you.github.io/photo_tool/` eintragen → `client_id` in der App ins Feld „pCloud App-ID“ → „🔑 Bei pCloud anmelden“ → auf der pCloud-Seite einloggen & Zugriff erlauben → zurück in der App „pCloud verbinden“ klicken (Passwortfeld leer lassen). Es wird dauerhaft ein `access_token` lokal gespeichert. ⚠️ pCloud pausiert zeitweise die Self-Service-Neuanlage von Apps – dann pCloud-Support kontaktieren.
   - **Ohne API-Login (robusteste Variante):** pCloud-Drive-Desktop-App auf dem Laptop installiert und einen Ordner lokal syncen lassen → diesen Ordner in der App am Laptop als „Lokaler Ordner“ anbinden. Funktioniert komplett ohne API-Auth/Token/Codes.
   - **Passwort + Code:** E-Mail + Kontopasswort; kommt „please provide code“ (pCloud verifiziert neue Geräte per E-Mail, auch ohne 2FA), den Code aus der E-Mail ins Feld „2FA-/Login-Code“ eintragen. Danach liegt dauerhaft ein `auth`-Token lokal (Login über SHA1-Digest, Passwort nicht im Klartext).
   - WebDAV-Transport nur als Fallback (braucht Premium + lokalen CORS-Proxy, siehe unten).
2. „pCloud verbinden“ – die Dateiliste wird einmalig eingelesen (Metadaten lokal in IndexedDB, Bilder werden on demand geladen und als Thumbnail gecacht).
3. Die REST-API funktioniert **direkt aus jedem Browser ohne Proxy** (CORS erlaubt). Alternative: WebDAV-Transport – der braucht wegen fehlender CORS-Header den lokalen Proxy (unten), und WebDAV ist nur mit **Premium-Abo** verfügbar.

### CORS-Proxy (nur für WebDAV-Transport nötig)

pCloud-WebDAV sendet **keine CORS-Header** – Browser blockieren den direkten Zugriff aus Web-Apps („nicht erreichbar“). Deshalb liegt ein kleiner Proxy bei (`tools/pcloud-proxy.py`, nur Python-Standardbibliothek), der die CORS-Header ergänzt. Mit dem API-Transport entfällt das komplett.

```bash
# z. B. in Termux auf dem Handy (App läuft eh lokal):
python3 tools/pcloud-proxy.py https://ewebdav.pcloud.com 8090
# dann in der App als WebDAV-Adresse eintragen:  http://localhost:8090
```

Wichtig: **Proxy und App müssen auf demselben Gerät laufen** (localhost). Auf dem Laptop: Proxy auf dem Laptop starten, App ebenfalls dort öffnen (oder Proxy auf einem Gerät im LAN laufen lassen und `http://<LAN-IP>:8090` eintragen – nur im eigenen WLAN). Wenn die App später öffentlich gehostet wird (z. B. GitHub Pages), muss der Proxy entsprechend öffentlich erreichbar sein – dann besser einen kleinen gemieteten VPS/Worker als Proxy verwenden.

## Datenschutz

- Alle Daten (Fotos-Metadaten, Thumbnails, Entscheidungen, Alben, Tage) liegen **lokal in IndexedDB** deines Browsers.
- Bei pCloud werden nur gelesen/gelöscht, was du in der App entscheidest; zusätzlich liegt dort nur die kleine `state.json` für den Geräte-Abgleich.
- Zugangsdaten (pCloud App-Passwort) werden nur lokal im Gerät gespeichert.
- EXIF-GPS wird nur aus JPEG gelesen (HEIC/WebP ohne GPS-Parsing).

## Technisches

- Reines Vanilla-JS (ES-Module), kein Build-Schritt, keine externen Bibliotheken; eigene Mini-Slippy-Map (`src/map.js`), eigener EXIF-Parser (`src/exif.js`), Service Worker für Offline-Caching (`sw.js`).
- Struktur: `src/sources.js` + `src/source-pcloud.js` (Quellen), `src/queue.js` (Tagesration), `src/sync.js` (Multi-Device), `src/views/*` (UI).
- Fotos/Dokumente sind über das Feld `type` erweiterbar – **Dokumente und andere Dateitypen** sind als nächster Schritt vorgesehen.

## Entwicklung

```bash
npm run check       # Syntax-Check aller Module
npm run selftest    # EXIF-Parser- und Quoten-Tests
npm run icons       # App-Icons neu generieren
npm start           # lokaler Server auf :8000
python3 -m py_compile tools/pcloud-proxy.py   # Proxy-Syntax prüfen
```
