
const API_KEY = process.env.API_KEY || 'your-secret-api-key-12345';

export const apiKeyAuth = (req, res, next) => {
  const authHeader = req.headers['x-api-key'] || req.query.apiKey;
  
  if (!authHeader || authHeader !== API_KEY) {
    return res.status(401).json({ 
      error: 'Invalid or missing API key',
      message: 'API key required in X-API-Key header or apiKey query param'
    });
  }
  
  next();
};

export default apiKeyAuth;
