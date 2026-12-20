# Spieltest 1: Aufstellen – Entwicklungsstand und Entscheidungen

Prototyp: [`prototypes/st1-aufstellen/index.html`](../prototypes/st1-aufstellen/index.html), ohne Build-Schritt, läuft am PC und auf dem iPhone. Die Simulationslogik (alles unter „Simulationsmodell“) liegt seit dem 3D-Spike in [`prototypes/shared/sim.js`](../prototypes/shared/sim.js) und wird von 2D und 3D gemeinsam genutzt.

## Versionen

| Version | Inhalt |
|---|---|
| v1 | 3 Szenarien, Abschreiten, Fassadenansicht, Reichweite und Lastmoment, Heatmap der Ideallösung |
| v2 | Freie Ausrichtung mit Wenden, Abstützung in 3 Stufen, Schwenkbereich des Leiterhecks, mehrere Personen nacheinander, Zufallseinsätze, Zeitmodell |
| v3 | Referenzfahrzeug mit Gelenkteil und X-Abstützung, Erreichbarkeit rein geometrisch, Anleiterarten frontal / Vertikalflucht / Horizontalflucht, Trupp mit Steckleiter, Go-Jacks, Unterfahren von SUVs, neue Szenarien (Eckhaus, Risalit, lange Front) |

## Designregeln (aus den Spieltests)

1. **Jedes Szenario ist von einer Drehleiter-Stellung lösbar.** Personen bis 2. OG kann zusätzlich der Trupp mit Steckleiter übernehmen. Szenarien, die zwingend ein Umsetzen erfordern, gibt es nur selten und bewusst als Sonderlage.
2. **Frontal anleitern ist bevorzugt.** Eine Stellung, von der aus mehrere Ziele (auch an verschiedenen Gebäudekanten) erreichbar sind, ist besser als mehrere frontale Stellungen mit Umsetzen.
3. **Die Erreichbarkeit hängt nur von den Fähigkeiten der Leiter und den Hindernissen ab.** Es gibt keine Winkelregeln. Die Anleiterart wird aus der Geometrie abgeleitet und fließt nur in die Bewertung ein. So lässt sich das Modell 1:1 nach 3D übertragen.
4. **Weder Fahrzeug noch Stützteller dürfen auf dem Gehweg stehen.** Eine ausdrücklich gekennzeichnete, befahrbare Aufstellfläche ist als spätere Option vorgesehen.
5. **Zeiten sind im 2D-Prototyp der Preis einer Entscheidung.** In der First-Person-Version führt man die Handgriffe selbst aus. Die Werte dienen dann als Richtwerte für die Animationen und für Aufgaben eines KI-Trupps.

## Referenzfahrzeug (Konfiguration `VEH`)

DLAK 23/12 mit Gelenkteil und X-Abstützung (Magirus-Vorbild, wie in der Wehr des Product Owners).

| Wert | Ansatz | Quelle |
|---|---|---|
| Abstützbreite | 2,40–5,20 m stufenlos, pro Stütze 1,25–2,60 m ab Fahrzeugmitte („Kontur“ bis „voll“) | Herstellerangaben / Feuerwehrberichte |
| Fahrzeug | 10,1 × 2,5 m, Drehkranz 2,3 m vor dem Heck | Herstellerangaben, gerundet |
| Leiter | Hauptleiter 6,0–26,5 m, Gelenkteil 4,0 m, Knick bis 75°, Aufrichtung −10 bis 75° | Schätzwerte |
| Korb | 1,9 m breit, 1,0 m tief, dreht sich nicht gegenüber der Leiter | Schätzwerte |
| Zulässige Ausladung bei voller Abstützung | 18 / 16 / 14 / 12 m bei 1 / 2 / 3 / 4 Personen im Korb, kleiner zur schmal abgestützten Seite | Schätzwerte, an Arbeitsbereichsdiagramm kalibrieren |
| Unterfahren | nur hohe Fahrzeuge (ab SUV), Teller darf kein Rad treffen; Pkw, Bordstein und Mäuerchen nicht | PO-Feedback |

Offen: Kalibrierung an einem echten Arbeitsbereichsdiagramm (Ausladung über Abstützbreite und Korblast). Später sollen weitere Leitern wählbar sein, z. B. mit waagerecht-senkrechter Abstützung nach Metz-Vorbild.

## Simulationsmodell (Kurzspezifikation für den Unity-Port)

