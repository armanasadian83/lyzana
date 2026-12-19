# Lyzana admin dashboard

This React and Vite application uses the Express API in [`server/`](../server/) and PostgreSQL. The floating phone preview runs with sample state in the browser.

To run the dashboard locally, create a PostgreSQL database and set its connection URL and OTP secret in `server/.env`. Use [`server/.env.example`](../server/.env.example) as the template. From the repository root, run:

```powershell
npm.cmd --prefix server ci
npm.cmd --prefix server run migrate
npm.cmd --prefix server run admin:bootstrap -- --phone +989120000000 --name 'مدیر لیزانا'
npm.cmd --prefix server run dev
```

The bootstrap example provisions a test owner when `OTP_MODE=test`. In a second terminal, start the dashboard:

```powershell
powershell -NoProfile -File .\admin.ps1 -Task Start
```

Open [the admin dashboard](http://localhost:5173/). When using the local test owner and test OTP mode, sign in with `09120000000` and code `123456`. The Vite server proxies `/api` to Express on port `4000`. For the production setup, see [`admin/.env.example`](.env.example). Keep the database and SMS credentials in the server configuration.

Use `admin.ps1 -Task Build` to build the admin frontend. For the backend tests, point `TEST_DATABASE_URL` at a PostgreSQL database where the test user can create isolated schemas, then run `npm.cmd --prefix server test`.
