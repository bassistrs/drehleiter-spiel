# Drehleiter.Sim – iPhone-Spieltest (0.1.3, Build 4)

Ein minimales iOS-Testprojekt für den bestehenden **3D-Spike v2**. SwiftUI öffnet die lokal mitgelieferte HTML-Datei über eine native WKWebView mit aktiviertem JavaScript. Three.js r187, OrbitControls und Simulationskern sind eingebettet; für das Spiel ist kein Internetzugang nötig. Die Spielphysik und die Szenarien bleiben identisch zur 3D-Quelle. Zusätzlich wurden Fehlerdiagnose, eingebettete Gamepad-Kompatibilität und iPhone-Bedienflächen aus dem vorherigen Preview-Export übernommen.

## Cloud-Build ohne Mac (empfohlen)

Dieses native Projekt ist zusätzlich für Expo EAS vorbereitet. Der bestehende private Family-App-Build-Runner verwendet seine Apple-/Expo-Secrets ausschließlich für das separate Projekt `drehleiter-sim`. Es wird kein Expo-/React-Native-Framework in die App integriert. Der erste signierte Store-Build erzeugt bei ausreichenden Apple-Rechten das Provisioning-Profil. Der App-Store-Connect-Eintrag für `de.bassistrs.drehleitersim` muss vor dem non-interaktiven Submit existieren; danach wird mit seiner numerischen Apple-ID über EAS zu TestFlight hochgeladen. Keine Zugangsdaten im öffentlichen Repository ablegen.

## Alternativer lokaler Test auf einem Mac

1. Auf dem Mac Xcode öffnen und unter **Xcode → Settings → Accounts** mit dem Apple Developer Account anmelden.
2. Auf dem Mac dieses Repository auschecken (Branch `codex/ios-testflight`) und `ios/DrehleiterSim.xcodeproj` öffnen.
3. Ziel **DrehleiterSim** wählen, **Signing & Capabilities** öffnen, **Automatically manage signing** belassen und dein Apple-Developer-Team wählen.
4. Vor der ersten Registrierung den vorgeschlagenen Bundle Identifier `de.bassistrs.drehleitersim` prüfen; falls er bereits belegt ist, einen eindeutigen eigenen Identifier verwenden. Nach Registrierung für weitere Builds unverändert lassen.
5. iPhone anschließen, entsperren und bei Bedarf Computer vertrauen sowie Entwicklermodus aktivieren. In Xcode das iPhone als Run Destination wählen und **Run** drücken. Alternativ zunächst den iPhone-Simulator wählen (WebGL- und Performance-Test auf echter Hardware bleibt wichtig).
6. Testen: Start bis zur 3D-Szene, Szenario-Wechsel, Umlauf / Zu Fuß / Korb, Joysticks, Grenze, Anleitern, Kollision, Hoch- und Querformat, Flugmodus, App im Hintergrund und wieder öffnen. FPS ablesen und Auffälligkeiten mit Screenshot notieren.

## Interne TestFlight-Verteilung

- App Store Connect: einen neuen iOS-App-Eintrag **Drehleiter.Sim** mit demselben registrierten Bundle Identifier und einer eindeutigen SKU anlegen (z. B. `DLSIM-IOS`).
- Xcode: generisches iOS-Gerät als Ziel, **Product → Archive**. Im Organizer **Distribute App** wählen, über App Store Connect als internen TestFlight-Build hochladen (kein öffentlicher App-Store-Release).
- In App Store Connect den Build nach Verarbeitung unter **TestFlight → Internal Testing** einer internen Gruppe zuordnen und deinen Account als Tester hinzufügen. Gegebenenfalls die Export-Compliance-Fragen anhand der tatsächlichen App beantworten. Keine Annahmen zu App-Store-Freigaben oder Verschlüsselung eintragen.
- Auf dem iPhone TestFlight öffnen, Einladung annehmen und Build installieren. Für spätere Uploads mindestens die Buildnummer (`CURRENT_PROJECT_VERSION`) erhöhen.

Apple-Dokumentation: [Interne TestFlight-Tester](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers/) · [Entwicklermodus](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device/). Apple-Team, App-Store-Connect-Eintrag und interne Testgruppe sind inzwischen eingerichtet; Zugangsdaten befinden sich nicht im Spiel-Repository.

