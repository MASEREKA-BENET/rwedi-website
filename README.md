# Rural Advancement Africa Network (RAANET) website

A responsive static website for RAANET, built with semantic HTML, shared CSS and vanilla JavaScript.

## Preview locally

Run `npm install` if dependencies are missing, then `npm start`. Open http://localhost:10000/ for the public site or http://localhost:10000/admin/ for the dashboard. The dashboard uses the RAANET Neon development branch. First-time staff can choose **Set or reset password**.

See [Dashboard operations](docs/RUNBOOK.md) and the [staff content guide](docs/CONTENT-GUIDE.md).

## Project structure

- `index.html` is the homepage and remains in the project root.
- `html/` contains the other site pages.
- `css/styles.css` contains the shared styles.
- `js/script.js` contains shared navigation and page behavior.
- `assets/` contains the site images, icons and logo.
- `docs/` contains the supplied organisational profile PDF.

## Content and assets

- The current organisation logo is `assets/raanet-logo.jpeg`.
- The supplied organisational profile is `docs/Organisational Profile.pdf`.
- The homepage uses supplied community and programme imagery. Images are not described as specific RAANET achievements unless that association is documented.
- Founder names, Enos Kabale’s designation, mission, vision, values, programme areas, target groups, geographic focus, partnership approach and proposed governance are based on the supplied Organisational Profile PDF.
- The supplied profile is a foundational working draft and says the organisation is not yet registered. The website does not claim registered status.
- The Kithoma Youth-Led Climate-Smart Farming Pilot is labelled as proposed. Its six-month duration is a planning target; the site does not claim enrolment, participant counts or achieved outcomes.
- No verified development partner directory, news items, donation mechanism or organisation-owned social media profile were supplied. The site therefore links partnership enquiries to the contact page and support enquiries to the existing contact channels.
- The contact form validates the fields and opens a pre-addressed email draft. It does not claim to submit to a server-side service.

## Contact details shown

- Email: `rwedi.info@gmail.com`
- Telephone / WhatsApp: `0789 033 226` / `+256789033226`
- Proposed headquarters: Kasese Municipality, Kasese District, Uganda

## Deploy

Run `npm run build` to generate `dist/`. Render uses the existing Yarn build command and Vercel uses the configured output directory. Preserve the legacy redirects in `vercel.json` and `render.yaml`. Configure the deployment origin in Neon before publishing. See [Dashboard operations](docs/RUNBOOK.md).
