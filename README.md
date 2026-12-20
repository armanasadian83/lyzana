# Lyzana

A Persian, right-to-left React Native app for guided skin and scalp photography, prototype reports, history, and comparison. The Expo mobile app and the React web admin panel use the same local Express API and PostgreSQL database.

## Start the backend

The Windows launcher requires the portable PostgreSQL binaries `pg_ctl.exe`, `psql.exe`, and `initdb.exe` under `F:\lyzana-tooling\postgresql\bin`. If you already run PostgreSQL elsewhere, use the [manual database and API setup](admin/README.md). To use the launcher, run the setup once from PowerShell.

~~~powershell
powershell -NoProfile -File F:\lyzana\server.ps1 -Task Setup
~~~

Then start the API. The launcher also starts the database when needed.

~~~powershell
powershell -NoProfile -File F:\lyzana\server.ps1 -Task Start
~~~

The API listens on port 4000, and PostgreSQL accepts local connections on port 5433. Backend source and dependencies are in `F:\lyzana\server`. PostgreSQL binaries, data, logs, downloads, and caches are under `F:\lyzana-tooling`. Server credentials are generated into ignored local configuration files on F.

## Run the admin panel

The separate React web application is in `F:\lyzana\admin`. Start the backend above, then open a second PowerShell terminal.

~~~powershell
powershell -NoProfile -File F:\lyzana\admin.ps1 -Task Start
~~~

The launcher installs missing admin dependencies on F and starts [the admin panel](http://localhost:5173/). It keeps the npm cache and temporary files under `F:\lyzana-tooling`. `Install`, `Check`, and `Build` are also available launcher tasks. The Vite development server forwards API requests to the existing Express process on port 4000.

Create the first administrator explicitly from the server directory. The following number is for the local test environment.

~~~powershell
Set-Location F:\lyzana\server
npm run admin:bootstrap -- --phone +989120000000 --name 'مدیر لیزانا'
~~~

Sign in to the panel with **09120000000** and request a code, then enter **123456** while `OTP_MODE=test`. A normal mobile account has no admin access. Once the first owner exists, owners manage additional administrators through **ادمین‌ها**. Repeating the bootstrap for the same owner is safe; it does not grant another phone owner access.

The panel provides **داشبورد**, **ادمین‌ها**, **کاربران**, **درخواست‌های آنالیز**, **گزارشات**, **عکس‌ها**, **مدیریت برنامه**, **رویدادها**, and **سطل زباله** through horizontal navigation. Its lists, charts, and totals come from the shared database. Admin permissions are checked by the API on every request. Owners manage admin access and trash, editors manage app settings, and viewers have read access. Changes to admin access, app settings, and trash are recorded in the audit log.

Owners can move users, administrator memberships, analysis requests, reports, photos, and audit records to trash. These records disappear from active lists, totals, mobile history, and protected photo endpoints. Trashing a user also revokes their sessions and blocks sign-in until restoration. Trashing a user or request hides its descendants; restoring it preserves any child record that was independently trashed. The current administrator and the last active owner are protected from removal.

The trash page supports restoration and permanent deletion. Permanent deletion requires typing **حذف** or **DELETE** and confirming the selected record. Purging a user or request also removes dependent reports and photos; purging a report leaves its request and photos intact. File deletion uses a durable PostgreSQL cleanup queue after the record transaction commits and retries if storage is temporarily unavailable. The consumed free-analysis allowance remains used after a report or request is removed. App settings remain editable configuration rather than a disposable record.

Both applications access PostgreSQL through Express. Database credentials, SMS credentials, and server file paths stay in the API process. The admin app does not open a direct database connection or ship those secrets to browsers.

## Run on Windows

With the backend running, start Expo and open [the local preview](http://localhost:8082/).

~~~powershell
powershell -NoProfile -File F:\lyzana\lyzana.ps1 -Task Preview -Port 8082
~~~

For Expo Go, run the following command and scan the QR code on a phone connected to the same network. Use an Expo Go version compatible with SDK 58.

~~~powershell
powershell -NoProfile -File F:\lyzana\lyzana.ps1 -Task Phone -Port 8082
~~~

The Phone launcher chooses a local network address for the API. Both devices should use the same local network. You can select an address explicitly with `-ApiUrl http://YOUR_PC_IP:4000`. The launcher directs npm, Expo, Metro, and temporary files to F:\lyzana-tooling. The project and its npm dependencies are in F:\lyzana. The launcher also accepts Backend, Install, Check, and Export.

## iPhone browser app

With Express running, use `npm run web:next` from `F:\lyzana` and open [Lyzana Web](http://localhost:3000/). The Next.js app reuses the Persian screens and accesses the same accounts, photos, and reports through Express. Expo web is also available on port 8082.

Use `npm run web:next:build` to build the app and `.\web.ps1 -Task Serve` to serve that build. The default upstream is `http://127.0.0.1:4000`. Set the server-side `LYZANA_API_ORIGIN` before building if Express runs at a different origin. Serve the deployed app over HTTPS for Safari. Users can add it to their iPhone home screen from Safari’s Share menu.

## Test sign-in locally

For Expo web on the same PC, copy [the app environment example](.env.example) to `.env.local` to set `EXPO_PUBLIC_API_URL=http://localhost:4000`. The server's ignored `server/.env` contains the PostgreSQL connection, OTP secret, and `OTP_MODE=test`. Restart the appropriate process after changing configuration.

Request a code, then enter **123456**. The API validates the challenge and creates an account and session in PostgreSQL. Codes expire after five minutes, permit five attempts, and have a 60-second resend delay. Sessions use random bearer tokens, with token hashes stored in the database. The native app stores its session encrypted on the device, and the web preview uses browser session storage. The production server rejects test OTP mode.

Test accounts and sessions use a separate authentication scope in the database. Switching to FarazSMS requires a fresh SMS sign-in and creates the live account for that phone number.

For live SMS later, add the FarazSMS API key, approved template UID, assigned service sender line, and template variable to `server/.env`, then set `OTP_MODE=farazsms` and restart the API. See [the server environment example](server/.env.example). FarazSMS secrets stay in the API process. Variables beginning with `EXPO_PUBLIC_` are bundled into the mobile app.

## Try the analysis flow

1. Tap **آنالیز هوشمند با هوش مصنوعی** and enter a mobile number.
2. Request the local test code, then enter **۱۲۳۴۵۶**. In live mode, enter the code delivered by SMS.
3. Choose **پوست** or **مو**, then tap **بعدی**.
4. Take or select one photo per area. Review the photos, replace an individual photo if needed, and start the mock analysis.
5. Open the saved report, review the observations by area, or compare it with another report of the same type.

New signed-in analyses, photos, and completed reports are saved through Express and appear in the admin panel. PostgreSQL stores the request, report, and photo metadata; image files stay outside the web root under `F:\lyzana-tooling\uploads` by default. Both user photo access and admin photo access require a valid session and server permissions. A user can only read their own reports and photos.

Report contents still come from bundled prototype data. AI provider calls and subscription payments have not been connected. The API permits one completed free analysis per account; attempts after that require a subscription. Existing reports from the earlier device-only prototype are not automatically uploaded to the server.

Run `npm test` for the app regression checks and `lyzana.ps1 -Task Check` for app TypeScript validation. The server has its own build and database-backed integration tests in its package scripts.
