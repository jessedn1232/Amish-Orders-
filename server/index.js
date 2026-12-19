import { createApp } from './app.js';
import { defaultDbPath } from './db.js';

const app = createApp(defaultDbPath());
const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '0.0.0.0';

app.listen(port, host, () => {
  console.log(`Amish Orders listening on http://${host}:${port}`);
});
