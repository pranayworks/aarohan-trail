# Hosting Aarohan on Render

Render's free plan needs no card. The free service sleeps after about 15 idle minutes and takes about a minute to wake up, so it suits a demo, not real riders. Change `plan: free` to `plan: starter` in `render.yaml` for an always-on server.

## Steps
1. Merge the work and push: `git checkout main`, `git merge origin/render-hosting`, `git push origin main`.
2. Sign in at render.com with GitHub. Press **New**, then **Blueprint**, and choose the repo `pranayworks/aarohan-trail`, branch `main`.
3. Render reads `render.yaml` and asks for each secret. Paste the values from your `.env` (not from this chat).
   - `KYC_ENCRYPTION_KEY`, `JWT_SECRET` and `OTP_HMAC_SECRET` must be the same values as before. A different `KYC_ENCRYPTION_KEY` makes saved driver documents unreadable.
   - `DATABASE_URL` is the pooler address (port 6543) and `DIRECT_URL` the direct one (port 5432).
4. Press **Apply**. The first build takes several minutes.
5. When it is live, open `https://<your-service>.onrender.com/api/health`. It should say HEALTHY. Then set `PUBLIC_BASE_URL` to that address and redeploy once.
6. Open `/admin/`, `/rider/next/` and `/driver/next/` on that address.

## Before the demo
- A sleeping service wakes on the first visit, so open the health address two minutes before you present.
- The Android apps still point at the old Railway address. Use the web pages on the phone, or rebuild the APKs with the new address.
- Remove `ALLOW_LOCATION_SIMULATION` after the demo.

## Limits to know
- Free services stop after idle time, so ride offers fail while asleep. Use the Starter plan for real use.
- A video call or ride in progress ends if the service restarts.
- Migrations run every time the server starts. A failed migration stops the start; check the Render log.