- **Aufstellung:** Fahrzeugkontur in drei Teilen (Heck, Aufbau, Führerhaus). Kollisionen werden mit dem jeweiligen Bauteil gemeldet. Die Fahrzeugkontur darf nur auf der Fahrbahn stehen.
- **Abstützung:** Auto wählt pro Stütze die breiteste Stellung ohne Warnung (z. B. Bordsteinkante), manuell geht es in 10-cm-Schritten. Die zulässige Ausladung ergibt sich richtungsabhängig aus dem Abstand des Drehkranzes zur Kippkante des Stützpolygons.
- **Korbhöhe am Fenster:** Oberkante Korbbrüstung (1,10 m) auf Oberkante Fenstersims, Toleranz ±20 cm (seit 3D-Spike v2, vorher Korbboden 0,15 m unter dem Sims).
- **Gelenk:** erst nutzbar ab 10,0 m Leiterlänge (Leitersatz bis zum Gelenk ausgefahren, Schätzwert), seit 3D-Spike v2.
- **Korb an der Fassade:** Eine Korbkante liegt mit etwa 0,3 m Abstand an der Fassade und überdeckt das Fenster um mindestens 0,5 m. Gesucht wird über die Azimutrichtung (±24°).
- **Kinematik:** Für die Korbposition wird der Knickwinkel des Gelenkteils in 5°-Schritten probiert und daraus Hauptleiterlänge und Aufrichtwinkel berechnet. Gewählt wird die erste Lösung ohne Kollision (Gebäude, Baumkronen, Laternen, Flammen), möglichst auch ohne Rauch.
- **Drehbereich:** Das Leiterheck (Radius 2,4 m) schwenkt von der Ruhelage zur Arbeitsrichtung. Beide Drehrichtungen werden geprüft.
- **Anleiterart:** frontal ≤ 20°, Vertikalflucht ≥ 70°, dazwischen schräg (Winkel zwischen Leiter und Fassadennormale). Horizontalflucht liegt vor, wenn die Leiter an einer vorspringenden Gebäudekante vorbeiführt (≤ 2 m). Kombinationen werden entsprechend benannt.
- **Bewertung pro Person:** 100 Punkte abzüglich Art (frontal 0 bis wenige Punkte, Vertikalflucht ab 8, schräg ab 16, Horizontalflucht 4), Rauch 25, Reserve beim Lastmoment unter 2 m, Aufrichtung über 70° und Warnungen an den Stützen.
- **Gesamtwertung:** Qualität 50 % (im Vergleich zum Referenzplan), Planung 25 % (−25 pro zusätzlicher Aufstellung, −10 pro Fehlversuch), Zeit 25 % (Referenzzeit geteilt durch Einsatzzeit bis zur letzten Rettung).
- **Referenzplan:** Rasterlösung (1 m × 12 Ausrichtungen), danach werden Varianten mit und ohne Trupp verglichen: wenigste Stellungen, dann Punkte, dann Zeit.

## Zeitmodell (Konfiguration `TIME`)

| Schritt | Zeit |
|---|---|
| Anfahrt | 4 m/s Manhattan-Distanz + 10 s |
| Abstützen | 75 s, +15 s pro Unterlegplatte, Wenden +60 s |
| Abbau / Umsetzen | +60 s |
| Leiterbewegung | Drehen 7°/s, Aufrichten 4°/s, Ausfahren 0,9 m/s, Gelenk 6°/s |
| Rettung je Person | Anfahren 15 s, Übernahme 30 s, Absetzen 20 s, plus Rückweg |
| Go-Jacks pro Auto | 6:00 (1 min holen, 3 min aufbocken, 2 min wegschieben) |
| Trupp mit Steckleiter | 4:00, läuft parallel zur Drehleiter, Brüstung bis 7,2 m |

Ein Trupp steht zur Verfügung: für Go-Jacks oder für eine Rettung mit der Steckleiter.

## Feedback-Log

**Runde 1 (v1):**
- Abstand zur Fassade als Anzeige ist hilfreich.
- Klassische Anleiterarten sollen mehr Punkte geben.
- Diagonal aufstellen muss möglich sein, gegen die Fahrtrichtung kostet es Zeit (Wenden).
- Stützen teilweise ausfahren können, das Leiterheck schwenkt über die Fahrzeugkontur.
- Mehr Abwechslung, mehrere Personen, Personen auch an der Giebelseite.
- Kein Stützteller auf dem Gehweg.

**Runde 2 (v2):**
- Wenden kann nötig sein, wenn sonst das Führerhaus in einem geparkten Auto stünde. Gegen eine zweite Aufstellung abwägen.
- Zwei Personen mit Umsetzen sind unrealistisch. Eine Person im 2. OG übernimmt die tragbare Leiter.
- Anleiterarten: frontal (90° zur Fassade), Vertikalflucht, Horizontalflucht (Ziel hinter einer vorspringenden Kante) und Kombinationen. In 3D zählen nur noch die Fähigkeiten der Leiter und die Hindernisse.
- Fahrzeug auf dem Gehweg geht nicht.
- Abstützen innerhalb der Kontur ist möglich (X-Abstützung). Referenzfahrzeug wie in der eigenen Wehr: Magirus mit Vario-X-Abstützung. Später sollen Leitern wählbar sein.
- Geparkte Autos würde man mit Go-Jacks entfernen. Zeiten: 1 + 3 + 2 min.
- Unterfahren nur bei hohen Fahrzeugen ab SUV.
- Alle Ziele eines Szenarios sollen von einer Stellung erreichbar sein.

## Offene Punkte

- Kalibrierung der Ausladung an einem echten Arbeitsbereichsdiagramm
- Fahren und Einweisen (Spieltest 2 und 5), Wenden abhängig vom Straßennetz statt pauschal
- Befahrbare Aufstellflächen nach DIN 14090 als Szenario-Option
- Wählbare Leitern (Konfigurationen)
