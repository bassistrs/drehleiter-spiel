# Drehleiter.Sim

Einsatz-Simulation rund um die Drehleiter: Aufstellung planen, abstützen, anleitern, retten. Gespielt wird als Drehleiterführer oder als Maschinist, jeweils in First-Person.

- **Konzept (visuell):** [`konzept/index.html`](konzept/index.html), im Browser öffnen. Enthält einen interaktiven Mini-Prototyp, der Aufstellung und Arbeitsbereich in der Seitenansicht zeigt.
- **Vorgehen:** Prototypen laufen im Browser (TypeScript, Canvas 2D, später Three.js). Nach jeder Phase gibt es einen gemeinsamen Spieltest. Das finale Spiel entsteht in Unity mit iOS-Export.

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
