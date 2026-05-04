/**
 * Health Controller
 * Handles health-check endpoints for the Node.js backend.
 */

const registerHealthRoutes = (app) => {
  app.get('/health', (req, res) => {
    res.json({ status: 'ok', service: 'AI Jam Room Node Backend' });
  });
};

module.exports = { registerHealthRoutes };
