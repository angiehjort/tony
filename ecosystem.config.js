"use strict";

module.exports = {
  apps: [{
    name: "tony",
    cwd: __dirname,
    script: "index.js",
    interpreter: process.execPath,
    exec_mode: "fork",
    instances: 1,
    autorestart: true,
    restart_delay: 3000,
    kill_timeout: 5000,
    watch: false,
    time: true,
    env: {
      NODE_ENV: "production",
      TZ: "Europe/Stockholm"
    }
  }]
};
