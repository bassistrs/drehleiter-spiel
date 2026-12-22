# Drehleiter.Sim

Einsatz-Simulation rund um die Drehleiter: Aufstellung planen, abstützen, anleitern, retten. Gespielt wird als Drehleiterführer oder als Maschinist, jeweils in First-Person.

- **Konzept (visuell):** [`konzept/index.html`](konzept/index.html), im Browser öffnen. Enthält einen interaktiven Mini-Prototyp, der Aufstellung und Arbeitsbereich in der Seitenansicht zeigt.
- **Vorgehen:** Prototypen laufen im Browser (TypeScript, Canvas 2D, später Three.js). Nach jeder Phase gibt es einen gemeinsamen Spieltest. Das finale Spiel entsteht in Unity mit iOS-Export.

## Spieltest 1: Aufstellen (Version 3)
[`prototypes/st1-aufstellen/index.html`](prototypes/st1-aufstellen/index.html) läuft ohne Build-Schritt am PC und auf dem iPhone. Die Simulationslogik liegt in `prototypes/shared/sim.js`. Entwicklungsstand, Designregeln, Fahrzeugwerte, Modell und Feedback-Log: [`docs/spieltest-1.md`](docs/spieltest-1.md).

- **Referenzfahrzeug:** DLAK 23/12 mit Gelenkteil und X-Abstützung (Magirus-Vorbild), Abstützung pro Stütze stufenlos von Kontur bis voll (2,40 bis 5,20 m)
- **Erreichbarkeit:** rein geometrisch (Korb als Quader, Gelenkteil, Kollisionen). Daraus ergibt sich die Anleiterart: frontal, Vertikalflucht, Horizontalflucht oder Kombinationen.
- **Szenarien:** Neubau, Altbau mit Rauch und SUV, Allee mit Vorgarten, Eckhaus mit Giebelseite, Wohnblock mit Risalit, lange Front mit vier Personen, Zufallseinsatz (Seed per `#seed-N`). Alle sind von einer Stellung lösbar.
- **Trupp:** entweder Go-Jacks (6:00 pro Auto) oder Steckleiter für eine Person bis 2. OG (4:00, parallel)
- **Wertung:** Qualität 50 %, Planung 25 %, Zeit 25 %, jeweils im Vergleich zum Referenzplan
- **Modi:** Ausbildung (mit Messhilfen und Vorschau) und Einsatz (nur Schritte zählen)
- **Steuerung:** WASD/Pfeiltasten, Touch-Joystick (links ziehen); im Ausbildungsmodus versetzt ein Klick auf die Karte die Figur direkt

**Feedback nach dem Spieltest:** Bitte „Ergebnis kopieren“ und dazu drei Antworten in den Chat:
1. Stimmt das fachlich? (Grenzen, Werte, Abläufe)
2. Hat das Abschreiten und Schätzen Spaß gemacht?
3. Was fehlt oder stört?

## 3D-Spike (technischer Durchstich)
[`prototypes/3d-spike/index.html`](prototypes/3d-spike/index.html) zeigt die Szenarien aus Spieltest 1 in Low-Poly-3D (Three.js). Die Drehleiter steht auf der Referenzposition, fährt per Knopf an die Fenster oder wird über Regler bewegt. Kameras: Umlauf, zu Fuß, aus dem Korb. Lastmoment, Kollisionen und Rauch kommen live aus demselben Simulationskern wie in 2D. Ziel, Erkenntnisse und Feedback-Fragen: [`docs/3d-spike.md`](docs/3d-spike.md).

## Projektstruktur
- `prototypes/shared/sim.js`: Simulationskern ohne Darstellung (Fahrzeug, Welt, Szenarien, Kinematik, Bewertung). Wird von 2D und 3D genutzt und ist die Vorlage für den Unity-Port.
- `prototypes/st1-aufstellen/`: 2D-Spieltest. `prototypes/3d-spike/`: 3D-Darstellung.
- `tools/blender/build_dlk.py`: erzeugt das 3D-Modell der Drehleiter (`prototypes/shared/assets/dlk.glb`) aus den Maßen des Sim-Kerns. Regeln, Drehpunkte und Prüfung: [`docs/asset-contract.md`](docs/asset-contract.md).
- `tools/bundle.mjs`: setzt `sim.js` inline und erzeugt eine einzelne HTML-Datei, z. B. zum Teilen: `node tools/bundle.mjs prototypes/3d-spike/index.html dist/3d-spike.html`

## Roadmap
| Phase | Inhalt | Darstellung |
|---|---|---|
| 0 | Konzept & Grundsatzentscheidungen | – |
| ST1 | Aufstellen: Drehkranzmitte bestimmen | 2D |
| Spike | Technischer 3D-Durchstich: gleicher Sim-Kern, Three.js, iPhone-Performance | Low-Poly 3D |
| ST2 | Abstützen: Untergrund, Stützbreite, Nivellierung | 2D + Instrumente |
| ST3 | Leiterkinematik & Bedienung (Touch/Gamepad) | 2D |
| ST4 | Anleitern aus dem Korb | Low-Poly 3D |
| ST5 | Rollenwechsel, Einweisung, KI-Partner | Low-Poly 3D |
| ST6 | Vertical Slice mit Bewertung & Debriefing | Browser |
| 7 | Port nach Unity, iPhone-Build (TestFlight) | 3D |
| 8 | Content, Qualität, Release | 3D |

Hinweis: Alle Fahrzeugwerte sind generisch und plausibel gewählt. Das Spiel ersetzt keine Ausbildung.
