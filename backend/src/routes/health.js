const express = require('express');
const { execSync } = require('child_process');
const { SYSTEM_CONFIG } = require('../config/system');

const router = express.Router();

let cachedCommit = null;

function resolveCommit() {
  if (cachedCommit) return cachedCommit;

  const envCommit =
    process.env.GIT_COMMIT ||
    process.env.RENDER_GIT_COMMIT ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.COMMIT_SHA;

  if (envCommit && envCommit.trim()) {
    cachedCommit = envCommit.trim().slice(0, 7);
    return cachedCommit;
  }

  try {
    cachedCommit = execSync('git rev-parse --short HEAD', {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
    return cachedCommit;
  } catch {
    cachedCommit = 'dev';
    return cachedCommit;
  }
}

router.get('/', (req, res) => {
  res.json({
    roll_no: process.env.ROLL_NO || '2300320100XXX',
    problem: SYSTEM_CONFIG.problemNumber,
    commit: resolveCommit(),
  });
});

module.exports = router;
