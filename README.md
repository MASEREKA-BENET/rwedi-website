# Rural Advancement Africa Network (RAANET) website

A responsive static website for RAANET, built with semantic HTML, shared CSS and vanilla JavaScript.

## Preview locally

Open `index.html` in a browser, or run a local static server from this folder:

```sh
python -m http.server 8000
```

Then visit <http://localhost:8000>.

## Project structure

- `index.html` is the homepage and remains in the project root.
- `html/` contains the other site pages.
- `css/styles.css` contains the shared styles.
- `js/script.js` contains shared navigation and page behavior.
- `assets/` contains the site images, icons and logo.
- `docs/` contains the supplied organisational profile PDF.

## Content and assets

- The supplied organisation logo is `assets/raanet-logo.png` and the matching SVG is `assets/raanet-logo.svg`.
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

This is a static site and requires no build step. To create a new Vercel deployment:

1. Import `MASEREKA-BENET/rwedi-website` from GitHub and select `main` as the production branch.
2. Set the project root to the repository root, where `index.html` and `vercel.json` are located.
3. Use the `Other` framework preset and leave the build command unset. Do not set the output directory to `html/`; the homepage and shared assets are at the repository root.
4. Deploy. Vercel reads `vercel.json` to redirect the previous root-level page URLs to their new locations under `html/`.

The site can also be hosted on GitHub Pages or another static host. For hosts that do not read `vercel.json`, configure equivalent redirects for the legacy `.html` page URLs.