## Weiterentwicklung

Das kompilierte Spiel `DrehleiterSim/Game/DrehleiterGame.html` wird im Projekt mitgeliefert, sodass Xcode ohne Node und ohne CDN bauen kann. Nach Änderungen an `prototypes/3d-spike/index.html` oder `prototypes/shared/sim.js` den Export aktualisieren:

```sh
cd ios/tools
npm ci
npm run build
```

Der Export nutzt exakt festgelegte Three.js- und esbuild-Versionen und erzeugt eine einzelne HTML-Datei mit klassischen Skripten. Three.js steht unter MIT-Lizenz, deren Hinweise erhalten bleiben. Das iOS-Projekt ist bewusst noch keine final gestaltete App. Die fachlichen Fahrzeugwerte sind weiterhin Simulator-Schätzwerte, kein Ersatz für Ausbildung oder Herstellerdiagramme.

Der Web-Bundle wurde im mobilen Chromium-Test mit offline und sandboxed iframe gerendert; der native iOS-Build soll in der EAS-Cloud erfolgen; die tatsächliche WebKit-/GPU-Leistung bleibt erst auf dem iPhone verifizierbar.

## Interner OTA-Testkanal (ab Build 3)

Die native App bleibt SwiftUI/WKWebView. Der separate EAS-Build-Profileintrag
`testflight` verwendet das Xcode-Schema `DrehleiterSimInternal` und die
Konfiguration `InternalTest`. Nur darin wird `DLSIM_OTA_TEST` gesetzt. Der
normale Release-Build (auch EAS-Profil `production`) enthält keinen aktiven
OTA-Kanal. Einen internen Testbuild nicht für den öffentlichen Store freigeben.

### Auf dem iPhone

- Einmal Build 3 über TestFlight installieren. Unten in der Mitte erscheint
  „OTA 0“. Die App prüft beim Start und beim Wiederaufruf im Vordergrund auf
  Updates. Das Menü ermöglicht eine sofortige manuelle Prüfung.
- Eine neue Version wird im Hintergrund heruntergeladen und nicht mitten im
  Einsatz gestartet. Über „Update N“ → „OTA N laden“ oder beim nächsten
  Kaltstart wird sie aktiviert. Ein Einsatz beginnt dann neu.
- Die alte Version bleibt zunächst als Rückfall erhalten. Erfolgreicher Start
  wird anhand des ersten berechneten 3D-Bilds bestätigt. Bei unterbrochenem
  oder fehlgeschlagenem Start wird das Update nicht automatisch erneut
  versucht. Das Menü bietet auch die Rückkehr zur mitgelieferten Version.
- Keine Internetverbindung erforderlich, wenn das Spiel installiert ist.
  Ohne Internet ist nur die Update-Prüfung nicht möglich.

### Ein kompatibles OTA veröffentlichen

1. Spielquellen ändern, `npm --prefix ios/tools run build` und
   `node tools/check-kinematics.cjs && node tools/check-rescue.cjs && node tools/check-placement.cjs && node tools/check-driving.cjs && node tools/check-model.cjs && node tools/check-audio.cjs && node tools/check-controls.cjs && node tools/check-ota.cjs` ausführen.
2. Quellen und generierte HTML-Datei auf `codex/ios-testflight` als einen
   Commit veröffentlichen. Die HTML-Datei ist bereits Bestandteil des
   öffentlichen Spiel-Repositories; keine privaten Daten darin speichern.
3. Die aktuelle Sequenz in `codex/ota-test:ota/manifest.json` prüfen.
   Mit der nächsten ganzen Zahl und dem **exakten unveränderlichen
   Quell-Commit** die Manifestdatei erzeugen:
   
   ```sh
   node tools/ota-manifest.cjs 2 <COMMIT_SHA> > manifest.json
   ```
   
   Die Skript-Ausgabe auf SHA-256 und Dateigröße des tatsächlich eingecheckten
   HTML-Bundles prüfen. Danach gezielt ausschließlich
   `ota/manifest.json` auf `codex/ota-test` aktualisieren (mit geprüftem
   aktuellem Blob-SHA). Dadurch wird die OTA-Version erst bewusst veröffentlicht.
