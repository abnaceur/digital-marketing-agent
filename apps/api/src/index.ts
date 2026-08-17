import { buildApp } from './app.js';

const port = Number(process.env.API_PORT ?? 4100);
const app = buildApp();

app.listen({ port, host: '0.0.0.0' }).catch((error) => {
  app.log.error(error);
  process.exitCode = 1;
});
