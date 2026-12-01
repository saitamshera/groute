import mapService from '../services/mapService.js';

export const routeController = {
  async calculate(req, res) {
    try {
      const { origin, destination } = req.body;
      if (!origin || !destination) {
        return res.status(400).json({ error: 'Origin and destination are required.' });
      }

      const routeData = await mapService.calculateRoute(origin, destination);
      return res.json(routeData);
    } catch (err) {
      console.error('[Route] Calculate error:', err);
      return res.status(500).json({ error: 'Failed to calculate route.' });
    }
  },

  async suggest(req, res) {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
      if (q.length < 2) {
        return res.json({ suggestions: [] });
      }
      const lat = req.query.lat !== undefined ? Number(req.query.lat) : null;
      const lng = req.query.lng !== undefined ? Number(req.query.lng) : null;
      const suggestions = await mapService.suggestLocations(q, { lat, lng });
      return res.json({ suggestions });
    } catch (err) {
      console.error('[Route] Suggest error:', err);
      return res.status(500).json({ error: 'Failed to fetch location suggestions.' });
    }
  },

  async destinations(req, res) {
    try {
      const lat = req.query.lat !== undefined ? Number(req.query.lat) : null;
      const lng = req.query.lng !== undefined ? Number(req.query.lng) : null;
      const recommendations = await mapService.getRecommendedDestinations({ lat, lng });
      return res.json(recommendations);
    } catch (err) {
      console.error('[Route] Destinations error:', err);
      return res.status(500).json({ error: 'Failed to fetch recommended destinations.' });
    }
  }
};

export default routeController;
