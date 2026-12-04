import express from 'express';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const app = express();
const publicDirectory = fileURLToPath(new URL('../dist/', import.meta.url));
const { redirects } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));

for (const { source, destination } of redirects) {
  app.get(source, (request, response) => {
    const query = new URL(request.originalUrl, 'http://localhost').search;
    response.redirect(308, destination + query);
  });
}

app.use(express.static(publicDirectory));
const port = Number(process.env.PORT || 10000);
app.listen(port, '0.0.0.0', () => console.log(`Serving RAANET on port ${port}`));
