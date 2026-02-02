
import fetch from "node-fetch";

const slackWebhook = process.env.SLACK_WEBHOOK_URL;

export async function sendSlackMessage(text) {
  if (!slackWebhook) throw new Error("Missing SLACK_WEBHOOK_URL");
  await fetch(slackWebhook, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text })
  });
}

