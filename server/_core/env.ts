// Environment values are read at use time (see docs/INTEGRACAO.md).
export const ENV = {
  get appId() { return process.env.APP_ID ?? ""; },
  get cookieSecret() { return process.env.SESSION_SECRET ?? ""; },
  get databaseUrl() { return process.env.DATABASE_URL ?? ""; },
  get oAuthServerUrl() { return process.env.OAUTH_SERVER_URL ?? ""; },
  // Preserve the legacy hint when supplied; otherwise roles remain application data.
  get ownerOpenId() { return process.env.OWNER_OPEN_ID ?? ""; },
  get isProduction() { return process.env.NODE_ENV === "production"; },
  get servicesApiUrl() { return process.env.SERVICES_API_URL ?? ""; },
  get servicesApiKey() { return process.env.SERVICES_API_KEY ?? ""; },
};
