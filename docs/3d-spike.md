# 3D-Spike: Technischer Durchstich nach 3D

Prototyp: [`prototypes/3d-spike/index.html`](../prototypes/3d-spike/index.html). Er lädt Three.js r187 per CDN, braucht also eine Internetverbindung. Einen Build-Schritt gibt es nicht.

## Versionen

| Version | Inhalt |
|---|---|
| v1 | Gemeinsamer Sim-Kern, 3D-Szene, Referenzpose per Knopf, Regler, Kameras Umlauf / zu Fuß / Korb |
| v2 | Bedienstand im Korb (zwei Joysticks, Taster „Nächste Grenze“, Anzeige wie am Bedienstand), Person im Fenster, Anleiterkriterium Brüstung/Sims, Gelenk erst bei ausgefahrenem Leitersatz, Kollision = Game Over |

## 3D-Modell der Drehleiter (Blender)

Die Drehleiter kommt jetzt als GLB aus Blender (`tools/blender/build_dlk.py`), erzeugt aus `VEH`. Der Loader ersetzt die Platzhalter aus Quadern; Gruppen, Drehpunkte und `applyPose()` bleiben gleich. Fehlt das Modell, bleibt der Platzhalter. Vertrag, Werkzeugkette und Detailstufen: [`asset-contract.md`](asset-contract.md). Für automatisierte Bildprüfungen gibt es `window.__dlTest` (Referenzaufstellung, Pose, Kamera).

**Sim-Kern-Anpassung für das Modell:** `pivotH` 2,85 → 2,65 m, `cabTop` 2,73 → 2,58 m, `swingZ` 2,6 → 2,4 m, Eigenkontur gestuft (`podestTop`, `podestEnd`, `bodyTop` 2,50 m). Referenzlösungen: gleiche Stellplätze, Anleiterarten und Punkte; Zeiten höchstens +1 s. `check-rescue` akzeptiert beim direkten Absenken nach hinten jetzt den ersten freien Schwenkwinkel innerhalb ±40°, weil bei „Wohnblock mit Risalit“ ein geparktes Auto genau hinter dem Fahrzeug steht.

**Offene Spielentscheidung:** Das Referenzfahrzeug (Remscheid, Magirus DLK 23-12 Vario CS) hat laut Datenblatt kein Gelenkteil. Das Spiel modelliert eines.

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

## v2: Bedienstand und neue Regeln (aus PO-Feedback)

- **Joysticks (mit OTA 12 korrigiert):** links Drehen (◀ ▶), Neigen (▲ / vor) und Aufrichten (▼ / zurück); rechts Ausfahren (▲ / vor) und Einfahren (▼ / zurück). Gelenk strecken/abwinkeln (◀ ▶) bleibt als Spielbelegung rechts erhalten; die genaue seitliche Belegung ist am konkreten Gelenkmodell noch zu bestätigen. Die Geschwindigkeit hängt vom Ausschlag ab (quadratische Kennlinie). Tastatur weiterhin W/S = Aus-/Einfahren, A/D = Drehen, I/K = Aufrichten/Neigen, J/L = Strecken/Abwinkeln. Gamepad wie Touch. Der Taster ist die Leertaste bzw. die A-Taste am Gamepad. Quellen siehe `ios/README.md` (OTA 12).
- **Korbbetrieb mit Abschaltgrenzen 3, 2 und 1 Person:** Der Lastmomentbegrenzer stoppt an der aktiven Grenze. Der Taster „Nächste Grenze“ schaltet weiter (bei Magirus: eingeschränkter Korbbetrieb zur Ausladungserweiterung). Zurück auf die vorherige Grenze geht es automatisch, sobald man mindestens 0,3 m innerhalb der vorherigen Grenze ist (Annahme).
- **Bedienstand-Anzeige:** Ampelbalken Ausladung/zulässig, Korbhöhe, Ausladung, Leiterlänge, Aufrichtung, Drehung, Gelenk, Benutzungsfeld (Seitenansicht mit den Grenzen 3/2/1 Pers.) und eine Meldezeile. Ein Tipp auf den Titel verkleinert die Anzeige.
- **Person im Fenster:** Die Wände sind jetzt Schalen mit echter Fensteröffnung, dahinter liegt ein Raum. Die Person steht innen, davor sitzt ein Fenstersims.
- **Angeleitert**, wenn der Korb am Fenster ist und die Oberkante der Korbbrüstung höchstens 20 cm von der Oberkante des Fenstersimses entfernt ist (`VEH.korbTol`). Die Referenzlösung zielt jetzt ebenfalls darauf: Korbboden = Sims − 1,10 m (`VEH.korbH`). Vorher lag der Korbboden 0,15 m unter dem Sims.
- **Gelenkregel:** In der Ruhelage ist der Leitersatz vollständig eingezogen. Das Gelenk lässt sich erst knicken, wenn der Leitersatz bis zum Gelenk ausgefahren ist (`VEH.bendMinL` = 10,0 m, Schätzwert). Eingefahren wird erst, wenn das Gelenk gestreckt ist. Das gilt für Joysticks, Regler, die automatische Anfahrt und die Referenzlösung im Sim-Kern.
- **Kollision = Game Over:** Leitersatz, Gelenk, Korb oder Leiterheck dürfen in Gebäude, Bäume oder Laternen fahren, das beendet aber den Einsatz. Danach Neustart in der Ruhelage. Das gilt für Joysticks, Tastatur, Gamepad und Regler. Lastmoment und Boden sperren weiterhin, so wie die Maschine selbst.

