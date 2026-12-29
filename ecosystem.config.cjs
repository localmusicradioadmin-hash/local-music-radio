module.exports = {
  apps: [
    {
      name: "monroe-radio",

      script: "./radio-engine/scheduler.cjs",

      cwd: __dirname,

      interpreter: "node",

      exec_mode: "fork",

      instances: 1,

      autorestart: true,

      watch: false,

      max_memory_restart: "500M",

      min_uptime: "10s",

      max_restarts: 10,

      restart_delay: 5000,

      kill_timeout: 15000,

      env: {
        NODE_ENV: "production",
        TZ: "America/Chicago",
      },
    },
  ],
};