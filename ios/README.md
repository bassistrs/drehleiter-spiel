# Drehleiter.Sim – iPhone-Spieltest (0.1.0, Build 1)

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

Apple-Dokumentation: [Interne TestFlight-Tester](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers/) · [Entwicklermodus](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device/). Apple Developer Team, Signierung, App-Store-Connect-Eintrag und Upload müssen noch im Account eingerichtet werden; es gibt keine hinterlegten Zugangsdaten.

## Weiterentwicklung

Das kompilierte Spiel `DrehleiterSim/Game/DrehleiterGame.html` wird im Projekt mitgeliefert, sodass Xcode ohne Node und ohne CDN bauen kann. Nach Änderungen an `prototypes/3d-spike/index.html` oder `prototypes/shared/sim.js` den Export aktualisieren:

```sh
cd ios/tools
npm ci
npm run build
```

Der Export nutzt exakt festgelegte Three.js- und esbuild-Versionen und erzeugt eine einzelne HTML-Datei mit klassischen Skripten. Three.js steht unter MIT-Lizenz, deren Hinweise erhalten bleiben. Das iOS-Projekt ist bewusst noch keine final gestaltete App. Die fachlichen Fahrzeugwerte sind weiterhin Simulator-Schätzwerte, kein Ersatz für Ausbildung oder Herstellerdiagramme.

Der Web-Bundle wurde im mobilen Chromium-Test mit offline und sandboxed iframe gerendert; der native iOS-Build soll in der EAS-Cloud erfolgen; die tatsächliche WebKit-/GPU-Leistung bleibt erst auf dem iPhone verifizierbar.
