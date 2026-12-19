# Drehleiter.Sim

Einsatz-Simulation rund um die Drehleiter: Aufstellung planen, abstützen, anleitern, retten. Gespielt wird als Drehleiterführer oder als Maschinist, jeweils in First-Person.

- **Konzept (visuell):** [`konzept/index.html`](konzept/index.html), im Browser öffnen. Enthält einen interaktiven Mini-Prototyp, der Aufstellung und Arbeitsbereich in der Seitenansicht zeigt.
- **Vorgehen:** Prototypen laufen im Browser (TypeScript, Canvas 2D, später Three.js). Nach jeder Phase gibt es einen gemeinsamen Spieltest. Das finale Spiel entsteht in Unity mit iOS-Export.

## Spieltest 1: Aufstellen
[`prototypes/st1-aufstellen/index.html`](prototypes/st1-aufstellen/index.html) ist eine einzelne HTML-Datei ohne Build-Schritt und läuft am PC und auf dem iPhone.

- Drei Szenarien: Neubau mit freier Straße, Altbau mit Rauch und Parkstreifen, Allee mit Vorgarten im 4. OG
- Modi: Ausbildung (mit Messhilfen) und Einsatz (nur Schritte zählen, jedes Umsetzen kostet 2:30 min)
- Auswertung: Reichweite, Lastmoment, automatische Abstützung (voll oder schmal), 3D-Kollision mit Bäumen, Laternen und Rauch, Heatmap der Ideallösung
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
