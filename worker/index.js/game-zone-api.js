const PROJECT_ID = "game-zone-1c87a";
const FIREBASE_API_KEY = "AIzaSyAnHYayXSeifEBk8bGS5RIY9fE1xqcuZqM";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Content-Type": "application/json"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders
  });
}

async function verifyFirebaseToken(idToken) {
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken })
    }
  );

  if (!response.ok) return null;

  const result = await response.json();
  return result.users?.[0] ?? null;
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    const url = new URL(request.url);

    if (url.pathname === "/health" && request.method === "GET") {
      return json({
        status: "ok",
        service: "Game Zone API"
      });
    }

    if (url.pathname === "/leaderboard" && request.method === "GET") {
      const authorization = request.headers.get("Authorization") || "";

      const idToken = authorization.startsWith("Bearer ")
        ? authorization.slice(7)
        : "";

      if (!idToken) {
        return json({ error: "Firebase sign-in token required" }, 401);
      }

      if (!(await verifyFirebaseToken(idToken))) {
        return json({ error: "Firebase token is invalid or expired" }, 401);
      }

      const firestoreUrl =
        `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}` +
        `/databases/(default)/documents/players?pageSize=1000`;

      const dbResponse = await fetch(firestoreUrl, {
        headers: { Authorization: `Bearer ${idToken}` }
      });

      if (!dbResponse.ok) {
        return json({
          error: "Firestore read failed",
          status: dbResponse.status
        }, 502);
      }

      const db = await dbResponse.json();

      const leaderboard = (db.documents || []).map((document) => {
        const fields = document.fields || {};

        return {
          username: fields.username?.stringValue || "Player",
          points: Number(
            fields.points?.integerValue ??
            fields.points?.doubleValue ??
            0
          )
        };
      });

      leaderboard.sort((a, b) => b.points - a.points);

      return json({
        success: true,
        totalPlayers: leaderboard.length,
        leaderboard: leaderboard.slice(0, 50)
      });
    }

    return json({
      error: "Not found",
      availableRoutes: ["/health", "/leaderboard"]
    }, 404);
  }
};
