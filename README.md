# todoplus

Todo-App (iOS + Android) mit Gruppen, Prioritäten, Kategorien und einem KI-Assistenten, der unterwegs prüft, welche offenen Todos du in deiner aktuellen Gegend erledigen kannst.

## Funktionen

- **Todos** mit Titel, Notizen, erledigt/offen
- **Gruppen** (eine pro Todo, z. B. „Haushalt“, „Arbeit“): Liste ist danach gegliedert
- **Prioritäten** 1–4 (Dringend, Hoch, Normal, Irgendwann): Sortierung innerhalb jeder Gruppe
- **Kategorien** (beliebig viele pro Todo, farbig): Filterleiste oben
- **Unterwegs-Assistent**: Benachrichtigung, wenn ein Todo in der Nähe erledigt werden kann

## Technik

| Bereich | Wahl | Grund |
|---|---|---|
| App | Expo SDK 58 / React Native, TypeScript | eine Codebasis für iOS + Android, Builds per EAS ohne Xcode |
| Speicher | AsyncStorage (JSON) | lokal, offline, auch im Hintergrund-Task lesbar |
| API-Key | expo-secure-store (`AFTER_FIRST_UNLOCK`), ein Eintrag pro Anbieter | Schlüsselbund/Keystore; auch bei gesperrtem Gerät für den Hintergrund-Task lesbar |
| Standort | expo-location + expo-task-manager | OS weckt die App bei Bewegung, auch wenn sie beendet ist |
| KI (optional) | frei wählbar: Gemini, Groq, OpenRouter, eigener OpenAI-kompatibler Dienst (`fetch`) oder Claude (`@anthropic-ai/sdk`); Antwort mit Zod geprüft | ordnet Todos Ortstypen zu; ohne KI läuft die Todo-Liste normal, nur der Unterwegs-Assistent entfällt |
| Orte | OpenStreetMap Overpass API | kostenlos, ohne Key, weltweit |
| Hinweise | expo-notifications (lokal) | kein Push-Server nötig |

## Workflows

### 1. Todo anlegen
1. Todo speichern → sofort lokal gesichert.
2. Im Hintergrund schickt die App alle neuen/geänderten Todos in **einem** Request an die gewählte KI (nur wenn eine eingerichtet ist).
3. Die KI liefert pro Todo OpenStreetMap-Tags, z. B. „Milch kaufen“ → `shop=supermarket`, „Rezept einlösen“ → `amenity=pharmacy`, „Mama anrufen“ → `[]` (nicht ortsgebunden).
4. Das Ergebnis wird am Todo gecacht (`places`, `placesFor`). Die KI wird erst wieder gefragt, wenn sich Titel oder Notizen ändern.

### 2. Unterwegs erkennen (Hintergrund)
- `startLocationUpdatesAsync` mit `Accuracy.Balanced` (WLAN/Funkzelle statt Dauer-GPS) und `distanceInterval: 250`: das OS meldet sich nur nach ~250 m Bewegung. Zu Hause oder im Büro passiert nichts.
- iOS: `pausesUpdatesAutomatically` schaltet die Ortung im Stillstand ab; die Updates werden gebündelt (`deferredUpdates*`). Der blaue Statusbalken bleibt aus (`showsBackgroundLocationIndicator: false`).
- Android: kein Foreground-Service, also keine Dauer-Benachrichtigung. Das System liefert im Hintergrund dann nur wenige Updates pro Stunde. Das reicht für diesen Zweck und spart Akku.

### 3. Scan bei Bewegung (`src/background.ts`)
1. Fix verwerfen, wenn er ungenauer als 200 m ist.
2. **Drosselung**: nur scannen, wenn seit dem letzten Scan ≥ 10 min vergangen sind **und** du dich ≥ 400 m bewegt hast.
3. Noch nicht analysierte Todos durch die KI schicken (holt nach, was beim Anlegen offline war).
4. Eine Overpass-Abfrage für alle benötigten Ortstypen im Umkreis: 600 m zu Fuß, 1,5 km ab > 5 m/s (Rad/Auto/ÖPNV).
5. Pro Todo den nächsten passenden Ort finden, nach Priorität sortieren.
6. Eine gesammelte Benachrichtigung („3 Todos in deiner Nähe: • Milch kaufen – REWE (180 m) …“). Dasselbe Todo meldet sich höchstens alle 12 h.

Im Hintergrund läuft also pro Scan höchstens ein Overpass-Request und, nur bei neuen Todos, ein KI-Request.

## Installieren (Android)

1. Auf dem Handy öffnen: https://github.com/silvan1009/todoplus/releases/latest/download/todoplus.apk
2. Datei öffnen → „Installieren“. Fragt Android nach „Unbekannte Apps installieren“, das einmal für den Browser erlauben.
3. todoplus-Icon antippen. Die App funktioniert sofort ohne KI. Für den Unterwegs-Assistenten: ⚙︎ → KI wählen (z. B. „Google Gemini (kostenlos)“, Gratis-Key bei aistudio.google.com) → Key eintragen → „Speichern“/„Testen“ → „Unterwegs-Assistent“ einschalten → Standort auf **„Immer zulassen“** und Benachrichtigungen erlauben.

Jeder Push baut über GitHub Actions (`.github/workflows/android-apk.yml`) automatisch eine neue APK. Eine neue Version installierst du über die alte, die Daten bleiben erhalten.

## Entwickeln

```bash
npm install
npm test            # Logik-Tests (Geo, Drosselung, Matching)
npm run typecheck
```

Hintergrund-Standort und Benachrichtigungen funktionieren **nicht in Expo Go**. Du brauchst einen Development-Build:

```bash
npx expo run:ios        # oder: npx expo run:android
# ohne Xcode/Android Studio:
npx eas-cli@latest build --profile development --platform ios
```

In der App: ⚙︎ → KI wählen und Key eintragen (optional, ohne KI kein Assistent) → „Unterwegs-Assistent“ einschalten → Standortzugriff auf **„Immer“** erlauben.

## Bekannte Grenzen

- KI-Anbieter: Gemini und Groq haben Gratis-Kontingente (Key ohne Kreditkarte); OpenRouter-Modelle mit `:free` kosten nichts; Claude braucht bezahlte Credits. Titel und Notizen gehen an den gewählten Anbieter; der Gratis-Tarif von Gemini darf die Eingaben zum Training nutzen.
- Ollama: Auf dem Handy ist `localhost` nicht der PC. Trage die LAN-IP des PCs ein (z. B. `http://192.168.1.20:11434/v1`). Android-Release-Builds blockieren Klartext-`http://` standardmäßig, daher gehen ohne Anpassung nur `https`-Endpunkte.
- Der API-Key liegt auf dem Gerät. Das passt für die private Nutzung. Willst du die App verteilen, schick die KI-Requests über ein eigenes Backend.
- Gematcht werden Ortstypen, keine bestimmten Ketten („bei IKEA“ → `shop=furniture`, nicht nur IKEA).
- Die öffentliche Overpass-Instanz hat Rate-Limits. Für viele Nutzer brauchst du eine eigene Instanz oder einen kommerziellen Places-Anbieter.
