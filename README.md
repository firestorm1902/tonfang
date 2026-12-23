# Tonfang

Web-App, die den Ton aus einem Video oder einer Audiodatei als MP3 speichert. Die Umwandlung läuft vollständig im Browser, es wird nichts hochgeladen.

## Funktionen
- Anfang und Ende wählen, Ausschnitt anhören
- MP3 mit 128, 192 oder 320 kbit/s
- Soundboard: Töne auf farbige Tasten legen, umbenennen, sortieren, löschen (gespeichert im Browser des Geräts)
- Fertige Töne nachträglich zuschneiden, lauter oder leiser machen
- Einzelne Töne als MP3 oder das ganze Soundboard als Datei teilen und auf einem anderen Gerät einspielen
- Soundboard per Link teilen: verschlüsselt in Firestore (Sammlung `tfShare`), 30 Tage gültig. Die Zugriffsregeln stehen in der gemeinsamen `firestore.rules` im Repo `wexhainis-stundentracker`
- Töne laufen zusammen mit anderer Musik (Spotify usw.), abschaltbar
- Wiedergabe in der Benachrichtigungsleiste pausieren und stoppen
- Aufnehmen mit dem Mikrofon, am PC auch Tab- oder Systemsound
- Freie Sounds suchen (Wikimedia Commons): gemeinfrei und CC0, auf Wunsch auch CC BY mit gespeicherter Quellenangabe
- Installierbar, funktioniert danach offline
- Android: Videos über „Teilen“ direkt an die App schicken

Snapchat-Links oder die Snapchat-Sound-Bibliothek werden nicht unterstützt.

## Veröffentlichen
Alle Dateien in das Hauptverzeichnis des Repos legen, dann unter Settings → Pages den Branch `main` und `/ (root)` wählen.

Bei Änderungen die Version in `sw.js`, `index.html` und `app.js` (Encoder) erhöhen (dort auch hinter `?v=` bei den Skripten).

## Lizenz des Encoders
`lame.js` ist [@breezystack/lamejs](https://www.npmjs.com/package/@breezystack/lamejs), siehe `LAME-LIZENZ.txt`.
