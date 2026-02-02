import express from "express";
import multer from "multer";
import { processCSVStream } from "../helper/processing.js";
import { createJob, getJob } from "../helper/jobStore.js";
import { apiKeyAuth } from "../middleware/auth.js";

const router = express.Router();
const upload = multer({ dest: "uploads/" });

router.post("/upload", apiKeyAuth, upload.single("file"), async (req, res) => {
  const job = createJob();
  res.json({ jobId: job.id });
  await processCSVStream(req.file.path, job.id).catch(console.error);
});

router.get("/status/:jobId", apiKeyAuth, (req, res) => {
  const job = getJob(req.params.jobId);
  if (!job) return res.status(404).json({ error: "Job not found" });
  res.json(job);
});

export default router;
