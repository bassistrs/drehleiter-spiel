# Asset-Vertrag: 3D-Modell der Drehleiter

Das Modell ist keine Dekoration: Kollisionen, Lastmoment und Anleitern rechnet der Sim-Kern (`prototypes/shared/sim.js`) mit den Maßen aus `VEH`. Das Modell muss deshalb exakt dieselben Drehpunkte und Hüllmaße haben, sonst passt das Bild nicht zur Simulation. Dieser Vertrag legt fest, was ein Modell erfüllen muss, egal ob es per Skript, von Hand in Blender oder von einem 3D-Artist entsteht. `node tools/check-model.cjs` prüft ihn automatisch.

## Werkzeugkette

```
prototypes/shared/sim.js (VEH)
        │  (Node liest die Maße)
        ▼
tools/blender/build_dlk.py ──► prototypes/shared/assets/dlk.glb   (Quelle, in jedem glTF-Viewer prüfbar)
                                        │  node tools/embed-model.cjs
                                        ▼
                               prototypes/shared/dlk-model.js     (base64, generiert)
                                        │  <script> in 3d-spike/index.html, inline im iOS-Bundle
                                        ▼
                               GLTFLoader.parse → ersetzt die Platzhalter-Geometrie
```

```sh
pip install bpy                       # Blender als Python-Modul (getestet: 5.3.1, Python 3.13)
python tools/blender/build_dlk.py     # oder: blender -b -P tools/blender/build_dlk.py
node tools/embed-model.cjs
node tools/check-model.cjs
npm --prefix ios/tools run build      # iOS-/OTA-Bundle
```

Der Build ist deterministisch (gleiche Eingaben → byte-identisches GLB).

## Format

| Punkt | Festlegung | Grund |
|---|---|---|
| Datei | glTF 2.0 binär (GLB), Texturen eingebettet (PNG) | Three.js heute, Unity (glTFast) später |
| Einheiten | Meter | wie der Sim-Kern |
| Achsen in Blender | X = Fahrtrichtung bzw. entlang der Leiter, Y = links, Z = oben | ergibt nach dem Export (+Y oben) exakt die lokalen Achsen der Three.js-Gruppen |
| Achsen im GLB / Three.js | x = vorn, y = oben, z = rechts | `buildSupports()`: linke Stützen bei z < 0 |
| Kompression | **keine** Draco-, Meshopt- oder KTX2-Erweiterung | Die iOS-App erlaubt per CSP weder WebAssembly noch `fetch` (`connect-src 'none'`, geprüft in `OTAStore.swift`). Erlaubt wäre später `KHR_mesh_quantization`, die ohne Decoder auskommt. |
| Budget | ≤ 60.000 Dreiecke, GLB ≤ 1,5 MB | iPhone über WKWebView; Ziel ≤ 1 Draw Call je Material und Teil |
| Texturen | laden per `<img>` aus `blob:` (`img-src blob:` erlaubt) | Im Loader ist dafür ein Plugin registriert, das auch in Chromium den `TextureLoader` erzwingt |

## Knoten und Drehpunkte

Das GLB enthält genau acht Wurzelknoten. Jeder Knoten hat die Identität als Transformation, die Geometrie liegt im lokalen System der gleichnamigen Gruppe in `prototypes/3d-spike/index.html`. Die Pose setzt weiter allein `applyPose()`.

| Knoten | Gruppe im Spiel | Ursprung (0,0,0) | Bewegung durch das Spiel |
|---|---|---|---|
| `DLK_truck` | `truck` | Drehkranzmitte am Boden | Stellplatz, Fahrzeugrichtung |
| `DLK_turret` | `turret` | Leiterdrehpunkt auf Höhe `pivotH` | Drehen (y-Achse) |
| `DLK_sec0` … `DLK_sec3` | `secs[k]` | Fuß des Leiterteils k auf der Leiterachse; Untergurt-Unterkante bei y = −0,10 | Ausfahren (x); die Gruppe sitzt bei y = 0,035·k, Aufrichten über `main` |
| `DLK_arm` | `arm` | Gelenkachse auf der Leiterachse | Knicken (z-Achse) |
| `DLK_korb` | `korb` | Leiterspitze (Ende Gelenkteil) | wird waagerecht gehalten; in Fahrstellung um 90° hochgeklappt um den Klapppunkt (0,27 / −0,33) im Korbsystem (`KORB_FOLD`, `placeKorb()`), klappt bis 4° Aufrichtung aus |

Was das Spiel weiterhin selbst erzeugt: die Ausleger der X-Abstützung (variable Breite je Stütze), die Personen im Korb und die orange Markierung der Fassadenseite.

## Hüllmaße (aus `VEH`, automatisch geprüft)