4. Zum Rollback eine **höhere** Sequenz erzeugen, die auf die unveränderte
   zuletzt funktionierende HTML-Datei verweist. Bereits verworfene
   Sequenzen werden nicht automatisch wieder eingespielt.

Der Testkanal nutzt HTTPS zu einer fest kodierten GitHub-Quelle, unveränderliche
Commit-Adressen, Versionsverträglichkeit (`ios-web-v1`), Größenbegrenzung,
SHA-256-Prüfung und atomare lokale Speicherung. Die Spiel-WebView hat keine
native JavaScript-Brücke und externe Netzwerkanfragen sind gesperrt. Der
öffentliche GitHub-Branch dient als Transport; GitHub-Schreibrechte und TLS
sichern die Veröffentlichungsquelle, es gibt **keine separate kryptografische
Manifest-Signatur**. Keine Zugangsdaten im iPhone-Bundle! Dieser Kanal ist nur
für den internen Test vorgesehen. Für öffentliche Verteilung Apple-Vorgaben
beachten; native Änderungen, neue Berechtigungen oder grundlegende neue
Funktionen als neuen App-Build einreichen. Bei inkompatiblen Änderungen an
der nativen Laufzeit muss die Runtime-Kennung gewechselt werden.

## Rettungsspiel (OTA 2)

- Korb zum Fenster steuern, bei passender Höhe und ausreichender Nähe Motor
  stoppen. Die Person steigt ein und zählt zur Korbbelegung. Während Motor
  aus ist, bleiben sämtliche Leitermotoren und die Automatik gesperrt.
- Der modellierte Korb fasst drei Personen einschließlich des Bedieners.
  Die Aufnahme prüft die für die neue Belegung gültige Ausladungsgrenze.
  Freistellungen sind nur möglich, solange sie zur aktuellen Belegung passen.
- Motor wieder starten, Korb zur nächsten Person oder mit negativem
  Aufrichtwinkel bis zum Boden bewegen. Über „Zum Boden“ ist ein geprüfter
  Automatikweg verfügbar. Bei freiem Ausstieg und bodennahem Korb bewirkt
  Motor-Stopp das Absetzen aller Passagiere. Erst wenn alle gerettet sind,
  ist der Einsatz abgeschlossen.
- Die Eigenkontur aus Aufbau, Fahrerhaus und Stützen sperrt im Spiel
  kollidierende Bewegungen, ohne einen Einsatzabbruch auszulösen.
  Außenabmessungen und Korbkapazität orientieren sich an der Iveco/Magirus
  DLK 23/12 CS der Feuerwehr Remscheid (9,70 × 2,50 × 3,25 m,
  öffentlich dokumentierte Fahrzeugdaten bei BOS-Fahrzeuge). Detailkontur,
  Gelenkteil, Winkel, Lastgrenzen und Ausstiegstoleranzen sind Näherungen
  des Spielmodells – keine geprüften Hersteller-/Sicherheitsdaten.
- Das Eckhaus-Szenario der 3D-Variante verwendet ein DLK-erreichbares
  Rettungsfenster; die ursprüngliche 2D-Mission bleibt erhalten.
- Regression: `node tools/check-rescue.cjs` prüft alle sechs festen
  Rettungsszenarien, Eigenschutz, Überlastabweisung und Bodenausstieg.

## Konturkorrektur und Gelenkfreigabe (OTA 3)

