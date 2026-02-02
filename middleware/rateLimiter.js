import rateLimit from "express-rate-limit";

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // max requests per IP
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Too many requests",
    message: "Try again in 15 minutes",
  },
//   keyGenerator: (req) => {
//     return req.ip + (req.headers["x-api-key"] || ""); // Rate limit per IP + API key
//   },
});
