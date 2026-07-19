module.exports = {
  apps: [
    {
      name: "reindex",
      script: "node_modules/next/dist/bin/next",
      args: "start",
      env: {
        NODE_ENV: "production",
      },
    },
    {
      name: "caddy",
      script: "caddy.exe",
      args: "run",
      cwd: "./caddy"
    }
  ],
};
