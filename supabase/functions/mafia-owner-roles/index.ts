import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type",
  "Cache-Control": "no-store",
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });
const active = ["reveal", "night", "day", "nomination", "trial", "verdict", "vote", "paused"];

function recruitmentLabel(player: any, attempt: any) {
  if (player.recruited === true || (attempt?.targetId === player.id && attempt.joined === true)) {
    return "joined";
  }
  if (attempt?.targetId === player.id) return attempt.resolved === true ? "unsuccessful" : "attempted";
  return null;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return reply({ error: "METHOD" }, 405);
  try {
    const body = await request.json().catch(() => null);
    const token = body?.token;
    if (typeof token !== "string" || !/^[\da-f-]{36}\.[\da-f-]{36}$/.test(token)) {
      return reply({ error: "UNAUTHORIZED" }, 401);
    }
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const { data: owner, error: authError } = await db.from("mafia_host_sessions")
      .select("expires_at").eq("token_hash", hash)
      .is("access_code_id", null).gt("expires_at", new Date().toISOString()).maybeSingle();
    if (authError) throw authError;
    if (!owner) return reply({ error: "UNAUTHORIZED" }, 401);

    if (body.action === "rooms") {
      const offset = body.offset ?? 0;
      if (!Number.isInteger(offset) || offset < 0 || offset > 9999) return reply({ error: "BAD_REQUEST" }, 400);
      const phases = body.status === "finished" ? ["finished"] : active;
      const { data, error } = await db.from("mafia_rooms").select("code,phase,round,match_id,phase_started_at")
        .in("phase", phases).not("match_id", "is", null)
        .order("phase_started_at", { ascending: false }).order("code").range(offset, offset + 49);
      if (error) throw error;
      return reply({ rooms: data });
    }
    if (body.action === "roles" && typeof body.code === "string" && /^\d{4}$/.test(body.code)
      && typeof body.matchId === "string" && /^[\da-f-]{36}$/.test(body.matchId)) {
      const { data, error } = await db.from("mafia_rooms")
        .select("code,phase,round,phase_started_at,recruitment:enabled_roles->recruitment_state,mafia_players(id,name,role,alive,recruited:role_state->recruited)")
        .eq("code", body.code).eq("match_id", body.matchId).in("phase", [...active, "finished"]).maybeSingle();
      if (error) throw error;
      if (!data) return reply({ error: "ROOM_INACTIVE" }, 404);
      const { code, phase, round, phase_started_at, recruitment, mafia_players } = data;
      return reply({ room: {
        code, phase, round, phase_started_at,
        mafia_players: mafia_players.map((player) => ({
          name: player.name,
          role: player.role,
          alive: player.alive,
          recruitment: recruitmentLabel(player, recruitment),
        })),
      } });
    }
    return reply({ error: "BAD_REQUEST" }, 400);
  } catch (error) {
    console.error("Owner roles request failed", error?.code ?? "internal");
    return reply({ error: "SERVER_ERROR" }, 500);
  }
});
