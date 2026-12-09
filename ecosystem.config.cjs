module.exports = {
  apps: [
    {
      name: 'aql-platform',
      script: 'src/server.js',
      node_args: '--no-warnings=ExperimentalWarning',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
        DEMO_MODE: 'false',
        TRUST_PROXY: 'true',
      },
    },
  ],
};