| Teil | Bedingung |
|---|---|
| Fahrzeug | steht auf y = 0; Höhe ≤ `overallH` (3,25 m); x von −`rear` (−1,45) bis `len − rear` (6,62), Anbauteile ±0,1 m; Breite ≤ `wid` (2,50 m), mit Spiegeln ≤ 3,02 m |
| Drehturm | Leiterheck nicht hinter −`swingR` (1,40 m), oben ≤ `overallH` |
| Leiterteil k | Länge 7,00 m, Breite ≤ 1,05 − 0,11·k, jedes Teil passt in das vorherige; in Fahrstellung oben ≤ `overallH` und unten über dem Fahrerhausdach (`cabTop`) |
| Gelenkteil | Länge `arm` (4,00 m), schmaler als Leiterteil 4 |
| Korb | Boden-Oberkante bei −`korbDrop` (−0,90 m), Breite ≤ `korbW` (1,90 m), Tiefe ≤ `korbD` (1,00 m); eingeklappt oben ≤ `overallH`, vorn innerhalb `totalLen`, hinten vor der Fahrerhausfront |

Daraus folgt die Grenze für die Optik: Der Leitersatz liegt in Fahrstellung zwischen Fahrerhausdach (`cabTop` 2,58 m) und Fahrzeughöhe (3,25 m). Mit dem Leiterdrehpunkt bei 2,65 m sind das 0,02 m unter und 0,60 m über der Achse, also 0,62 m Holmhöhe für das Grundteil. (Bis Dezember 2026: `pivotH` 2,85 m und `cabTop` 2,73 m, damit nur 0,50 m. Die Absenkung um 0,20 m ändert die Referenzlösungen kaum: gleiche Stellplätze, Anleiterarten und Punkte, Zeiten höchstens 1 s länger.)

**Aufbau gestuft (wie beim Vorbild):** hoher Geräteraum hinter dem Fahrerhaus (bis `bodyTop` 2,50 m), dahinter ein Podest bis `podestEnd` (2,05 m vor dem Drehpunkt) mit Oberkante `podestTop` 1,65 m inklusive Drehkranz. Das Drehgestell überbrückt den Abstand vom Podest zum Leiterdrehpunkt. Sim-Kern (`vehicleContour`: Quader „Podest“ und „Aufbau“) und Blender-Skript lesen dieselben Werte aus `VEH`.

## Lackierung und Marken

Das Modell ist bewusst markenneutral:

- keine Hersteller-, Fahrgestell- oder Stadtlogos, kein Wappen, keine Funkrufnamen, keine Schriftzüge
- Grundfarbe Tagesleuchtrot (bewusst nicht exakt RAL 3024), Stoßfänger, untere Fahrerhausfront und vordere Kotflügel weiß, weiße Konturmarkierung unten und oben am Aufbau, Heck, Stützkästen und Korbfront rot-weiß schraffiert (DIN-Muster), Rollläden alu, Leitersatz alu mit roten Kopfstücken, gelber Stromerzeuger am Leiterheck
- weggelassen gegenüber dem Vorbild: Schriftzüge „FEUERWEHR“ (Front) und „FEUERWEHR REMSCHEID“ (Leitersatz), Hersteller-Logos von Fahrgestell und Aufbau, „112“-Tafel am Korb, Kennzeichen
- Fahrerhaus: generische Frontlenker-Kabine mit geneigter Front, keine Nachbildung eines bestimmten Kühlergrills

Formvorbild ist eine DLK 23/12 auf einem zweiachsigen 14-t-Fahrgestell, nicht ein bestimmtes Fahrzeug.

## Referenzfahrzeug

