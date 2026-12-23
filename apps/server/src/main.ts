import { buildApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { LibsqlSafetyStore } from "./safety-store.ts";

const config = loadConfig(process.env);

const app = await buildApp({
  ...config,
  store: new LibsqlSafetyStore(config.databaseUrl, config.databaseAuthToken),
  logger: {
    serializers: {
      // The default serializer also logs the client's IP address.
      req: ({ method, url }) => ({ method, url }),
    },
  },
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void app.close());
}

try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
