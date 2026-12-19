# Ocotillo member app

Installable web app (PWA) for Ocotillo Dance Company dancers, parents and coaches.
Brand: Brand Book v4 (obsidian / oxblood / antique gold / champagne; Cormorant Garamond + Montserrat).

## Run locally
```bash
npm install
npm run dev            # http://localhost:5173
```
Without Supabase configured you can preview the member screens in dev:
`/app?preview=owner`, `?preview=parent`, `?preview=dancer`, `?preview=pending`.
(Preview mode is dev-only and never ships in a production build.)

## Connect Supabase
1. Create a Supabase project (staging first).
2. Run `supabase/migrations/0001_members_and_teams.sql` in the SQL editor.
3. Auth > Providers > Email: enable, and set the email template to send the 6-digit `{{ .Token }}` code.
4. Copy `.env.example` to `.env.local` and fill in the URL and anon key.
5. Sign up once with Danny's email, then make that account the owner in the SQL editor:
   ```sql
   update profiles set status = 'approved' where email = '<danny-email>';
   insert into user_roles (user_id, role) select id, 'owner' from profiles where email = '<danny-email>';
   ```

See `docs/decisions.md` for product and security decisions.
