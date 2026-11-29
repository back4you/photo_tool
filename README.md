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

Statischer Server genügt (kein Build, keine Abhängigkeiten):

```bash
cd photo_tool
python3 -m http.server 8000     # oder: npm start
# Browser: http://localhost:8000  → als App installieren
```

Die App kann auch direkt aus einem statischen Hosting (z. B. pCloud-Ordner „Public“) geöffnet werden.

## pCloud verbinden

1. In der pCloud-Webseite ein **App-Passwort** anlegen (Einstellungen → Sicherheit → App-Passwörter) – nur dieses, nicht dein Hauptpasswort, wird in der App gespeichert.
2. In der App unter **Mehr → Quellen → pCloud**: WebDAV-Adresse (`https://webdav.pcloud.com`), E-Mail, App-Passwort und Foto-Ordner (z. B. `/Fotos`) eintragen.
3. „pCloud verbinden“ – die Dateiliste wird einmalig eingelesen (Metadaten lokal in IndexedDB, Bilder werden on demand geladen und als Thumbnail gecacht).

Hinweis: pCloud-WebDAV muss CORS erlauben (Standard bei `webdav.pcloud.com`). Falls dein Account das blockiert, nutze einen lokalen Proxy.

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
```
