# 3D-Spike: Technischer Durchstich nach 3D

Prototyp: [`prototypes/3d-spike/index.html`](../prototypes/3d-spike/index.html). Er lädt Three.js r187 per CDN, braucht also eine Internetverbindung. Einen Build-Schritt gibt es nicht.

## Ziel

Die zwei größten technischen Risiken auf dem Weg zum 3D-Spiel früh prüfen:

1. **Lässt sich das Modell 1:1 übertragen?** (Designregel 3) Die 3D-Szene soll exakt dieselbe Simulation nutzen wie der 2D-Spieltest, ohne zweites Modell.
2. **Läuft das auf dem iPhone?** Bildrate, Touch-Steuerung und Lesbarkeit in der Ich-Perspektive.

Ein Spieltest im engeren Sinn ist das nicht, es gibt keine Wertung. Gezeigt wird die Referenzaufstellung aus Spieltest 1.

## Was drin ist

- **Simulationskern ausgelagert:** [`prototypes/shared/sim.js`](../prototypes/shared/sim.js) enthält Fahrzeug, Welt, Szenarien, Aufstellung, Abstützung, Kinematik, Kollisionen, Bewertung und Referenzlösung, ohne Darstellungscode. Spieltest 1 und der 3D-Spike binden beide diese Datei ein. Beim Auslagern ist das Verhalten gleich geblieben: Referenzpläne, Zeiten, Punkte und Heatmap-Zellen sind für alle 6 Szenarien und 3 Zufalls-Seeds identisch (automatischer Vergleich alt gegen neu).
- **3D-Szene aus den Sim-Daten:** Bodenzonen, Bordsteine, Gebäude mit Fenstern pro Achse und Geschoss, Personen am Fenster, Rauch und Feuer nach dem Rauchmodell, Autos (SUV höher), Bäume mit ellipsoider Krone (dieselben Maße wie im Kollisionsmodell), Laternen, Zäune.
- **Drehleiter:** Fahrgestell, X-Abstützung mit Unterlegplatte bei weichem Untergrund, Drehturm mit Leiterheck, 4-teiliger Leitersatz (teleskopisch), Gelenkteil und Korb, der immer waagerecht bleibt. Die Pose (Drehen, Aufrichten, Ausfahren, Knicken) folgt derselben Kinematik wie `ladderFor()`.
- **Bedienung:** Ein Knopf pro Person fährt die Referenzpose an. Die Achsgeschwindigkeiten kommen aus `VEH` (1× oder 4×), die Reihenfolge ist: erst aufrichten, dann drehen und ausfahren. Dazu gibt es Regler für alle vier Achsen.
- **Live-Prüfung aus dem Sim-Kern:** Ausladung gegen zulässige Ausladung (`rmax`), Kollision von Leiter, Gelenk und Korb (`ladderCollide`), Rauch und Flammen, Leiterheck (`swingCheck`), Korb am Fenster.
- **Kameras:** Umlauf (Orbit), zu Fuß (Augenhöhe 1,75 m, WASD oder Touch-Joystick, mit Kollisionen) und aus dem Korb.
- **Messanzeige:** fps, Draw Calls und Dreiecke oben in der Leiste.

## Architektur

```
prototypes/
  shared/sim.js          Simulationskern (klassisches Skript → globales DLSim, in Node per require)
  st1-aufstellen/        2D-Spieltest, nutzt sim.js
  3d-spike/              Three.js-Darstellung, nutzt sim.js
tools/bundle.mjs         setzt lokale Skripte inline → eine einzelne HTML-Datei (für Artifacts)
```

- Koordinaten: Sim `(x, y, z)` wird zu three `(x, z, y)`, eine Sim-Drehung `ang` zu `rotation.y = -ang`. So entspricht die Draufsicht in 3D exakt der 2D-Karte.
- Lokal laufen die Prototypen weiter per Doppelklick (`file://`), weil `sim.js` kein ES-Modul ist.
- Für die Veröffentlichung: `node tools/bundle.mjs prototypes/3d-spike/index.html dist/3d-spike.html`

## Erste Messwerte (Headless-Chromium, Software-Rendering)

| Szenario | Draw Calls | Dreiecke |
|---|---|---|
| Neubau | ~160–210 | ~5k |
| Wohnblock mit Risalit | ~270 | ~8k |

Die Werte sind weit unter dem, was ein aktuelles iPhone schafft. Die fps aus dem Headless-Test (20, ohne GPU) sagen nichts aus: **Der Wert vom iPhone fehlt noch.** Falls es eng wird, sind die Hebel klar: Autos, Bäume und Leitersprossen instanzieren, Schatten nur für das Fahrzeug, Pixel Ratio auf 1,5.

## Erkenntnisse

- **Designregel 3 hält.** Die 3D-Szene nutzt die Sim-Funktionen unverändert. Es gab keine einzige Anpassung am Modell, nur Darstellung.
- **Das Modell braucht für 3D mehr Geometrie, die es heute nicht kennt:** Dachform (heute flach, Kollision bis Dach +1 m), Fensterlaibung (die Person steht heute vor der Fassade), echte Bauteilmaße der Leiter (Breite, Höhe der Holme). Für das Spielgefühl ist das nötig, für die Wertung nicht.
- **Regler sind keine Leiterbedienung.** Für den Spike reichen sie, für ST3 braucht es eine Bedienung wie am Bedienstand (zwei Joysticks, Totmann, Achsen gleichzeitig) oder eine bewusst vereinfachte Touch-Steuerung. Das ist die Kernfrage von ST3.

## Feedback-Fragen zum Spike

1. Läuft es auf deinem iPhone flüssig? Bitte fps in der Umlauf- und in der Korbansicht ablesen.
2. Liest sich die Lage in 3D (Höhen, Abstände, Bäume) besser als in der 2D-Karte mit Fassadenansicht?
3. Stimmen die Proportionen von Fahrzeug, Leiter, Gelenkteil und Korb? Wie wirkt der Blick aus dem Korb?
4. Wie würdest du die Leiter im Spiel bedienen wollen: wie am echten Bedienstand oder vereinfacht?

## Vorschlag für die Roadmap (offen)

- ST3 (Leiterkinematik und Bedienung) direkt in 3D auf Basis dieses Spikes statt in 2D.
- ST2 (Abstützen) bleibt schlank in 2D mit Instrumenten.
- Der Übergang zwischen Spieltest 1 und 3D: Die eigene Aufstellung aus der 2D-Karte direkt in 3D ansehen. Ein „In 3D ansehen“-Knopf im Ergebnis ist der nächste kleine Schritt.
