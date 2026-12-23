# Tonfang

Web-App, die den Ton aus einem Video oder einer Audiodatei als MP3 speichert. Die Umwandlung läuft vollständig im Browser, es wird nichts hochgeladen.

## Funktionen
- Anfang und Ende wählen, Ausschnitt anhören
- MP3 mit 128, 192 oder 320 kbit/s
- Soundboard: Töne auf farbige Tasten legen, umbenennen, sortieren, löschen (gespeichert im Browser des Geräts)
- Sicherung: Soundboard als Datei speichern und auf einem anderen Gerät einspielen
- Installierbar, funktioniert danach offline
- Android: Videos über „Teilen“ direkt an die App schicken

Snapchat-Links oder die Snapchat-Sound-Bibliothek werden nicht unterstützt.

## Veröffentlichen
Alle Dateien in das Hauptverzeichnis des Repos legen, dann unter Settings → Pages den Branch `main` und `/ (root)` wählen.

Bei Änderungen die Version in `sw.js` und `index.html` erhöhen (dort auch hinter `?v=` bei den Skripten).

## Lizenz des Encoders
`lame.js` ist [@breezystack/lamejs](https://www.npmjs.com/package/@breezystack/lamejs), siehe `LAME-LIZENZ.txt`.