Florian Remscheid 01 DLK23 02, Quelle: [bos-fahrzeuge.info](https://bos-fahrzeuge.info/einsatzfahrzeuge/23579/Florian_Remscheid_01_DLK23_02)

| Wert | Referenz | Spielmodell (`VEH`) |
|---|---|---|
| Fahrgestell | Iveco FF 150 E 28, 4x2, 14 t, 202 kW | zweiachsig, Radstand 4,815 m |
| Länge / Breite / Höhe | 9.700 / 2.500 / 3.250 mm | 9,70 / 2,50 / 3,25 m ✓ |
| Hubrettungssatz | Magirus DLK 23-12 Vario CS | DLK 23/12 **mit Gelenkteil** (siehe unten) |
| Nennrettungshöhe / Nennausladung | 23 m / 12 m | 23/12 |
| Max. Aufrichtewinkel | 75° | `aMax` 75° ✓ |
| Abstützung | Vario, 2.400 bis 5.200 mm, einzeln steuerbar | 2,40 bis 5,20 m, stufenlos pro Stütze ✓ |
| Korb | RK 270, 3 Personen, 270 kg | 3 Personen ✓ |
| Korb-Ausstattung | 2 Flutlichter, Wasserwerfer 1.600 l/min, Krankentragehalterung | Flutlichter und Wasserwerfer modelliert, Tragehalterung fehlt noch |
| Kennleuchten | 3 Doppelblitz, davon eine am Heck | 2 vorn auf dem Dach, 1 am Heck ✓ |

**Aus den Fotos (11 Aufnahmen, bos-fahrzeuge.info, nicht im Repository: Urheberrecht der Fotografen):**

- Drehturm mit Hauptbedienstand am Heck, Leitersatz liegt nach vorn über dem Fahrerhaus ✓
- Korb in Fahrstellung **eingeklappt**: Der Boden steht senkrecht vor der Leiterspitze, die Unterseite mit Warnmarkierung zeigt nach vorn. Umgesetzt als reine Darstellung (`placeKorb()`), der Sim-Kern rechnet weiter mit dem waagerechten Korb.
- Leitersatz als hohes Fachwerk (deutlich höher als die 0,40 m, die `pivotH` heute zulässt)
- Aufbau: hoher Geräteraum direkt hinter dem Fahrerhaus, dahinter niedriges Podest mit Drehkranz und großem Drehgestell, Hauptbedienstand mit Sitz hinten links ✓ (umgesetzt)
- Fahrerhaus: Frontlenker, eine Sitzreihe (Besatzung 1/1), hoch bauend, Trittstufen unter der Tür

**Abweichung:** Laut Datenblatt hat das Referenzfahrzeug einen starren Leitersatz (DLK, nicht DLAK). Das Spiel modelliert seit Spieltest 1 ein Gelenkteil. Das ist eine Spielentscheidung, die zu klären ist (siehe `docs/3d-spike.md`).

## Detailstufen (Roadmap)

| Stufe | Inhalt | Stand |
|---|---|---|
| 0 Grobform | Gelenkkette, Hüllmaße, Grundmaterialien, Fachwerk-Leiter, Korb mit Bedienpult, Farbschema nach Fotos, gestufter Aufbau, Klappkorb | **erledigt** (≈ 7.400 Dreiecke) |
| 1 Ich-Perspektive | Korb (Gitter, Tür, Tragehalterung, Pult mit Anzeige), Leiterholme mit echter Höhe (braucht `pivotH`), Sprossenprofil | offen |
| 2 Fahrzeug | Drehturm mit Hydraulikzylindern (zur Laufzeit ausgerichtet), Stützen als Modellteile, Fahrerhaus-Innenraum für die Fahrerkamera, Rollladen-Details | offen |
| 3 Material und Licht | Environment-Map (`RoomEnvironment`), Normal-Maps für Riffelblech und Lack, Verschmutzung | offen |

## OTA 10 – Geometriekorrekturen und Grafik-Pass

- Untere Konturmarkierung endet an den Radläufen und Stützöffnungen. Die
  weiße Markierung ist Teil der Karosserie, nicht des sichtbaren Fahrgestellrahmens.
- Stützkästen sind unterhalb der Rollläden ausgespart und nach außen geöffnet.
  `VEH.supportMount` definiert den Ansatz (0,76 m), den Fußkopf (0,36 m)
  und den seitlichen Start (0,84 m). Darstellung und Eigenkontur nutzen beides.
  Das sind angenäherte Spielmaße, keine vermessenen Herstellervorgaben.
- Stützen mit Teleskopprofil, Zylinder, Teller und ggf. Unterlegplatte;
  Stützbreiten, Tellerpositionen und Bedienabläufe unverändert.
- Räder mit abgesetzter Lauffläche, Nabe und Radschrauben. Der Blender-Export
  enthält weiterhin dieselben acht Baugruppen/Pivots (ca. 9.500 Dreiecke).
- Grafik der gesamten Szene: offline erzeugte Himmelsreflexion, neutrale
  Tonwertabbildung, korrigierte Schatten, körnige Straßen- und Fassadenmaterialien,
  Fenster/Haustüren, gerundete Pkw (statische Geometrie nach Material gebündelt),
  Kronen, Personen, Rauch und Laternen. Keine neuen spielrelevanten Hindernisse.
- Renderbudget: DPR max. 1,75; Fahrzeug-Asset < 1,5 MB. Die tatsächliche
  Bildrate auf dem iPhone muss im nächsten Spieltest überprüft werden.
- Nächste Asset-Stufen: manuell ausgearbeitete Fahrzeugdetails, echte
  Fahrerhaus-Innenansicht, hochwertigere Albedo-/Normaltexturen und animierte
  Menschen. Die Darstellung bleibt bewusst stilisiert statt fotorealistisch.
