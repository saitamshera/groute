function containsUnsafeKeys(val) {
  if (!val || typeof val !== 'object') return false;
  if (Array.isArray(val)) return val.some(containsUnsafeKeys);
  for (const key of Object.keys(val)) {
    if (key.startsWith('$') || key.includes('.') || key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return true;
    }
    if (containsUnsafeKeys(val[key])) return true;
  }
  return false;
}

export function validate(schema) {
  return (req, res, next) => {
    try {
      if (containsUnsafeKeys(req.body) || containsUnsafeKeys(req.query)) {
        return res.status(400).json({ error: 'Invalid keys in request payload.' });
      }
      const parsed = schema.parse({
        body: req.body,
        query: req.query,
        params: req.params
      });
      req.validated = parsed;
      next();
    } catch (err) {
      if (err.errors) {
        const errorMessages = err.errors.map(e => `${e.path.join('.')}: ${e.message}`).join(', ');
        return res.status(400).json({ error: errorMessages, details: err.errors });
      }
      return res.status(400).json({ error: 'Invalid request payload.' });
    }
  };
}

export default validate;