**Auswirkung auf Spieltest 1 (Repo-Stand, das ST1-Artifact ist noch v3):** Beide Regeln stecken im gemeinsamen Sim-Kern und ändern deshalb die Referenzlösungen. Bei „Neubau“ ist frontal nicht mehr erreichbar, weil die Leiter ohne Gelenk mindestens 10 m lang ist und die gegenüber parkenden Autos den nötigen Abstand verhindern. Die Referenz ist dort jetzt Vertikalflucht. Die Szenario-Tipps passen an dieser Stelle noch nicht. Alle festen Szenarien bleiben von einer Stellung lösbar.

## Stand und offene Punkte (für die nächste Sitzung)

1. **Werte vom PO bestätigen:** Ab welcher Leiterlänge ist das Gelenk frei (`bendMinL`, heute 10,0 m)? Stimmt die seitliche Zuordnung für den Gelenkarm am konkreten Modell? Wie wird die Grenze zurückgeschaltet?
2. **Neubau-Szenario** an die neuen Regeln anpassen: Tipps ändern oder Parken gegenüber reduzieren, damit frontal wieder möglich ist.
3. **iPhone-Messung** (fps in Umlauf und Korb) steht noch aus.
4. **„In 3D ansehen“** aus dem Ergebnis von Spieltest 1, mit der eigenen Aufstellung.
5. **ST1-Artifact** erst nach dem v3-Test auf den neuen Sim-Stand bringen.
6. Später: Totmannschalter, Bedienung am Hauptbedienstand, Korbdrehung, Wind und Schwingung.

## Feedback-Fragen zum Spike

1. Läuft es auf deinem iPhone flüssig? Bitte fps in der Umlauf- und in der Korbansicht ablesen.
2. Liest sich die Lage in 3D (Höhen, Abstände, Bäume) besser als in der 2D-Karte mit Fassadenansicht?
3. Stimmen die Proportionen von Fahrzeug, Leiter, Gelenkteil und Korb? Wie wirkt der Blick aus dem Korb?
4. Wie würdest du die Leiter im Spiel bedienen wollen: wie am echten Bedienstand oder vereinfacht?

## Vorschlag für die Roadmap (offen)

- ST3 (Leiterkinematik und Bedienung) direkt in 3D auf Basis dieses Spikes statt in 2D.
- ST2 (Abstützen) bleibt schlank in 2D mit Instrumenten.
- Der Übergang zwischen Spieltest 1 und 3D: Die eigene Aufstellung aus der 2D-Karte direkt in 3D ansehen. Ein „In 3D ansehen“-Knopf im Ergebnis ist der nächste kleine Schritt.
