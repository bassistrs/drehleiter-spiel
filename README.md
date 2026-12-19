# Drehleiter.Sim

Einsatz-Simulation rund um die Drehleiter: Aufstellung planen, abstützen, anleitern, retten. Gespielt wird als Drehleiterführer oder als Maschinist, jeweils in First-Person.

- **Konzept (visuell):** [`konzept/index.html`](konzept/index.html), im Browser öffnen. Enthält einen interaktiven Mini-Prototyp, der Aufstellung und Arbeitsbereich in der Seitenansicht zeigt.
- **Vorgehen:** Prototypen laufen im Browser (TypeScript, Canvas 2D, später Three.js). Nach jeder Phase gibt es einen gemeinsamen Spieltest. Das finale Spiel entsteht in Unity mit iOS-Export.

## Spieltest 1: Aufstellen
[`prototypes/st1-aufstellen/index.html`](prototypes/st1-aufstellen/index.html) ist eine einzelne HTML-Datei ohne Build-Schritt und läuft am PC und auf dem iPhone.

Version 2 (nach dem ersten Feedback):
- Szenarien: Neubau, Altbau mit Rauch, Allee mit Vorgarten, Eckhaus mit Giebelseite (2 Personen), lange Front (3 Personen), Zufallseinsatz (Seed per `#seed-N`)
- Mehrere Personen werden nacheinander angefahren. Die Gesamtzeit setzt sich aus Anfahrt, Abstützen, Leiterbewegung, Rettung und Umsetzen zusammen.
- Freie Ausrichtung in 15°-Schritten. Gegen die Fahrtrichtung kostet Wenden +1:00.
- Abstützung pro Stütze: voll, halb oder eng. Der zulässige Arbeitsbereich schrumpft zur schmalen Seite. Dazu kommt eine Prüfung, ob das Leiterheck beim Drehen frei schwenkt.
- Stützteller auf dem Gehweg sind ein Fehler.
- Anleiterarten frontal, seitlich und schräg werden unterschiedlich bewertet. Klassische Arten bekommen mehr Punkte.
- Gesamtwertung: Qualität 50 %, Planung 25 %, Zeit 25 %, jeweils im Vergleich zum Referenzplan
- Modi: Ausbildung (mit Messhilfen) und Einsatz (nur Schritte zählen)
- Steuerung: WASD/Pfeiltasten, Touch-Joystick (links ziehen); im Ausbildungsmodus versetzt ein Klick auf die Karte die Figur direkt

**Feedback nach dem Spieltest:** Bitte „Ergebnis kopieren“ und dazu drei Antworten in den Chat:
1. Stimmt das fachlich? (Grenzen, Werte, Abläufe)
2. Hat das Abschreiten und Schätzen Spaß gemacht?
3. Was fehlt oder stört?

## Roadmap
| Phase | Inhalt | Darstellung |
|---|---|---|
| 0 | Konzept & Grundsatzentscheidungen | – |
| ST1 | Aufstellen: Drehkranzmitte bestimmen | 2D |
| ST2 | Abstützen: Untergrund, Stützbreite, Nivellierung | 2D + Instrumente |
| ST3 | Leiterkinematik & Bedienung (Touch/Gamepad) | 2D |
| ST4 | Anleitern aus dem Korb | Low-Poly 3D |
| ST5 | Rollenwechsel, Einweisung, KI-Partner | Low-Poly 3D |
| ST6 | Vertical Slice mit Bewertung & Debriefing | Browser |
| 7 | Port nach Unity, iPhone-Build (TestFlight) | 3D |
| 8 | Content, Qualität, Release | 3D |

Hinweis: Alle Fahrzeugwerte sind generisch und plausibel gewählt. Das Spiel ersetzt keine Ausbildung.