Referenz: [Magirus-Bedienungsanleitung DLK 23-12 Vario CS (01/2006), S. 31–32 und 90](https://lb18-info.de/wp-content/uploads/2022/10/Bedienungsanleitung-Magirus-DLAK-23-12-n.B.-Vario-CS.pdf).
Das Fahrgestell ist nach der Maßzeichnung 8,070 m lang (Radstand 4,815 m)
und hat mit Korb weiterhin 9,700 m Gesamtlänge. Der geschätzte Drehpunkt ist
nun näher am Heck; Aufrichten/Neigen von −17° bis +75°; Stützteller
Außenbreite im Spiel 2,50–5,20 m. Der gerade, eingefahrene Leitersatz lässt
sich bei freier Umgebung nach hinten bodennah senken. Der Konturschutz bleibt
für tatsächliche Überschneidungen aktiv. Das Spiel hat ein interpoliertes
Benutzungsfeld nach den Referenzradien des Handbuchs und eine verkürzte
Gelenk-Freigabestrecke. Die Leitersatzlänge in der Anzeige berücksichtigt
das Gelenkteil; Teleskopgeschwindigkeit und Kollisionsschritte basieren
auf der geometrischen Länge. Die Daten der geraden Vario CS sind keine
verifizierten Kennfelder des im Spiel zusätzlich modellierten Gelenkteils.

## Erkundung und eigene Aufstellung (OTA 4)

Jeder neue Einsatz beginnt zu Fuß, bevor die Drehleiter aufgestellt ist.
Seit OTA 5 bewegt der sichtbare Joystick (oder die WASD/Pfeiltasten) die
Spielfigur; auf der freien Szene zu wischen ändert ausschließlich den Blick. „Drehkranz hier setzen“ übernimmt den Standort und zeigt die
Bodenprojektion einschließlich voraussichtlicher Abstützung. Die Fahrzeugfront
ist mit einem Pfeil markiert, die Richtung lässt sich in 15°-Schritten anpassen.
Ein rot markierter, physisch unzulässiger Stellplatz kann nicht aufgebaut
werden. Bei einem zulässigen Standort übernimmt „Aufbauen“ exakt die gewählte
Position und Richtung; die Anfahrt und das Ausfahren der Stützen bleiben
in dieser Spielphase automatisiert. Auch taktisch ungünstige Standorte sind
zulässig: die Erreichbarkeit wird anschließend am Bedienstand bewertet.
„Neue Aufstellung“ ist bei eingefahrener Leiter in Ruhelage ohne Passagiere
möglich; gerettete Personen bleiben gerettet. „Üben: Referenz“ zeigt optional
eine Referenzposition, die ebenfalls bestätigt werden muss.

Geschwindigkeit: Hase (1×, Standard) bzw. Schildkröte (70 % für alle Achsen).
Die Drehgeschwindigkeit ist nach Magirus-Bedienungsanleitung (01/2006, S. 32,
95) auf ca. 90°/19 s begrenzt und nimmt mit horizontaler Ausladung ab.
Aufrichten und Ausfahren im Hase-Modus bleiben wie in OTA 3. Die konkrete
Abbremskurve ist eine Spielnäherung. `node tools/check-placement.cjs` ergänzt
die Geometrie- und Rettungstests um die Aufstellprüfung und Drehrate.

## Eindeutige Laufsteuerung (OTA 5)

Im Modus „Zu Fuß“ steht ein sichtbarer Joystick „Gehen“ links. Nur Berührungen
auf diesem Joystick bewegen die Figur; das Ziehen auf der freien 3D-Szene
dreht ausschließlich den Blick (auch auf der linken Bildschirmhälfte).
Beide Finger können gleichzeitig benutzt werden. Die Rollen bleiben bis zum
Loslassen getrennt, auch wenn ein Finger den ursprünglichen Bereich verlässt.
Aktive Gesten werden hervorgehoben. In der Aufstellphase bleibt der Joystick
im Hochformat oberhalb und im Querformat neben der Aufstellkarte. Nach Aufbau
ist im Modus „Zu Fuß“ das Leiterpanel ausgeblendet; „Umlauf“ zeigt es wieder.

## Einweisfahrt und Motorgeräusch (OTA 6)

Nach dem Setzen von Drehkranzmitte und Ausrichtung startet „Zur Anfahrt“ eine
Fahrt vom Spielfeldrand. Ein berechneter, umkehrbarer Rangierweg erzeugt
Einweiserpfeile; das Fahrzeug bewegt sich ausschließlich durch Spielereingaben.
Der linke Joystick lenkt, der rechte gibt Gas (oben) bzw. bremst (unten).
Loslassen bremst automatisch. R/N/D sind mit dem rechten Daumen erreichbar,
seitliches Wischen auf dem rechten Joystick wählt R oder D im Stillstand.
Tastatur: W/S (Gas/Bremse), A/D (Lenkung), F/N/R (Gang), M (Motor).
Maximal 1,4 m/s (ca. 5 km/h); Radstand 4,815 m, Lenkwinkel ±35° als
Spielannahme. Fahrstellung inkl. Korbüberhang ist kollisionsgeprüft, Stützen
bleiben eingefahren. Beide Außenspiegel sind live gerendert. Die vereinfachte
Korbgeometrie wird nur aus der Fahrer-Windschutzscheibenansicht ausgeblendet,
nicht aus dem Kollisionsmodell oder den Außenspiegeln.

Innerhalb von 45 cm und 6° zum Ziel, im Stillstand mit N und laufendem Motor,
ist der Aufbau am **tatsächlich erreichten Punkt** möglich, sofern die
Abstützungs- und Ruhelageprüfung weiterhin erfolgreich ist. Kein Einrasten,
kein Teleport. Bei Abweichung wird im Stillstand neu eingewiesen. Falls die
begrenzte Wegsuche scheitert, kann neu rangiert oder der Stellpunkt geändert
werden. Die Einweiserlogik ist ein Spielmodell, keine reale Einweiserausbildung.

Web Audio erzeugt offline synthetisches Dieselgeräusch: Start, Auslaufen,
Leerlauf, Schrittfahrt, erhöhte Drehzahl im Korb sowie bei Leiterbewegungen.
Ton lässt sich in der Fahreransicht und im Umlaufpanel ausschalten.
Browser/iOS muss Audio nach einem Fingertipp freigeben. Klang, Fahrzeuggefühl
und Renderleistung sind auf echter iPhone-Hardware zu prüfen.
Regression: `node tools/check-driving.cjs` prüft alle sechs Referenz-Anfahrten,
Fahrzeugkontur, Rückfahrkinematik, Maximaltempo und Zielabweichungen.

## Vorwärtsanfahrt, Ausstieg und Ton (OTA 7)

Der Einweisweg beginnt am passenden Straßenrand mit Fahrzeugfront nach innen
und einer Vorwärtsbewegung. Die Suche bevorzugt Vorwärtsfahrt einschließlich
der letzten Annäherung; Rückwärtsrangieren bleibt dort möglich, wo es für die
gewählte Drehkranzposition nötig ist. Die sechs Referenzszenarien und eine
umgekehrte Fahrzeugrichtung sind ohne zusätzliche Wendekreuzung erreichbar.

Beim Aufbau wird ein freier Ausstieg bevorzugt an der Fahrertür gesucht und
der Fußmodus schaut in eine begehbare Richtung. Die Gehprüfung berücksichtigt
Fahrgestell, Abstützungen und einen tief abgesenkten Korb. Ein blockierter
gespeicherter Fußpunkt wird beim Wechsel in den Fußmodus korrigiert.

Audio wird auf Fingertipp erneut aktiviert; die hörbaren Dieselharmonischen
und mechanischen Geräusche sind für kleine Lautsprecher angehoben. „Ton
aktivieren“ bezeichnet einen noch nicht laufenden AudioContext. Aus- und
erneutes Einschalten spielt eine kurze Hörprobe. Die native iOS-Hülle wurde
nicht geändert: Bei aktivem Stummmodus kann WebKit den Ton unterdrücken.
Wenn auch ohne Stummmodus kein Ton hörbar ist, muss die Audio-Session auf dem
iPhone bzw. im nächsten nativen TestFlight-Build geprüft werden.

## 3D-Modell der Drehleiter (OTA 9)

Die Drehleiter ist jetzt ein Blender-Modell statt Quadern
(`tools/blender/build_dlk.py`, Asset-Vertrag `docs/asset-contract.md`).
Das GLB steckt base64-eingebettet im Bundle (keine Netzwerkzugriffe, kein
WebAssembly, CSP unverändert); fehlt es, erscheint der bisherige Platzhalter.
Formvorbild ist die DLK der Feuerwehr Remscheid, markenneutral lackiert: ohne
Logos, Schriftzüge und Kennzeichen. Neu sichtbar: gestufter Aufbau mit Podest
und großem Drehgestell, Hauptbedienstand mit Sitz, Fachwerk-Leitersatz,
Korb mit Bedienpult, Flutlicht und Wasserwerfer. In Fahrstellung ist der Korb
hochgeklappt und klappt beim Anheben bis 4° aus (nur Darstellung).

Sim-Kern: Leiterdrehpunkt 2,65 m (vorher 2,85), Fahrerhausdach 2,58 m
(vorher 2,73), Eigenkontur mit Podest (1,65 m) und Geräteraum (2,50 m).
Stellplätze, Anleiterarten und Punkte der Referenzlösungen sind unverändert,
Zeiten höchstens 1 s länger. Regression: `node tools/check-model.cjs`.
Auf dem iPhone bitte fps in Umlauf und Korb ablesen (Modell ca. 7.400 Dreiecke).

## Grafik-Pass und korrigierte Abstützung (OTA 10)

Siehe `docs/asset-contract.md`, Abschnitt OTA 10. Das GLB bleibt offline
in der HTML-Datei eingebettet. Fahrzeug- und Leiterdrehpunkte, Anleiterlogik,
Rettungs- und Einweisabläufe bleiben erhalten. Die Stützen-Eigenkontur wurde
an die neue Darstellung angepasst. Die tatsächliche iPhone-Bildrate, Nahansicht
von vier Stützen und Rollbewegung müssen im Gerätetest geprüft werden.

## Magirus-Leiterbedienung (OTA 12)

- Linker Touch-/Gamepad-Hebel: nach vorne (oben) neigen, nach hinten (unten)
  aufrichten, seitlich in die jeweilige Richtung drehen.
- Rechter Hebel: nach vorne ausfahren, nach hinten einfahren. Die bestehende
  Spielbelegung für den Gelenkarm bleibt seitlich erhalten (links strecken,
  rechts abwinkeln); die Richtung und Betriebsart am tatsächlichen Gelenkmodell
  müssen noch vor Ort bestätigt werden.
- Die funktionsbezogenen Tastaturkürzel bleiben erhalten. Fahr-, Fuß- und
  Rettungslogik, Modelle, Geschwindigkeiten, Konturschutz und Grenzen bleiben
  unverändert.
- Quellen: [Iveco Magirus Vario CS, Bedienungsanleitung 01/2006, S. 97–99](https://lb18-info.de/wp-content/uploads/2022/10/Bedienungsanleitung-Magirus-DLAK-23-12-n.B.-Vario-CS.pdf)
  (Kombinationsbeispiele auf S. 99); [HLFS, Auszüge DLA(K) 23/12, 01.04.2014,
  S. 7 und 9](https://hlfs.hessen.de/sites/hlfs.hessen.de/files/2023-11/f_hrf_ma_lernu_kurzbedienungsanleitung_m32_l_as_01.00.00.pdf)
  (Bedienstand und Korb, Zuordnung des Gelenkarms zum rechten Hebel). Das Spiel
  ist keine reale Geräteausbildung und ersetzt die fahrzeugspezifische Anleitung nicht.

## Native OTA-Wiederherstellung (Build 4, 0.1.3)

- Der mitgelieferte HTML-Spielstand entspricht dem vom Spieler bestätigten
  OTA 13 (inhaltlich OTA 12): SHA-256
  `644e0f68365fe38c31b3150bb5534b46accf1272c4dcf52594563efb7df79ea9`.
  OTA 13 ist die Mindestversion des neuen Builds, auch offline.
- Der alte OTA-Speicher wird weiterverwendet; veraltete Versionen werden nicht
  bevorzugt. Ein bestätigter Spielstand wird bei einem später beendeten
  WebKit-Prozess nicht verworfen. Wiederherstellung startet dieselbe Version.
- Eine gescheiterte unbestätigte Version bleibt gesperrt, aber der Nutzer sieht
  den Grund und kann ausdrücklich einen erneuten Download anstoßen. Die
  Prüfungen für Runtime, Größe, Prüfsumme und festgelegte Quelle bleiben aktiv.
- Neben dem aktiven Stand wird die vorherige bestätigte Version aufbewahrt.
  Bei beschädigter Datei oder bewusstem Zurückwechseln bleibt mindestens
  der mitgelieferte aktuelle Stand verfügbar.
- Regression auf dem iPhone: OTA laden, ersten Frame abwarten, App verlassen,
  aus App-Umschalter entfernen, erneut öffnen; ohne Internet wiederholen.
  Späteren WebKit-Neustart testen und im Fehlerfall den angezeigten Grund
  prüfen. Kein Wechsel in den alten Unity-Grafiktest.
