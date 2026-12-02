const appDatabaseName = process.env.MONGODB_NAME;
const appUsername = process.env.MONGO_APP_USERNAME;
const appPassword = process.env.MONGO_APP_PASSWORD;

if (!appDatabaseName || !appUsername || !appPassword) {
  throw new Error("MongoDB application user settings are required.");
}

const appDatabase = db.getSiblingDB(appDatabaseName);
appDatabase.createUser({
  user: appUsername,
  pwd: appPassword,
  roles: [{ role: "readWrite", db: appDatabaseName }],
});
